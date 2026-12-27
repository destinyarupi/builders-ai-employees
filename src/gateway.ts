// The only module that talks to the owner's sending gateway (n8n, Make, or their own code).
// The full request and answer format is in docs/gateway.md.
//
// Every call ends in one of three ways, and the difference matters:
//   ok      - the gateway said yes, with proof (a message id for a send).
//   refused - the gateway said no, or it was never reached. Nothing was sent.
//   unknown - it may have been sent. Never try again without the owner.
import config, { redactSecrets } from './config';
import { PLATFORMS } from './platforms';

export const GATEWAY_TIMEOUT_MS = 30_000;
export const MAX_GATEWAY_ANSWER_BYTES = 2 * 1024 * 1024;

// These statuses mean the request was turned away before any work was done.
const TURNED_AWAY = new Set([400, 401, 403, 404, 405, 413, 415, 422, 429]);
// The connection was never made, so nothing can have been sent.
const NEVER_REACHED = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
  'CERT_HAS_EXPIRED',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'ERR_TLS_CERT_ALTNAME_INVALID',
]);

let timeoutMs = GATEWAY_TIMEOUT_MS;

export function setGatewayTimeoutForTest(ms: number | null): void {
  timeoutMs = ms ?? GATEWAY_TIMEOUT_MS;
}

export type GatewayResult =
  | { outcome: 'ok'; data: Record<string, unknown> }
  | { outcome: 'refused'; reason: string }
  | { outcome: 'unknown'; reason: string };

export interface OutgoingEmail {
  account: string | null;
  to: string;
  subject: string;
  text: string;
  thread_id: string | null;
  reply_to_message_id: string | null;
}

export interface MailQuery {
  account: string | null;
  thread_ids: string[];
  addresses: string[];
  domains: string[];
  since: string;
}

export interface IncomingEmail {
  id: string;
  thread_id: string | null;
  from: string;
  subject: string;
  text: string;
  received_at: string;
  automatic: boolean;
}

// Returns null when the address is safe to use, or one clear sentence when it is not.
export function gatewayUrlProblem(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return 'GATEWAY_URL in .env is not a valid address.';
  }
  if (url.username || url.password) {
    return 'GATEWAY_URL in .env must not hold a user name or password.';
  }
  if (url.protocol === 'https:') return null;
  // Plain http only on this computer or inside the Docker network, where hosts have no dot.
  const host = url.hostname.toLowerCase();
  const local =
    host === '127.0.0.1' || host === '[::1]' || host === 'host.docker.internal' || /^[a-z0-9_-]+$/.test(host);
  if (url.protocol === 'http:' && local) return null;
  return 'GATEWAY_URL in .env must start with https:// (http:// only works for localhost and the Docker network).';
}

export function isConfigured(): boolean {
  return Boolean(config.gatewayUrl && config.gatewayKey.length >= config.minSecretLength && !gatewayUrlProblem(config.gatewayUrl));
}

// A gateway that only knows email must never be asked to post, so the owner names the accounts it can publish to.
export function canPublish(platform: string | null): boolean {
  return Boolean(platform && isConfigured() && config.gatewayPosts.includes(platform) && PLATFORMS[platform] && !PLATFORMS[platform].needsPicture);
}

// What is wrong with a half-finished setup, for the settings page. Null when fine or not used at all.
export function setupProblem(): string | null {
  const odd = config.gatewayPosts.find((name) => !PLATFORMS[name] || PLATFORMS[name].needsPicture);
  if (odd) return PLATFORMS[odd] ? `GATEWAY_POSTS in .env names ${odd}, but Instagram needs a picture, so you post there by hand.` : `GATEWAY_POSTS in .env names "${odd.slice(0, 40)}", which is not an account the app knows.`;
  if (!config.gatewayUrl && !config.gatewayKey) return null;
  if (!config.gatewayUrl) return 'GATEWAY_KEY is set in .env, but GATEWAY_URL is missing.';
  if (config.gatewayKey.length < config.minSecretLength) {
    return `GATEWAY_KEY in .env must be at least ${config.minSecretLength} characters.`;
  }
  return gatewayUrlProblem(config.gatewayUrl);
}

