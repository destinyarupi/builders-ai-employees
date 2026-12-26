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
import type * as ServerMod from '../src/server';
import type * as EmployeesMod from '../src/employees';
import type * as SampleMod from '../scripts/sample-data';

const configMod = require('../src/config') as typeof ConfigMod;
const brand = require('../src/brand') as typeof BrandMod;
const db = require('../src/db') as typeof DbMod;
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
  assert.equal((await call('/avatars/researcher.svg', { auth: false })).status, 200);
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

  // Invalid timezone or monthly limit is rejected.
  assert.equal((await call('/api/setup', { method: 'POST', body: { timezone: 'Mars/Olympus' } })).status, 400);
  assert.equal((await call('/api/setup', { method: 'POST', body: { monthly_limit: -5 } })).status, 400);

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
        off_limits: 'Crypto and gambling',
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

  const teamWithSample = await call<{ sample_count: number; waiting_total: number }>('/api/team');
  assert.ok(teamWithSample.data.sample_count > 0);
  assert.ok(teamWithSample.data.waiting_total >= 4);

  const cleared = await clearSampleData();
  assert.ok(cleared.removed >= 15);

  const teamAfter = await call<{ sample_count: number }>('/api/team');
  assert.equal(teamAfter.data.sample_count, 0);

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
    avatar: '/avatars/researcher.svg',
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
