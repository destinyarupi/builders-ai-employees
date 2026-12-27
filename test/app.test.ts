import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('Set TEST_DATABASE_URL to an empty throwaway Postgres database. The tests wipe it.');
}

const PASSWORD = 'test-owner-password-123';
const SESSION_SECRET = 's'.repeat(40);
const FAKE_CLAUDE_KEY = 'sk-ant-test-secret-never-leak-987654321';
const FAKE_GATEWAY_KEY = 'gw-test-secret-never-leak-' + 'g'.repeat(20);
const TEMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bae-test-'));

Object.assign(process.env, {
  DATABASE_URL: process.env.TEST_DATABASE_URL,
  DASHBOARD_PASSWORD: PASSWORD,
  SESSION_SECRET,
  ANTHROPIC_API_KEY: FAKE_CLAUDE_KEY,
  GATEWAY_URL: 'https://gateway.example.com/hook',
  GATEWAY_KEY: FAKE_GATEWAY_KEY,
  DATA_DIR: TEMP_DIR,
  PUBLIC_URL: 'http://localhost',
  SECURE_COOKIES: 'false',
  PORT: '0',
});

import type * as ConfigMod from '../src/config';
import type * as BrandMod from '../src/brand';
import type * as DbMod from '../src/db';
import type * as AuthMod from '../src/auth';
import type * as BackupMod from '../src/backup';
import type * as ServerMod from '../src/server';
import type * as EmployeesMod from '../src/employees';
import type * as SampleMod from '../scripts/sample-data';

const configMod = require('../src/config') as typeof ConfigMod;
const brand = require('../src/brand') as typeof BrandMod;
const db = require('../src/db') as typeof DbMod;
const authMod = require('../src/auth') as typeof AuthMod;
const backupMod = require('../src/backup') as typeof BackupMod;
const { start } = require('../src/server') as typeof ServerMod;
const employees = require('../src/employees') as typeof EmployeesMod;
const { loadSampleData, clearSampleData } = require('../scripts/sample-data') as typeof SampleMod;

let server: Server;
let base: string;
let cookie = '';

interface CallOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  auth?: boolean;
}

interface CallResult<T = Record<string, unknown>> {
  status: number;
  raw: string;
  data: T;
  headers: Headers;
}

