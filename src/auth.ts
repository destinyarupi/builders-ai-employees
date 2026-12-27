import crypto from 'crypto';
import type { IncomingMessage } from 'http';
import config from './config';
import { HttpError } from './http';

const cookieName = (): string => (config.secureCookies ? '__Host-bae' : 'bae');
const SESSION_DAYS = 14;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_IP = 8;
const MAX_TOTAL = 100;

export function digest(value: string): Buffer {
  return crypto.createHash('sha256').update(String(value)).digest();
}

export function safeEqual(a: string, b: string): boolean {
  return crypto.timingSafeEqual(digest(a), digest(b));
}

export function loginReady(): boolean {
  return config.password.length >= config.minPasswordLength && config.sessionSecret.length >= config.minSecretLength;
}

// The password is part of the signing key, so changing it signs every device out.
function sign(expires: string | number): string {
  return crypto
    .createHmac('sha256', config.sessionSecret + '\0' + config.password)
    .update(String(expires))
    .digest('base64url');
}

function cookieHeader(value: string, maxAge: number): string {
  return `${cookieName()}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${config.secureCookies ? '; Secure' : ''}`;
}

export function newSession(): string {
  const maxAge = SESSION_DAYS * 86400;
  const expires = Date.now() + maxAge * 1000;
  return cookieHeader(`${expires}.${sign(expires)}`, maxAge);
}

export function endSession(): string {
  return cookieHeader('', 0);
}

export function hasSession(req: IncomingMessage): boolean {
  if (!loginReady()) return false;
  const prefix = cookieName() + '=';
  const found = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(prefix));
  if (!found) return false;
  const [expires, signature] = found.slice(prefix.length).split('.');
  if (!expires || !signature || !(Number(expires) > Date.now())) return false;
  return safeEqual(signature, sign(expires));
}

function allowedOrigins(req: IncomingMessage): Set<string> {
  const allowed = new Set<string>();
  try {
    allowed.add(new URL(config.publicUrl).origin);
  } catch {
    // Ignore malformed PUBLIC_URL; Host header fallback still applies.
  }
  const host = (req.headers.host || '').trim();
  if (host && /^[a-z0-9.:[\]-]+$/i.test(host)) {
    const scheme = config.secureCookies ? 'https' : 'http';
    allowed.add(`${scheme}://${host}`);
    if (!config.secureCookies) {
      allowed.add(`https://${host}`);
    }
  }
  return allowed;
}

// Verifies origin headers on state-changing requests to stop cross-site request forgery.
export function checkOrigin(req: IncomingMessage): void {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return;

  const fetchSite = req.headers['sec-fetch-site'];
  if (typeof fetchSite === 'string' && fetchSite.toLowerCase() === 'cross-site') {
    throw new HttpError(403, 'Cross-site requests are blocked.');
  }

  const allowed = allowedOrigins(req);
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (origin) {
    if (!allowed.has(origin)) {
      throw new HttpError(403, 'Request origin does not match this server.');
    }
    return;
  }

  const referer = typeof req.headers.referer === 'string' ? req.headers.referer.trim() : '';
  if (referer) {
    let refOrigin = '';
    try {
      refOrigin = new URL(referer).origin;
    } catch {
      throw new HttpError(403, 'Request referer is invalid.');
    }
    if (!allowed.has(refOrigin)) {
      throw new HttpError(403, 'Request referer does not match this server.');
    }
  }
}

let failures: Array<{ ip: string; at: number }> = [];

export function resetFailures(): void {
  failures = [];
}

function clientIp(req: IncomingMessage): string {
  // Only trust X-Forwarded-For behind an HTTPS reverse proxy (SECURE_COOKIES=true).
  if (config.secureCookies) {
    const raw = req.headers['x-forwarded-for'];
    const header = Array.isArray(raw) ? raw.join(',') : raw || '';
    const forwarded = (header.split(',').pop() || '').trim();
    if (forwarded) return forwarded;
  }
  return req.socket.remoteAddress || 'unknown';
}

export function tooManyFailures(req: IncomingMessage): boolean {
  const now = Date.now();
  failures = failures.filter((f) => now - f.at < WINDOW_MS);
  const ip = clientIp(req);
  return failures.length >= MAX_TOTAL || failures.filter((f) => f.ip === ip).length >= MAX_PER_IP;
}

export function checkPassword(req: IncomingMessage, password: unknown): boolean {
  const ok = typeof password === 'string' && safeEqual(password, config.password);
  if (!ok) failures.push({ ip: clientIp(req), at: Date.now() });
  return ok;
}
