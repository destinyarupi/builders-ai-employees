// Safe server-side HTTPS fetcher restricted strictly to our fixed allowlist of public
// forum and review hosts. Refuses http://, IPs, localhost, non-allowlisted hosts, and
// redirects to disallowed hosts. Enforces timeout, size limit, and 6-hour Postgres cache.
import net from 'node:net';
import * as db from '../db';
import { HttpError } from '../http';

export const ALLOWED_SOURCE_HOSTS: ReadonlySet<string> = new Set([
  'hn.algolia.com',
  'api.stackexchange.com',
  // Job feeds for Career Manager, see jobs.ts.
  'himalayas.app',
  'remotive.com',
  'remoteok.com',
  'jobicy.com',
  'www.arbeitnow.com',
  'boards-api.greenhouse.io',
  'api.lever.co',
  'api.eu.lever.co',
  'api.ashbyhq.com',
]);

export const SOURCE_TIMEOUT_MS = 10_000;
export const SOURCE_MAX_BYTES = 1_500_000;
export const SOURCE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
export const MAX_REDIRECTS = 3;

export interface RawFetchResult {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export type SourceFetcher = (url: string, signal: AbortSignal, maxBytes: number) => Promise<RawFetchResult>;

let testFetcher: SourceFetcher | null = null;

export function setSourceFetcherForTest(fn: SourceFetcher | null): void {
  testFetcher = fn;
}

export function validateAllowedSourceUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new HttpError(400, `Invalid URL "${rawUrl}".`);
  }
  if (parsed.protocol !== 'https:') {
    throw new HttpError(403, `Refused non-HTTPS URL "${rawUrl}". Server fetches allow https:// only.`);
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.localhost')) {
    throw new HttpError(403, `Refused local host "${host}".`);
  }
  // Reject IPv4 and IPv6 literals (URL.hostname strips brackets on IPv6 in some parsers, handle both).
  const bareHost = host.replace(/^\[/, '').replace(/\]$/, '');
  if (net.isIP(bareHost) !== 0) {
    throw new HttpError(403, `Refused IP address host "${host}".`);
  }
  if (parsed.username || parsed.password) {
    throw new HttpError(403, 'Refused URL with embedded credentials.');
  }
  if (!ALLOWED_SOURCE_HOSTS.has(host)) {
    throw new HttpError(
      403,
      `Host "${host}" is not on the server allowlist. Use Claude's web_fetch for other sites.`,
    );
  }
  return parsed;
}

async function readLimitedText(res: Response, maxBytes: number): Promise<string> {
  const lenHeader = res.headers.get('content-length');
  if (lenHeader && Number(lenHeader) > maxBytes) {
    throw new HttpError(502, `Source response exceeded the ${maxBytes}-byte limit.`);
  }
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new HttpError(502, `Source response exceeded the ${maxBytes}-byte limit.`);
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

async function defaultFetch(url: string, signal: AbortSignal, maxBytes: number): Promise<RawFetchResult> {
  const res = await fetch(url, {
    method: 'GET',
    redirect: 'manual',
    signal,
    headers: {
      'User-Agent': 'BuildersAIEmployees/1.0 (+https://github.com/destinyarupi/builders-ai-employees)',
      Accept: 'application/json, text/plain;q=0.9',
    },
  });
  const headers: Record<string, string> = {};
  res.headers.forEach((v, k) => {
    headers[k.toLowerCase()] = v;
  });
  // Do not read large bodies on redirects.
  if (res.status >= 300 && res.status < 400) {
    await res.body?.cancel().catch(() => {});
    return { status: res.status, headers, body: '' };
  }
  const body = await readLimitedText(res, maxBytes);
  return { status: res.status, headers, body };
}

export interface SourceFetchResponse {
  url: string;
  status: number;
  body: string;
  fromCache: boolean;
}

export async function fetchAllowedSource(
  rawUrl: string,
  options: { timeoutMs?: number; skipCache?: boolean; maxBytes?: number } = {},
): Promise<SourceFetchResponse> {
  const initial = validateAllowedSourceUrl(rawUrl);
  const cacheKey = initial.href;

  if (!options.skipCache && db.pool) {
    const cached = await db.query<{ status: number; body: string }>(
      'SELECT status, body FROM source_cache WHERE url = $1 AND expires_at > now()',
      [cacheKey],
    );
    if (cached.rows[0]) {
      return {
        url: cacheKey,
        status: cached.rows[0].status,
        body: cached.rows[0].body,
        fromCache: true,
      };
    }
  }

  const fetcher = testFetcher || defaultFetch;
  const timeoutMs = options.timeoutMs ?? SOURCE_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? SOURCE_MAX_BYTES;
  let currentUrl = initial.href;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    validateAllowedSourceUrl(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let result: RawFetchResult;
    try {
      result = await fetcher(currentUrl, controller.signal, maxBytes);
    } catch (err) {
      if (err instanceof HttpError) throw err;
      const isAbort = err instanceof Error && err.name === 'AbortError';
      throw new HttpError(504, isAbort ? `Source timed out after ${timeoutMs}ms.` : 'Source could not be reached.');
    } finally {
      clearTimeout(timer);
    }

    if (result.body.length > maxBytes) {
      throw new HttpError(502, `Source response exceeded the ${maxBytes}-byte limit.`);
    }

    if (result.status >= 300 && result.status < 400) {
      const loc = result.headers['location'];
      if (!loc) throw new HttpError(502, 'Source returned a redirect without a Location header.');
      if (hop === MAX_REDIRECTS) throw new HttpError(502, 'Source redirected too many times.');
      let nextUrl: URL;
      try {
        nextUrl = new URL(loc, currentUrl);
      } catch {
        throw new HttpError(403, `Refused malformed redirect target "${loc}".`);
      }
      validateAllowedSourceUrl(nextUrl.href);
      currentUrl = nextUrl.href;
      continue;
    }

    if (result.status >= 200 && result.status < 300 && db.pool) {
      const expiresAt = new Date(Date.now() + SOURCE_CACHE_TTL_MS).toISOString();
      await db.query(
        `INSERT INTO source_cache (url, status, body, fetched_at, expires_at)
         VALUES ($1, $2, $3, now(), $4)
         ON CONFLICT (url) DO UPDATE
         SET status = EXCLUDED.status, body = EXCLUDED.body, fetched_at = now(), expires_at = EXCLUDED.expires_at`,
        [cacheKey, result.status, result.body, expiresAt],
      );
    }

    return {
      url: currentUrl,
      status: result.status,
      body: result.body,
      fromCache: false,
    };
  }

  throw new HttpError(502, 'Source redirected too many times.');
}
