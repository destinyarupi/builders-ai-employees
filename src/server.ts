import fs from 'fs';
import http from 'http';
import type { IncomingMessage, Server, ServerResponse } from 'http';
import type { AddressInfo } from 'net';
import path from 'path';
import * as auth from './auth';
import * as backup from './backup';
import * as brand from './brand';
import * as career from './career';
import * as clock from './clock';
import config, { redactSecrets, validateConfig } from './config';
import * as db from './db';
import * as drafts from './drafts';
import * as engine from './engine';
import { HttpError, errorMessage, isHttpError, readJson, readObject, sendJson } from './http';
import * as outreach from './outreach';
import * as researcher from './researcher';
import * as resumes from './resume';
import * as settings from './settings';
import * as social from './social';
import * as team from './team';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

interface StaticFile {
  body: Buffer;
  type: string;
}

function walkStatic(root: string, prefix: string, map: Map<string, StaticFile>): void {
  if (!fs.existsSync(root)) return;
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name);
    const route = prefix + '/' + entry.name;
    if (entry.isDirectory()) {
      walkStatic(full, route, map);
      continue;
    }
    const mime = TYPES[path.extname(entry.name)];
    if (!mime) continue;
    map.set(route, { body: fs.readFileSync(full), type: mime });
  }
}

function loadStaticFiles(): Map<string, StaticFile> {
  const map = new Map<string, StaticFile>();
  // Static assets live in /public; compiled browser scripts live in /dist/public.
  walkStatic(path.join(__dirname, '..', '..', 'public'), '', map);
  walkStatic(path.join(__dirname, '..', 'public'), '', map);
  return map;
}

const files = loadStaticFiles();

const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
};

function sendFile(res: ServerResponse, name: string): void {
  const file = files.get(name);
  if (!file) throw new HttpError(404, 'Not found');
  res.writeHead(200, { 'Content-Type': file.type, 'Cache-Control': 'no-cache' });
  res.end(file.body);
}

async function health(res: ServerResponse): Promise<void> {
  let database: 'ok' | 'error' | 'not_configured' = 'not_configured';
  if (db.pool) {
    try {
      await db.query('SELECT 1');
      database = 'ok';
    } catch (err) {
      console.error('health check: database failed:', redactSecrets(errorMessage(err)));
      database = 'error';
    }
  }
  const login = auth.loginReady() ? 'ok' : 'not_configured';
  const backups = backup.status();
  sendJson(res, database === 'error' ? 503 : 200, {
    ok: database === 'ok' && login === 'ok',
    service: 'builders-ai-employees',
    database,
    login,
    backups,
  });
}

async function login(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!auth.loginReady()) {
    throw new HttpError(
      503,
      'Sign-in is not configured. Set DASHBOARD_PASSWORD (12+ chars) and SESSION_SECRET (32+ chars) in .env.',
    );
  }
  if (auth.tooManyFailures(req)) throw new HttpError(429, 'Too many tries. Wait 15 minutes.');
  const { password } = await readObject(req);
  if (!auth.checkPassword(req, password)) throw new HttpError(401, 'That password is not right.');
  sendJson(res, 200, { ok: true }, { 'Set-Cookie': auth.newSession() });
}

function requireDatabase(): void {
  if (!db.pool) throw new HttpError(503, 'The database is not connected yet.');
}

