// Model pricing table, per-call token/cost accounting, and monthly spending limit.
// Every price below is checked against Anthropic's official API pricing page.
import * as db from './db';
import { HttpError } from './http';
import * as settings from './settings';

export const PRICES_CHECKED_ON = '2026-12-27';

// Dollars per 1,000,000 tokens: [input, output, cache_read, cache_write_5m]
export type PriceTuple = readonly [number, number, number, number];

export const MODEL_PRICES: ReadonlyArray<readonly [RegExp, PriceTuple]> = [
  [/^claude-sonnet-5-6\b/i, [2, 10, 0.1, 2.5]],
  [/^claude-opus-5-[56]\b/i, [4, 20, 0.2, 5]],
  [/^claude-sonnet-5\b/i, [2, 10, 0.2, 2.5]],
  [/^claude-fable-5-2\b/i, [8, 40, 0.2, 10]],
  [/^claude-fable-5(?:-[01])?\b/i, [10, 50, 1, 12.5]],
];

// Any unknown model counts at the highest rate in the table (Claude Fable 5 / 5.1)
// so spend is never undercounted.
export const HIGHEST_PRICE: PriceTuple = [10, 50, 1, 12.5];

// Official Anthropic web_search tool fee: $10.00 per 1,000 searches ($0.01/search).
// web_fetch has no per-request fee (token costs only).
export const WEB_SEARCH_PRICE = 0.01;

export interface ModelUsage {
  calls: number;
  input: number;
  output: number;
  cache_read: number;
  cache_write: number;
  searches: number;
}

export type UsageMap = Record<string, ModelUsage>;

export interface ReplyUsageIteration {
  type?: string;
  model?: string;
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  server_tool_use?: { web_search_requests?: number | null } | null;
}

export interface ReplyUsagePayload {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  server_tool_use?: { web_search_requests?: number | null } | null;
  iterations?: ReplyUsageIteration[] | null;
}

export function priceForModel(model: string): PriceTuple {
  const match = MODEL_PRICES.find(([pattern]) => pattern.test(model));
  return match ? match[1] : HIGHEST_PRICE;
}

function bucketFor(usage: UsageMap, model: string): ModelUsage {
  const key = model || 'unknown';
  if (!usage[key]) {
    usage[key] = { calls: 0, input: 0, output: 0, cache_read: 0, cache_write: 0, searches: 0 };
  }
  return usage[key];
}

// Accumulates tokens and web searches from one Claude response into usageMap.
// When server-side fallback ran, usage.iterations carries every attempt and every one is counted.
export function addReplyUsage(
  usageMap: UsageMap,
  replyModel: string,
  replyUsage: ReplyUsagePayload | null | undefined,
  requestedModel?: string,
): UsageMap {
  if (!replyUsage) return usageMap;

  const iterations = Array.isArray(replyUsage.iterations) && replyUsage.iterations.length > 0
    ? replyUsage.iterations
    : null;

  if (iterations) {
    let iterationSearches = 0;
    for (const iter of iterations) {
      const iterModel = iter.model
        || (iter.type === 'message' ? (requestedModel || replyModel) : (replyModel || requestedModel))
        || 'unknown';
      const bucket = bucketFor(usageMap, iterModel);
      bucket.calls += 1;
      bucket.input += Number(iter.input_tokens) || 0;
      bucket.output += Number(iter.output_tokens) || 0;
      bucket.cache_read += Number(iter.cache_read_input_tokens) || 0;
      bucket.cache_write += Number(iter.cache_creation_input_tokens) || 0;
      const iterWeb = Number(iter.server_tool_use?.web_search_requests) || 0;
      bucket.searches += iterWeb;
      iterationSearches += iterWeb;
    }
    const topSearches = Number(replyUsage.server_tool_use?.web_search_requests) || 0;
    if (topSearches > iterationSearches) {
      const bucket = bucketFor(usageMap, replyModel || requestedModel || 'unknown');
      bucket.searches += topSearches - iterationSearches;
    }
    return usageMap;
  }

  const bucket = bucketFor(usageMap, replyModel || requestedModel || 'unknown');
  bucket.calls += 1;
  bucket.input += Number(replyUsage.input_tokens) || 0;
  bucket.output += Number(replyUsage.output_tokens) || 0;
  bucket.cache_read += Number(replyUsage.cache_read_input_tokens) || 0;
  bucket.cache_write += Number(replyUsage.cache_creation_input_tokens) || 0;
  bucket.searches += Number(replyUsage.server_tool_use?.web_search_requests) || 0;
  return usageMap;
}

export function costOf(usageMap: UsageMap | null | undefined): number {
  if (!usageMap) return 0;
  let total = 0;
  for (const [model, u] of Object.entries(usageMap)) {
    const [input, output, cacheRead, cacheWrite] = priceForModel(model);
    total +=
      ((u.input || 0) * input +
        (u.output || 0) * output +
        (u.cache_read || 0) * cacheRead +
        (u.cache_write || 0) * cacheWrite) /
        1e6 +
      (u.searches || 0) * WEB_SEARCH_PRICE;
  }
  return Math.round(total * 1e6) / 1e6;
}

// Current calendar month spend in the owner's timezone. Never includes sample rows.
export async function monthSpend(timezone?: string): Promise<number> {
  const tz = timezone || (await settings.getSnapshot()).general.timezone;
  const { rows } = await db.query<{ cost: number }>(
    `SELECT COALESCE(sum(cost), 0)::double precision AS cost
     FROM employee_chats
     WHERE is_sample = false
       AND asked_at >= date_trunc('month', now() AT TIME ZONE $1) AT TIME ZONE $1`,
    [tz],
  );
  return Math.round((Number(rows[0]?.cost) || 0) * 1e6) / 1e6;
}

// Checked before EVERY call to Claude, not only at the start of a run.
export async function checkMonthlyLimit(): Promise<{ spent: number; limit: number }> {
  const snap = await settings.getSnapshot();
  const limit = snap.general.monthly_limit;
  const spent = await monthSpend(snap.general.timezone);
  if (spent >= limit) {
    throw new HttpError(
      402,
      limit === 0
        ? 'Monthly AI spending limit is set to $0.00. Raise it in Settings to run employees.'
        : `Monthly AI spending limit of $${limit.toFixed(2)} reached ($${spent.toFixed(2)} spent this month). Raise it in Settings or wait until next month.`,
    );
  }
  return { spent, limit };
}
