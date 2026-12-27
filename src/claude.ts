// The only module in the repository that calls Anthropic's Claude API.
// Uses the official @anthropic-ai/sdk client.beta.messages.create directly (no agent framework).
import Anthropic from '@anthropic-ai/sdk';
import type {
  BetaContentBlock,
  BetaContentBlockParam,
  BetaMessageParam,
  BetaToolUnion,
  MessageCreateParamsNonStreaming,
} from '@anthropic-ai/sdk/resources/beta/messages/messages';
import config, { redactSecrets } from './config';
import { HttpError, errorMessage } from './http';
import type { ReplyUsagePayload } from './spend';

export const FALLBACK_BETA = 'server-side-fallback-2026-07-01' as const;
export const MAX_TOKENS = 16000;
export const WEB_SEARCH_MAX_USES = 10;
export const WEB_FETCH_MAX_USES = 12;
export const WEB_FETCH_MAX_CONTENT_TOKENS = 15000;

export type EffortLevel = 'medium' | 'high';

export interface CustomToolSpec {
  name: string;
  description: string;
  input_schema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties?: boolean;
  };
}

export interface ClaudeMessage {
  role: 'user' | 'assistant';
  content: string | Array<Record<string, unknown>>;
}

export interface ClaudeRequest {
  model: string;
  effort: EffortLevel;
  system: string;
  tools: CustomToolSpec[];
  messages: ClaudeMessage[];
  container?: string;
}

export interface ClaudeReply {
  id: string;
  model: string;
  stop_reason: string | null;
  content: Array<Record<string, unknown>>;
  usage: ReplyUsagePayload;
  container?: { id: string } | null;
}

export type ClaudeTransport = (req: ClaudeRequest) => Promise<ClaudeReply>;

const RETRY_STATUSES = new Set([408, 429, 500, 502, 503, 504, 529]);
const DEFAULT_RETRY_DELAYS_MS = [1500, 4000];
let retryDelaysMs: number[] = [...DEFAULT_RETRY_DELAYS_MS];

let customTransport: ClaudeTransport | null = null;
let cachedClient: { cacheKey: string; client: Anthropic } | null = null;

export function setTransport(transport: ClaudeTransport | null): void {
  customTransport = transport;
}

export function setRetryDelaysForTest(delaysMs: number[] | null): void {
  retryDelaysMs = delaysMs ? [...delaysMs] : [...DEFAULT_RETRY_DELAYS_MS];
}

export function hasCustomTransport(): boolean {
  return customTransport !== null;
}

export function isConfigured(): boolean {
  return Boolean(customTransport || config.anthropicApiKey);
}

function getClient(): Anthropic {
  if (!config.anthropicApiKey) {
    throw new HttpError(
      503,
      'Claude API key is not set. Add ANTHROPIC_API_KEY=... to .env and restart the server.',
    );
  }
  const baseURL = process.env.ANTHROPIC_BASE_URL || undefined;
  const cacheKey = `${config.anthropicApiKey}|${baseURL || ''}`;
  if (!cachedClient || cachedClient.cacheKey !== cacheKey) {
    cachedClient = {
      cacheKey,
      client: new Anthropic({
        apiKey: config.anthropicApiKey,
        ...(baseURL ? { baseURL } : {}),
        maxRetries: 0,
      }),
    };
  }
  return cachedClient.client;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildTools(custom: CustomToolSpec[]): BetaToolUnion[] {
  const list: BetaToolUnion[] = custom.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.input_schema,
  }));
  list.push(
    { type: 'web_search_20260318', name: 'web_search', max_uses: WEB_SEARCH_MAX_USES },
    {
      type: 'web_fetch_20260318',
      name: 'web_fetch',
      max_uses: WEB_FETCH_MAX_USES,
      max_content_tokens: WEB_FETCH_MAX_CONTENT_TOKENS,
    },
  );
  return list;
}

// Returns a shallow copy of messages with cache_control placed on the final user block
// without mutating the caller's append-only message history.
function withRequestCacheControl(messages: ClaudeMessage[]): BetaMessageParam[] {
  return messages.map((msg, idx) => {
    if (idx !== messages.length - 1 || msg.role !== 'user') {
      return { role: msg.role, content: msg.content as string | BetaContentBlockParam[] };
    }
    if (typeof msg.content === 'string') {
      return {
        role: 'user',
        content: [{ type: 'text', text: msg.content, cache_control: { type: 'ephemeral' } }],
      };
    }
    const blocks = msg.content.map((b, bIdx) =>
      bIdx === msg.content.length - 1
        ? { ...b, cache_control: { type: 'ephemeral' } }
        : b,
    );
    return { role: 'user', content: blocks as unknown as BetaContentBlockParam[] };
  });
}

function statusFromError(err: unknown): number | null {
  if (err && typeof err === 'object' && 'status' in err) {
    const s = (err as { status?: unknown }).status;
    if (typeof s === 'number') return s;
  }
  return null;
}

async function callSdk(req: ClaudeRequest): Promise<ClaudeReply> {
  const client = getClient();
  // Request order for prompt caching: tools -> standing instructions (cached) -> messages (cached request).
  // Never sends temperature, budget_tokens, forced tool_choice, or pre-filled assistant messages.
  const params: MessageCreateParamsNonStreaming = {
    model: req.model,
    max_tokens: MAX_TOKENS,
    betas: [FALLBACK_BETA],
    fallbacks: 'default',
    output_config: { effort: req.effort },
    tools: buildTools(req.tools),
    system: [{ type: 'text', text: req.system, cache_control: { type: 'ephemeral' } }],
    messages: withRequestCacheControl(req.messages),
    ...(req.container ? { container: req.container } : {}),
  };

  for (let attempt = 0; ; attempt++) {
    try {
      const response = await client.beta.messages.create(params);
      return {
        id: response.id,
        model: response.model,
        stop_reason: response.stop_reason,
        content: response.content as unknown as Array<Record<string, unknown>>,
        usage: response.usage as unknown as ReplyUsagePayload,
        container: response.container ? { id: response.container.id } : null,
      };
    } catch (err) {
      const status = statusFromError(err);
      if (status && RETRY_STATUSES.has(status) && attempt < retryDelaysMs.length) {
        await sleep(retryDelaysMs[attempt]);
        continue;
      }
      const safe = redactSecrets(errorMessage(err));
      console.error('claude request failed:', status ?? 'network', safe);
      if (status === 401) {
        throw new HttpError(502, 'Anthropic rejected ANTHROPIC_API_KEY. Check .env and restart.');
      }
      if (status === 429) {
        throw new HttpError(429, 'Anthropic rate limit reached. Wait a moment and press Try again.');
      }
      throw new HttpError(502, `Claude request failed${status ? ` (${status})` : ''}: ${safe.slice(0, 240)}`);
    }
  }
}

export async function createMessage(req: ClaudeRequest): Promise<ClaudeReply> {
  if (customTransport) {
    try {
      return await customTransport(req);
    } catch (err) {
      if (err instanceof HttpError) throw err;
      const safe = redactSecrets(errorMessage(err));
      console.error('claude transport failed:', safe);
      throw new HttpError(502, `Claude request failed: ${safe.slice(0, 240)}`);
    }
  }
  return callSdk(req);
}

// Helper for extracting plain text from returned content blocks without altering them.
export function textFromBlocks(blocks: Array<Record<string, unknown>>): string {
  return blocks
    .filter((b): b is { type: 'text'; text: string } => b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('');
}

export type { BetaContentBlock };