async function employeeRoute(
  req: IncomingMessage,
  res: ServerResponse,
  id: string | undefined,
  sub: string | undefined,
  subId: string | undefined,
): Promise<void> {
  if (!id) throw new HttpError(404, 'Not found');

  if (!sub && req.method === 'GET') {
    sendJson(res, 200, await team.getEmployeeDetail(id));
    return;
  }
  if (sub === 'start' && !subId && req.method === 'POST') {
    sendJson(res, 200, await settings.saveEmployeeSetup(id, await readObject(req), true));
    return;
  }
  if (sub === 'setup' && !subId && req.method === 'PATCH') {
    sendJson(res, 200, await settings.saveEmployeeSetup(id, await readObject(req), false));
    return;
  }
  if (sub === 'notes') {
    if (!subId && req.method === 'POST') {
      sendJson(res, 201, await team.addNote(id, await readObject(req)));
      return;
    }
    if (subId && /^\d{1,15}$/.test(subId)) {
      if (req.method === 'PATCH') {
        sendJson(res, 200, await team.updateNote(id, subId, await readObject(req)));
        return;
      }
      if (req.method === 'DELETE') {
        await team.deleteNote(id, subId);
        sendJson(res, 200, { ok: true });
        return;
      }
    }
  }
  if (sub === 'questions' && subId && /^\d{1,15}$/.test(subId) && req.method === 'POST') {
    sendJson(res, 200, await team.answerQuestion(id, subId, await readObject(req)));
    return;
  }
  if (sub === 'updates' && !subId && req.method === 'POST') {
    sendJson(res, 201, await team.addOwnerUpdate(id, await readObject(req)));
    return;
  }
  if (sub === 'threads' && subId && /^\d{1,15}$/.test(subId) && req.method === 'GET') {
    sendJson(res, 200, await team.getThread(id, subId));
    return;
  }
  if (sub === 'chats' && !subId && req.method === 'POST') {
    sendJson(res, 201, await engine.sendChat(id, await readObject(req)));
    return;
  }
  if (sub === 'routines' && subId && /^[a-z][a-z0-9_-]{1,31}$/.test(subId) && req.method === 'PATCH') {
    sendJson(res, 200, await clock.updateRoutine(id, subId, await readObject(req)));
    return;
  }
  if (sub === 'chats' && subId && /^\d{1,15}$/.test(subId) && req.method === 'POST') {
    // Allow POST /api/employees/:id/chats/:chatId/retry via extra path segment handled below.
    throw new HttpError(404, 'Not found');
  }

  throw new HttpError(404, 'Not found');
}

async function settingsRoute(
  req: IncomingMessage,
  res: ServerResponse,
  sub: string | undefined,
  subId: string | undefined,
): Promise<void> {
  if (!sub && req.method === 'GET') {
    sendJson(res, 200, await settings.getSnapshot());
    return;
  }
  if (!sub && req.method === 'PATCH') {
    sendJson(res, 200, await settings.saveGeneralSetup(await readObject(req)));
    return;
  }
  if (sub === 'avatar' && subId) {
    if (req.method === 'GET') {
      const pic = await settings.readAvatar(subId);
      res.writeHead(200, {
        'Content-Type': pic.mime,
        'Content-Length': pic.data.length,
        'Content-Disposition': 'inline',
        'Cache-Control': 'private, max-age=86400',
      });
      res.end(pic.data);
      return;
    }
    if (req.method === 'PUT') {
      const body = await readObject(req);
      sendJson(res, 200, await settings.saveAvatar(subId, body.data));
      return;
    }
    if (req.method === 'DELETE') {
      sendJson(res, 200, await settings.deleteAvatar(subId));
      return;
    }
  }
  throw new HttpError(404, 'Not found');
}