function clean(text: unknown, max = 300): string {
  return redactSecrets(String(text ?? ''))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function errorCode(err: unknown): string {
  const seen = err as { code?: unknown; cause?: { code?: unknown } } | null;
  return String(seen?.cause?.code || seen?.code || '');
}

async function readLimited(res: Response): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_GATEWAY_ANSWER_BYTES) {
      await reader.cancel();
      throw new Error('the answer was too large');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function postJson(body: Record<string, unknown>, idempotencyKey: string | null): Promise<GatewayResult> {
  if (!config.gatewayUrl || !config.gatewayKey) {
    return { outcome: 'refused', reason: 'No sending gateway is connected.' };
  }
  const urlProblem = gatewayUrlProblem(config.gatewayUrl);
  if (urlProblem) return { outcome: 'refused', reason: urlProblem };

  let status: number;
  let raw: string;
  try {
    const res = await fetch(config.gatewayUrl, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Key': config.gatewayKey,
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: JSON.stringify(body),
    });
    status = res.status;
    raw = await readLimited(res);
  } catch (err) {
    // Some ports are blocked by the runtime before anything leaves.
    const blocked = (err as { cause?: { message?: string } } | null)?.cause?.message === 'bad port';
    const code = blocked ? 'this port is blocked' : errorCode(err);
    if (blocked || NEVER_REACHED.has(code)) {
      return { outcome: 'refused', reason: `The gateway could not be reached (${code}). Nothing was sent.` };
    }
    const name = err instanceof Error ? err.name : '';
    const why = name === 'TimeoutError' ? 'it did not answer in time' : clean(err instanceof Error ? err.message : err, 120);
    return { outcome: 'unknown', reason: `The gateway gave no clear answer: ${why}.` };
  }

  if (status >= 300 && status < 400) {
    return { outcome: 'unknown', reason: 'The gateway answered with a redirect, which is never followed. Check GATEWAY_URL.' };
  }

  let data: Record<string, unknown> | null = null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) data = parsed as Record<string, unknown>;
  } catch {
    // Handled below: an answer that is not JSON is never a yes.
  }

  if (data && data.ok === false && data.unsure !== true && !data.message_id) {
    return { outcome: 'refused', reason: clean(data.error) || 'The gateway said no without a reason.' };
  }
  if (TURNED_AWAY.has(status) && !data?.message_id && data?.unsure !== true) {
    const hint = status === 401 || status === 403 ? ' Check that GATEWAY_KEY is the same on both sides.' : '';
    return { outcome: 'refused', reason: `The gateway turned the request away (${status}).${hint}` };
  }
  if (status >= 200 && status < 300 && data && data.ok === true) {
    return { outcome: 'ok', data };
  }
  if (data?.unsure === true) {
    return { outcome: 'unknown', reason: clean(data.error) || 'The gateway does not know if this was sent.' };
  }
  return { outcome: 'unknown', reason: `The gateway gave an answer that could not be read (${status}).` };
}

export async function sendEmail(
  email: OutgoingEmail,
  idempotencyKey: string,
): Promise<
  | { outcome: 'ok'; messageId: string; threadId: string | null }
  | { outcome: 'refused' | 'unknown'; reason: string }
> {
  const result = await postJson({ action: 'email.send', version: 1, idempotency_key: idempotencyKey, ...email }, idempotencyKey);
  if (result.outcome !== 'ok') return result;
  const messageId = typeof result.data.message_id === 'string' ? result.data.message_id.trim().slice(0, 500) : '';
  // A yes without a message id is not proof.
  if (!messageId) {
    return { outcome: 'unknown', reason: 'The gateway said yes but gave no message id.' };
  }
  const threadId = typeof result.data.thread_id === 'string' ? result.data.thread_id.trim().slice(0, 500) : '';
  return { outcome: 'ok', messageId, threadId: threadId || null };
}

export interface OutgoingPost {
  platform: string;
  title: string;
  text: string;
}

export async function publishPost(
  post: OutgoingPost,
  idempotencyKey: string,
): Promise<{ outcome: 'ok'; messageId: string; url: string | null } | { outcome: 'refused' | 'unknown'; reason: string }> {
  const result = await postJson({ action: 'post.publish', version: 1, idempotency_key: idempotencyKey, ...post }, idempotencyKey);
  if (result.outcome !== 'ok') return result;
  const url = typeof result.data.url === 'string' && /^https:\/\/[^\s]+$/.test(result.data.url.trim()) ? result.data.url.trim().slice(0, 1000) : null;
  const messageId = typeof result.data.message_id === 'string' ? result.data.message_id.trim().slice(0, 500) : '';
  if (!messageId) return { outcome: 'unknown', reason: 'The gateway said yes but gave no post id.' };
  return { outcome: 'ok', messageId, url };
}

function bareAddress(from: unknown): string {
  const text = String(from ?? '');
  const inside = /<([^<>\s]+@[^<>\s]+)>/.exec(text);
  return (inside ? inside[1] : text).trim().toLowerCase().slice(0, 320);
}

// Throws nothing: a mailbox that cannot be read completely is { ok: false } with the reason.
export async function searchEmail(
  query: MailQuery,
): Promise<{ ok: true; messages: IncomingEmail[] } | { ok: false; reason: string }> {
  const result = await postJson({ action: 'email.search', version: 1, ...query }, null);
  if (result.outcome !== 'ok') return { ok: false, reason: result.reason };
  if (!Array.isArray(result.data.messages)) {
    return { ok: false, reason: 'The gateway gave no list of messages.' };
  }
  if (result.data.truncated === true) {
    return { ok: false, reason: 'The gateway could not return every message.' };
  }
  const messages: IncomingEmail[] = [];
  for (const item of result.data.messages as unknown[]) {
    const m = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const id = typeof m.id === 'string' ? m.id.trim() : '';
    const from = bareAddress(m.from);
    const at = Date.parse(String(m.received_at ?? ''));
    if (!id || !from || typeof m.text !== 'string' || !Number.isFinite(at)) {
      return { ok: false, reason: 'The gateway returned a message without an id, sender, text or date.' };
    }
    messages.push({
      id: id.slice(0, 500),
      thread_id: typeof m.thread_id === 'string' && m.thread_id ? m.thread_id.slice(0, 500) : null,
      from,
      subject: String(m.subject ?? '').slice(0, 500),
      text: m.text.slice(0, 40_000),
      received_at: new Date(at).toISOString(),
      automatic: m.automatic === true,
    });
  }
  return { ok: true, messages };
}