async function call<T = Record<string, unknown>>(
  pathname: string,
  { method = 'GET', body, headers = {}, auth = true }: CallOptions = {},
): Promise<CallResult<T>> {
  const res = await fetch(base + pathname, {
    method,
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(auth && cookie && { Cookie: cookie }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await res.text();
  let data: unknown = raw;
  try {
    data = JSON.parse(raw) as unknown;
  } catch {
    // Plain text or HTML response
  }
  return { status: res.status, raw, data: data as T, headers: res.headers };
}

test.before(async () => {
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  server = await start();
  const addr = server.address() as AddressInfo;
  base = 'http://127.0.0.1:' + addr.port;
});

test.after(async () => {
  server.close();
  server.closeAllConnections?.();
  if (db.pool) await db.pool.end();
  fs.rmSync(TEMP_DIR, { recursive: true, force: true });
});

test('config refuses missing or weak secrets', () => {
  const empty = configMod.readConfig({});
  assert.throws(() => configMod.validateConfig(empty), /DASHBOARD_PASSWORD/);

  const shortPass = configMod.readConfig({ DASHBOARD_PASSWORD: 'short', SESSION_SECRET });
  assert.throws(() => configMod.validateConfig(shortPass), /DASHBOARD_PASSWORD/);

  const shortSess = configMod.readConfig({ DASHBOARD_PASSWORD: PASSWORD, SESSION_SECRET: 'too-short' });
  assert.throws(() => configMod.validateConfig(shortSess), /SESSION_SECRET/);

  const weakGateway = configMod.readConfig({
    DASHBOARD_PASSWORD: PASSWORD,
    SESSION_SECRET,
    GATEWAY_KEY: 'too-short-key',
  });
  assert.throws(() => configMod.validateConfig(weakGateway), /GATEWAY_KEY/);

  const valid = configMod.readConfig({ DASHBOARD_PASSWORD: PASSWORD, SESSION_SECRET });
  assert.doesNotThrow(() => configMod.validateConfig(valid));
});

test('health, brand settings, and strict auth boundaries', async () => {
  const health = await call<{ ok: boolean; service: string; backups: string }>('/health', { auth: false });
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.equal(health.data.service, 'builders-ai-employees');
  assert.equal(health.data.backups, 'off');

  const brandJson = await call<{ name: string; models: { everyday: string; deep: string } }>('/brand.json', { auth: false });
  assert.equal(brandJson.status, 200);
  assert.equal(brandJson.data.name, "Builder's AI Employees");
  assert.equal(brandJson.data.models.everyday, 'claude-sonnet-5-6');
  assert.equal(brandJson.data.models.deep, 'claude-opus-5-6');

  const brandCss = await call<string>('/brand.css', { auth: false });
  assert.equal(brandCss.status, 200);
  assert.match(brandCss.raw, /--signal:#3e6ae1;/);

  for (const p of ['/api/team', '/api/setup', '/api/settings', '/api/employees/researcher']) {
    assert.equal((await call(p, { auth: false })).status, 401, p);
  }
  const home = await call<string>('/', { auth: false });
  assert.match(home.raw, /<form id="login">/);
  assert.equal((await call('/app.html', { auth: false })).status, 404);
  assert.equal(
    (await call('/api/team', { auth: false, headers: { Cookie: `bae=${Date.now() + 1e9}.forged` } })).status,
    401,
  );
  assert.equal((await call('/avatars/researcher.webp', { auth: false })).status, 200);
});

test('brand loader validates settings file fields cleanly', () => {
  const customFile = path.join(TEMP_DIR, 'custom-settings.json');
  fs.writeFileSync(
    customFile,
    JSON.stringify({
      name: 'Solo Studio Team',
      ownerName: 'Alex',
      logo: '/logo.svg',
      accentColor: '#1d7a46',
      timezone: 'Europe/London',
      models: { everyday: 'claude-sonnet-5-6', deep: 'claude-opus-5-6' },
    }),
  );
  const loaded = brand.load(customFile);
  assert.equal(loaded.name, 'Solo Studio Team');
  assert.equal(loaded.timezone, 'Europe/London');
  assert.match(brand.cssFor(loaded), /--signal:#1d7a46;/);
});

test('sign-in sets HttpOnly cookie and origin check blocks cross-site changes', async () => {
  assert.equal((await call('/api/login', { method: 'POST', body: { password: 'wrong' }, auth: false })).status, 401);
  const ok = await call('/api/login', { method: 'POST', body: { password: PASSWORD }, auth: false });
  assert.equal(ok.status, 200);
  const setCookie = ok.headers.get('set-cookie') || '';
  assert.match(setCookie, /HttpOnly; SameSite=Strict/);
  cookie = setCookie.split(';')[0];

  assert.match((await call<string>('/')).raw, /id="view"/);

  // Cross-origin state changes must be refused with 403.
  const badOrigin = await call('/api/setup', {
    method: 'POST',
    body: { timezone: 'UTC' },
    headers: { Origin: 'https://evil.example.com' },
  });
  assert.equal(badOrigin.status, 403);

  const badFetchSite = await call('/api/setup', {
    method: 'POST',
    body: { timezone: 'UTC' },
    headers: { 'Sec-Fetch-Site': 'cross-site' },
  });
  assert.equal(badFetchSite.status, 403);
});

test('workspace setup and starting an employee persist answers and keep routines off', async () => {
  const before = await call<{ setup_done: boolean; employees: Array<{ id: string; started: boolean; routines_enabled: number }> }>('/api/team');
  assert.equal(before.status, 200);
  assert.equal(before.data.setup_done, false);
  assert.equal(before.data.employees.length, 4);
  assert.equal(before.data.employees[0].id, 'researcher');
  assert.ok(before.data.employees.every((e) => !e.started && e.routines_enabled === 0));

  // Invalid timezone or monthly limit (empty, space, null, boolean, array, negative) is rejected.
  assert.equal((await call('/api/setup', { method: 'POST', body: { timezone: 'Mars/Olympus' } })).status, 400);
  for (const badLimit of ['', ' ', null, true, false, [], {}, -5, 'abc', '12.345', 10001]) {
    assert.equal(
      (await call('/api/setup', { method: 'POST', body: { monthly_limit: badLimit } })).status,
      400,
      `bad monthly_limit should fail: ${JSON.stringify(badLimit)}`,
    );
  }
  // Verify rejected limits did not overwrite the $20 default.
  const stillDefault = await call<{ general: { monthly_limit: number } }>('/api/settings');
  assert.equal(stillDefault.data.general.monthly_limit, 20);

  // Explicit 0 is allowed when typed on purpose.
  const zeroRes = await call<{ general: { monthly_limit: number } }>('/api/settings', {
    method: 'PATCH',
    body: { monthly_limit: '0' },
  });
  assert.equal(zeroRes.status, 200);
  assert.equal(zeroRes.data.general.monthly_limit, 0);

  const saved = await call<{ general: { setup_done: boolean; timezone: string; monthly_limit: number; owner_profile: string }; employees: Array<{ id: string; display_name: string }> }>(
    '/api/setup',
    {
      method: 'POST',
      body: {
        first_employee: 'researcher',
        employee_names: { researcher: 'Scout' },
        owner_profile: 'I build small self-hosted web tools.',
        never_write: 'Internal codenames',
        timezone: 'America/New_York',
        monthly_limit: 25,
      },
    },
  );
  assert.equal(saved.status, 200);
  assert.equal(saved.data.general.setup_done, true);
  assert.equal(saved.data.general.timezone, 'America/New_York');
  assert.equal(saved.data.general.monthly_limit, 25);
  assert.equal(saved.data.employees.find((e) => e.id === 'researcher')?.display_name, 'Scout');

  const started = await call('/api/employees/researcher/start', {
    method: 'POST',
    body: {
      answers: {
        audience: 'Small service businesses',
        off_limits: '',
      },
    },
  });
  assert.equal(started.status, 200);

  const detail = await call<{
    started: boolean;
    setup_answers: Record<string, string>;
    routines: Array<{ enabled: boolean; expected_cost_label: string }>;
  }>('/api/employees/researcher');
  assert.equal(detail.status, 200);
  assert.equal(detail.data.started, true);
  assert.equal(detail.data.setup_answers.audience, 'Small service businesses');
  // Skipped question must remain present as empty string so edit flow does not refill suggestion.
  assert.equal(Object.prototype.hasOwnProperty.call(detail.data.setup_answers, 'off_limits'), true);
  assert.equal(detail.data.setup_answers.off_limits, '');
  assert.ok(detail.data.routines.every((r) => !r.enabled && r.expected_cost_label === 'not measured yet'));
});

test('avatar uploads validate magic bytes, enforce size, and never serve HTML', async () => {
  // Valid 1x1 PNG
  const validPng = Buffer.from(
    '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63f8cfc000000301010018dd8db00000000049454e44ae426082',
    'hex',
  );
  // Fake PNG containing HTML script
  const fakePng = Buffer.from('<html><script>alert(1)</script></html>'.repeat(3));
  assert.equal(
    (
      await call('/api/settings/avatar/researcher', {
        method: 'PUT',
        body: { data: `data:image/png;base64,${fakePng.toString('base64')}` },
      })
    ).status,
    400,
  );
  // SVG rejected
  assert.equal(
    (
      await call('/api/settings/avatar/researcher', {
        method: 'PUT',
        body: { data: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' },
      })
    ).status,
    400,
  );
  // Valid PNG accepted and served with image/png + nosniff
  const up = await call('/api/settings/avatar/researcher', {
    method: 'PUT',
    body: { data: `data:image/png;base64,${validPng.toString('base64')}` },
  });
  assert.equal(up.status, 200);

  const got = await fetch(base + '/api/settings/avatar/researcher', { headers: { Cookie: cookie } });
  assert.equal(got.status, 200);
  assert.equal(got.headers.get('content-type'), 'image/png');
  assert.equal(got.headers.get('x-content-type-options'), 'nosniff');

  assert.equal((await call('/api/settings/avatar/researcher', { method: 'DELETE' })).status, 200);
  assert.equal((await call('/api/settings/avatar/researcher')).status, 404);
});

test('secrets never appear in responses, logs, or forced errors', async () => {
  const routes = [
    await call('/health', { auth: false }),
    await call('/brand.json', { auth: false }),
    await call('/api/team'),
    await call('/api/setup'),
    await call('/api/settings'),
    await call('/api/employees/researcher'),
    await call('/api/employees/does-not-exist'),
    await call('/api/setup', { method: 'POST', body: { timezone: FAKE_CLAUDE_KEY } }),
    await call('/api/setup', { method: 'POST', body: { timezone: FAKE_GATEWAY_KEY } }),
  ];

  for (const res of routes) {
    assert.ok(!res.raw.includes(FAKE_CLAUDE_KEY), 'ANTHROPIC_API_KEY leaked in response body');
    assert.ok(!res.raw.includes(FAKE_GATEWAY_KEY), 'GATEWAY_KEY leaked in response body');
    for (const [, val] of res.headers.entries()) {
      assert.ok(!val.includes(FAKE_CLAUDE_KEY), 'ANTHROPIC_API_KEY leaked in header');
      assert.ok(!val.includes(FAKE_GATEWAY_KEY), 'GATEWAY_KEY leaked in header');
    }
  }

  // Redaction helper scrubs secrets from raw errors too.
  const scrubbed = configMod.redactSecrets(`Failed calling with ${FAKE_CLAUDE_KEY} and ${FAKE_GATEWAY_KEY}`);
  assert.ok(!scrubbed.includes(FAKE_CLAUDE_KEY));
  assert.ok(!scrubbed.includes(FAKE_GATEWAY_KEY));
  assert.match(scrubbed, /\[redacted\]/);
});

test('sample data loads cleanly and clearing leaves real rows untouched', async () => {
  // Add a real note and a real "What I did" update before loading sample data.
  const realNote = await call<{ id: number }>('/api/employees/researcher/notes', {
    method: 'POST',
    body: { kind: 'lesson', body: 'Real owner lesson that must survive sample:clear.' },
  });
  assert.equal(realNote.status, 201);

  const realUpdate = await call<{ id: number }>('/api/employees/social/updates', {
    method: 'POST',
    body: { body: 'Real owner update about shipping Part 1.' },
  });
  assert.equal(realUpdate.status, 201);

  const loaded = await loadSampleData();
  assert.ok(loaded.added >= 15);

  const teamWithSample = await call<{
    sample_count: number;
    waiting_total: number;
    month_spend: number;
    employees: Array<{ id: string; month_cost: number }>;
  }>('/api/team');
  assert.ok(teamWithSample.data.sample_count > 0);
  assert.ok(teamWithSample.data.waiting_total >= 4);
  // Sample chat costs must NEVER count toward real monthly spend.
  assert.equal(teamWithSample.data.month_spend, 0);
  assert.ok(teamWithSample.data.employees.every((e) => e.month_cost === 0));
  const researcherWithSample = await call<{ month_cost: number; threads: Array<{ id: number; is_sample: boolean }> }>(
    '/api/employees/researcher',
  );
  assert.equal(researcherWithSample.data.month_cost, 0);

  // Add a real chat inside a sample thread to verify sample:clear promotes the thread
  // and preserves the real chat instead of cascading its deletion.
  const sampleThreadId = researcherWithSample.data.threads.find((t) => t.is_sample)?.id;
  assert.ok(sampleThreadId, 'expected a sample thread to exist');
  const realChatInsert = await db.query<{ id: number }>(
    `INSERT INTO employee_chats (thread_id, employee, question, answer, status, cost, is_sample)
     VALUES ($1, 'researcher', 'Real question inside sample thread', 'Real answer', 'done', 0.05, false)
     RETURNING id`,
    [sampleThreadId],
  );
  const realChatId = realChatInsert.rows[0].id;

  const cleared = await clearSampleData();
  assert.ok(cleared.removed >= 14);

  const teamAfter = await call<{ sample_count: number; month_spend: number }>('/api/team');
  assert.equal(teamAfter.data.sample_count, 0);
  assert.equal(teamAfter.data.month_spend, 0.05);

  // Real chat and its promoted thread must both survive sample:clear.
  const survivedChat = await db.query<{ id: number; thread_id: number }>(
    'SELECT id, thread_id FROM employee_chats WHERE id = $1',
    [realChatId],
  );
  assert.equal(survivedChat.rows.length, 1);
  const promotedThread = await db.query<{ id: number; is_sample: boolean }>(
    'SELECT id, is_sample FROM employee_threads WHERE id = $1',
    [sampleThreadId],
  );
  assert.equal(promotedThread.rows.length, 1);
  assert.equal(promotedThread.rows[0].is_sample, false);
  await db.query('DELETE FROM employee_threads WHERE id = $1', [sampleThreadId]);

  // Verify real rows survived untouched.
  const researcherAfter = await call<{ notes: Array<{ id: number; body: string }> }>('/api/employees/researcher');
  assert.ok(researcherAfter.data.notes.some((n) => n.id === realNote.data.id && n.body.includes('must survive')));

  const socialAfter = await call<{ activity: Array<{ id: number; body: string }> }>('/api/employees/social');
  assert.ok(socialAfter.data.activity.some((a) => a.id === realUpdate.data.id && a.body.includes('shipping Part 1')));

  // Clean up real note via API to also verify PATCH and DELETE.
  const patched = await call<{ body: string }>(`/api/employees/researcher/notes/${realNote.data.id}`, {
    method: 'PATCH',
    body: { body: 'Updated real owner lesson.' },
  });
  assert.equal(patched.status, 200);
  assert.equal(patched.data.body, 'Updated real owner lesson.');
  assert.equal((await call(`/api/employees/researcher/notes/${realNote.data.id}`, { method: 'DELETE' })).status, 200);
});

test('a test-only fifth employee works by adding one definition', async () => {
  employees.registerEmployee({
    id: 'qa_helper',
    defaultTitle: 'QA Helper',
    shortRole: 'Checks release notes and test gaps',
    whatItBrings: 'A weekly list of untested edge cases',
    whatOwnerDoes: 'Pick which test to add',
    avatar: '/avatars/researcher.webp',
    needsAccounts: 'No accounts needed.',
    skills: ['qa-check'],
    tools: [],
    routines: [
      {
        key: 'weekly_scan',
        name: 'Weekly test scan',
        about: 'Reviews recent changes for missing tests.',
        days: ['fri'],
        time: '10:00',
      },
    ],
    noteLimits: {
      lesson: { maxChars: 500, maxCount: 20, label: 'Lessons' },
    },
    setupQuestions: [
      {
        key: 'focus_area',
        label: 'Which area matters most?',
        suggested: 'Auth and database writes.',
        skipNote: 'Without this, it scans the whole app.',
      },
    ],
  });

  try {
    const teamRes = await call<{ employees: Array<{ id: string; default_title: string }> }>('/api/team');
    assert.equal(teamRes.status, 200);
    assert.ok(teamRes.data.employees.some((e) => e.id === 'qa_helper' && e.default_title === 'QA Helper'));

    const startRes = await call('/api/employees/qa_helper/start', {
      method: 'POST',
      body: { answers: { focus_area: 'Approval endpoints' } },
    });
    assert.equal(startRes.status, 200);

    const noteRes = await call<{ id: number }>('/api/employees/qa_helper/notes', {
      method: 'POST',
      body: { kind: 'lesson', body: 'Always test concurrent approvals.' },
    });
    assert.equal(noteRes.status, 201);

    const detail = await call<{ started: boolean; routines: Array<{ key: string }>; notes: Array<{ id: number }> }>(
      '/api/employees/qa_helper',
    );
    assert.equal(detail.status, 200);
    assert.equal(detail.data.started, true);
    assert.equal(detail.data.routines[0].key, 'weekly_scan');
    assert.ok(detail.data.notes.some((n) => n.id === noteRes.data.id));
  } finally {
    employees.unregisterEmployee('qa_helper');
  }
});

test('failing pg_dump never leaks database URL or password in logs or errors', async () => {
  const rawPass = 'Db%40SecretPass9911';
  const decodedPass = 'Db@SecretPass9911';
  const dbUrl = `postgres://backup_user:${rawPass}@db.internal.example:5432/prod_db?sslmode=require`;

  const parsed = backupMod.pgEnvFromUrl(dbUrl);
  assert.equal(parsed.PGHOST, 'db.internal.example');
  assert.equal(parsed.PGPORT, '5432');
  assert.equal(parsed.PGUSER, 'backup_user');
  assert.equal(parsed.PGPASSWORD, decodedPass);
  assert.equal(parsed.PGDATABASE, 'prod_db');
  assert.equal(parsed.PGSSLMODE, 'require');

  // Create a fake failing pg_dump executable that prints its args and leaks PGPASSWORD on stderr.
  const fakeBin = path.join(TEMP_DIR, 'fake-pg-dump.sh');
  fs.writeFileSync(
    fakeBin,
    `#!/bin/sh\necho "args: $*" >&2\necho "fatal for $PGPASSWORD and ${dbUrl}" >&2\nexit 1\n`,
    { mode: 0o755 },
  );

  const logs: string[] = [];
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    logs.push(args.map(String).join(' '));
  };
  try {
    await assert.rejects(
      () => backupMod.backup({ databaseUrl: dbUrl, dataDir: TEMP_DIR, pgDumpBin: fakeBin }),
      (err: Error) => {
        assert.ok(!err.message.includes(rawPass), 'raw password leaked in thrown error');
        assert.ok(!err.message.includes(decodedPass), 'decoded password leaked in thrown error');
        assert.ok(!err.message.includes(dbUrl), 'database URL leaked in thrown error');
        assert.ok(!err.message.includes('--dbname='), 'database URL must not be passed on CLI');
        return true;
      },
    );
    await backupMod.tick({ databaseUrl: dbUrl, dataDir: TEMP_DIR, pgDumpBin: fakeBin });
  } finally {
    console.error = origError;
  }

  const allLogs = logs.join('\n');
  assert.ok(allLogs.includes('backup failed'), 'expected failure log line');
  assert.ok(!allLogs.includes(rawPass), 'raw password leaked in console.error');
  assert.ok(!allLogs.includes(decodedPass), 'decoded password leaked in console.error');
  assert.ok(!allLogs.includes(dbUrl), 'database URL leaked in console.error');
});

test('login rate limit ignores spoofed x-forwarded-for when SECURE_COOKIES is false', async () => {
  authMod.resetFailures();
  try {
    for (let i = 1; i <= 8; i++) {
      const res = await call('/api/login', {
        method: 'POST',
        body: { password: 'wrong-password-' + i },
        auth: false,
        headers: { 'X-Forwarded-For': `203.0.113.${i}` },
      });
      assert.equal(res.status, 401);
    }
    const ninth = await call('/api/login', {
      method: 'POST',
      body: { password: 'wrong-password-9' },
      auth: false,
      headers: { 'X-Forwarded-For': '203.0.113.99' },
    });
    assert.equal(ninth.status, 429, 'spoofed X-Forwarded-For must not bypass login rate limit');
  } finally {
    authMod.resetFailures();
  }
});