async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  auth.checkOrigin(req);
  const parts = url.pathname.split('/').slice(2);
  const [name, id, sub, subId, extra, tooMany] = parts;
  if (tooMany !== undefined) throw new HttpError(404, 'Not found');

  if (name === 'login' && !id && req.method === 'POST') return login(req, res);

  if (!auth.hasSession(req)) throw new HttpError(401, 'Sign in first');
  if (name === 'logout' && !id && req.method === 'POST') {
    sendJson(res, 200, { ok: true }, { 'Set-Cookie': auth.endSession() });
    return;
  }

  requireDatabase();
  if (name === 'team' && !id && req.method === 'GET') {
    sendJson(res, 200, await team.getOverview());
    return;
  }
  if (name === 'setup' && !id) {
    if (req.method === 'GET') {
      const snap = await settings.getSnapshot();
      sendJson(res, 200, {
        questions: settings.GENERAL_SETUP_QUESTIONS,
        general: snap.general,
        employees: snap.employees,
        claude_configured: snap.claude_configured,
      });
      return;
    }
    if (req.method === 'POST') {
      sendJson(res, 200, await settings.saveGeneralSetup(await readObject(req)));
      return;
    }
  }
  if (name === 'settings' && extra === undefined) return settingsRoute(req, res, id, sub);
  if (name === 'research' && extra === undefined) {
    if (id === 'ideas') {
      if (!sub && req.method === 'POST') {
        sendJson(res, 201, await researcher.addOwnerIdea(await readObject(req)));
        return;
      }
      if (sub && /^\d{1,15}$/.test(sub) && !subId && req.method === 'DELETE') {
        await researcher.deleteOwnerIdea(sub);
        sendJson(res, 200, { ok: true });
        return;
      }
    }
    if (id && /^\d{1,15}$/.test(id) && sub === 'decide' && !subId && req.method === 'POST') {
      sendJson(res, 200, await researcher.decideFinding(id, await readObject(req)));
      return;
    }
  }
  if (name === 'drafts' && id && /^\d{1,15}$/.test(id) && subId === undefined) {
    if (!sub && req.method === 'GET') return sendJson(res, 200, await drafts.getForPage(id));
    if (!sub && req.method === 'PATCH') return sendJson(res, 200, await drafts.edit(id, await readObject(req)));
    if (req.method === 'POST') {
      if (sub === 'approve') return sendJson(res, 200, await drafts.approve(id, await readObject(req)));
      if (sub === 'sent-by-hand') return sendJson(res, 200, await drafts.sentByHand(id, await readObject(req)));
      if (sub === 'arrived') return sendJson(res, 200, await drafts.settleUnsure(id, await readObject(req)));
      if (sub === 'drop') return sendJson(res, 200, await drafts.drop(id));
      if (sub === 'take-back') return sendJson(res, 200, await drafts.takeBack(id));
      if (sub === 'send-back') {
        engine.requireClaude();
        return sendJson(res, 201, await drafts.sendBack(id, await readObject(req), engine.enqueueJob));
      }
    }
  }
  if (name === 'outreach' && extra === undefined && req.method === 'POST') {
    if (id === 'companies' && !sub) return sendJson(res, 201, await outreach.addCompany(await readObject(req)));
    if (id === 'check-mail' && !sub) return sendJson(res, 200, { ...(await outreach.syncMailbox()) });
    if (id === 'companies' && sub && /^\d{1,15}$/.test(sub)) {
      if (!subId) return sendJson(res, 200, await outreach.companyAction(sub, await readObject(req)));
      if (subId === 'write') {
        const message = await outreach.writeToMessage(sub);
        return sendJson(res, 201, await engine.sendChat(outreach.outreachEmployeeId(), { message }));
      }
    }
  }
  if (name === 'jobs' && subId === undefined) {
    const chat = async (message: string): Promise<void> => sendJson(res, 201, await engine.sendChat(career.careerEmployeeId(), { message }));
    if (id === 'resume') {
      if (!sub && req.method === 'POST') {
        // A file in base64 is a third larger than the file itself.
        const body = await readJson(req, Math.ceil(resumes.MAX_RESUME_BYTES * 1.4));
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Send one JSON object');
        engine.requireClaude();
        return chat(resumes.readMessage(await resumes.uploadResume(body as Record<string, unknown>)));
      }
      if (!sub && req.method === 'PUT') return sendJson(res, 200, await resumes.approveLines(await readObject(req)));
      if (!sub && req.method === 'DELETE') {
        await resumes.removeResume();
        return sendJson(res, 200, { ok: true });
      }
      if (sub === 'read' && req.method === 'POST') return chat(resumes.readMessage(await resumes.openResumeId()));
    }
    if (id === 'check-mail' && !sub && req.method === 'POST') return sendJson(res, 200, { ...(await career.syncMailbox()) });
    if (id && /^\d{1,15}$/.test(id)) {
      if (!sub && req.method === 'POST') return sendJson(res, 200, await career.jobAction(id, await readObject(req)));
      if (sub === 'prepare' && req.method === 'POST') return chat(await career.prepareMessage(id, await readObject(req)));
      if (sub === 'interview' && req.method === 'POST') return chat(await career.interviewMessage(id));
      if (sub === 'resume' && req.method === 'GET') {
        const file = await career.resumeFile(id);
        res.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Length': file.data.length,
          'Content-Disposition': `attachment; filename="${file.name}"`,
          'Cache-Control': 'no-store',
        });
        res.end(file.data);
        return;
      }
    }
  }
  if (name === 'social' && extra === undefined && req.method === 'POST') {
    const chat = async (message: string): Promise<void> => sendJson(res, 201, await engine.sendChat(social.socialEmployeeId(), { message }));
    const numbered = Boolean(sub && /^\d{1,15}$/.test(sub));
    if (id === 'ideas' && !sub) return sendJson(res, 201, { ...(await social.addIdea(await readObject(req))) });
    if (id === 'voice' && !sub) {
      const message = social.voiceMessage(await readObject(req));
      engine.requireClaude();
      return chat(message);
    }
    if (id === 'posts' && numbered) {
      if (!subId) return sendJson(res, 200, { ...(await social.postAction(sub as string, await readObject(req))) });
      if (subId === 'write') {
        engine.requireClaude();
        return chat(await social.writeIdeaMessage(sub as string));
      }
    }
    if (id === 'trends' && numbered) {
      if (subId === 'write') {
        engine.requireClaude();
        return chat(await social.writeTrendMessage(sub as string));
      }
      if (subId === 'no') {
        await social.refuseTrend(sub as string);
        return sendJson(res, 200, { ok: true });
      }
    }
    if (id === 'shots' && numbered && !subId) {
      await social.shotAction(sub as string, await readObject(req));
      return sendJson(res, 200, { ok: true });
    }
  }
  if (name === 'employees') {
    if (sub === 'chats' && subId && /^\d{1,15}$/.test(subId) && extra === 'retry' && req.method === 'POST') {
      sendJson(res, 201, await engine.retryChat(id as string, subId));
      return;
    }
    if (
      sub === 'routines' &&
      subId &&
      /^[a-z][a-z0-9_-]{1,31}$/.test(subId) &&
      extra === 'run' &&
      req.method === 'POST'
    ) {
      const result = await clock.runNow(id as string, subId);
      sendJson(res, result.status === 'queued' ? 201 : 200, result);
      return;
    }
    if (extra === undefined) return employeeRoute(req, res, id, sub, subId);
  }

  throw new HttpError(404, 'Not found');
}

export async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  if (config.secureCookies) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    if (url.pathname === '/health') return await health(res);
    if (url.pathname === '/brand.css' && (req.method === 'GET' || req.method === 'HEAD')) {
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : brand.cssFor(config.brand));
      return;
    }
    if (url.pathname === '/brand.json' && (req.method === 'GET' || req.method === 'HEAD')) {
      sendJson(res, 200, brand.publicBrand(config.brand));
      return;
    }
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
    if (url.pathname === '/') {
      sendFile(res, auth.hasSession(req) ? '/app.html' : '/login.html');
      return;
    }
    if (files.has(url.pathname) && !url.pathname.endsWith('.html')) {
      sendFile(res, url.pathname);
      return;
    }
    throw new HttpError(404, 'Not found');
  } catch (err) {
    const status = isHttpError(err) ? err.status : 500;
    if (status === 500) {
      console.error(req.method, (req.url || '').split('?')[0], 'failed:', redactSecrets(errorMessage(err)));
    }
    if (res.headersSent) {
      res.destroy();
      return;
    }
    const safeMsg = status === 500
      ? 'Something broke on the server. It has been logged.'
      : redactSecrets(errorMessage(err));
    sendJson(res, status, { error: safeMsg });
  }
}

export async function start(): Promise<Server> {
  validateConfig(config);
  if (db.pool) {
    await db.migrate();
    await settings.ensureRoutines();
    engine.setRoutineFinishHook((outcome) => clock.recordRoutineOutcome(outcome));
    await engine.recoverOnStartup();
  } else {
    throw new Error('DATABASE_URL is not set: refusing to start without a database.');
  }
  const server = http.createServer((req, res) => { void handle(req, res); });
  await new Promise<void>((resolve) => server.listen(config.port, config.bindHost, resolve));
  const address = server.address() as AddressInfo | null;
  console.log(`${config.brand.name} listening on ${config.bindHost}:${address ? address.port : config.port}`);
  clock.start();
  if (config.secureCookies) backup.start();
  return server;
}

if (require.main === module) {
  start().catch((err: unknown) => {
    console.error('startup failed:', redactSecrets(errorMessage(err)));
    process.exit(1);
  });
}
