import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('Set TEST_DATABASE_URL to an empty throwaway Postgres database. The tests wipe it.');
}

const GATEWAY_KEY = 'fake-gateway-key-'.padEnd(40, 'g');
const TEMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bae-part6-test-'));

Object.assign(process.env, {
  DATABASE_URL: process.env.TEST_DATABASE_URL,
  DASHBOARD_PASSWORD: 'test-part6-password-123',
  SESSION_SECRET: 'q'.repeat(40),
  ANTHROPIC_API_KEY: 'sk-ant-part6-secret-key-55667788',
  DATA_DIR: TEMP_DIR,
  PUBLIC_URL: 'http://localhost',
  SECURE_COOKIES: 'false',
  PORT: '0',
});

import type * as ConfigMod from '../src/config';
import type * as DbMod from '../src/db';
import type * as BackupMod from '../src/backup';
import type * as ClaudeMod from '../src/claude';
import type * as ClockMod from '../src/clock';
import type * as EngineMod from '../src/engine';
import type * as GatewayMod from '../src/gateway';
import type * as DraftsMod from '../src/drafts';
import type * as LocalMod from '../src/localtime';
import type * as PlatformsMod from '../src/platforms';
import type * as SocialMod from '../src/social';
import type * as ProofMod from '../src/proof';
import type * as ServerMod from '../src/server';
import type * as SettingsMod from '../src/settings';
import type * as SampleMod from '../scripts/sample-data';

const config = (require('../src/config') as typeof ConfigMod).default;
const db = require('../src/db') as typeof DbMod;
const backup = require('../src/backup') as typeof BackupMod;
const claude = require('../src/claude') as typeof ClaudeMod;
const clock = require('../src/clock') as typeof ClockMod;
const engine = require('../src/engine') as typeof EngineMod;
const gateway = require('../src/gateway') as typeof GatewayMod;
const drafts = require('../src/drafts') as typeof DraftsMod;
const { parseLocal, toLocal } = require('../src/localtime') as typeof LocalMod;
const { postLength } = require('../src/platforms') as typeof PlatformsMod;
const social = require('../src/social') as typeof SocialMod;
const { ProofTracker } = require('../src/proof') as typeof ProofMod;
const settings = require('../src/settings') as typeof SettingsMod;
const { start } = require('../src/server') as typeof ServerMod;
const { loadSampleData, clearSampleData } = require('../scripts/sample-data') as typeof SampleMod;

type Json = Record<string, unknown>;
type ClaudeReply = ClaudeMod.ClaudeReply;

let server: Server;
let base = '';
let cookie = '';

// --- A fake gateway on localhost. It never sends anything, it only writes down what it was asked. ---

const fake = { mode: 'ok' as 'ok' | 'refuse' | 'hang up', sends: [] as Json[], keys: [] as string[] };

const fakeGateway = http.createServer((req, res) => {
  void (async () => {
    let raw = '';
    for await (const chunk of req) raw += String(chunk);
    fake.sends.push(JSON.parse(raw) as Json);
    fake.keys.push(String(req.headers['idempotency-key'] || ''));
    if (fake.mode === 'hang up') return req.socket.destroy();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(fake.mode === 'ok' ? { ok: true, message_id: `post-${fake.sends.length}`, url: `https://social.example/p/${fake.sends.length}` } : { ok: false, error: 'Token expired' }));
  })();
});

async function call<T = Json>(pathname: string, method = 'GET', body?: unknown, auth = true): Promise<{ status: number; raw: string; data: T }> {
  const res = await fetch(base + pathname, {
    method,
    headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...(auth && { Cookie: cookie }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await res.text();
  let data: unknown = raw;
  try { data = JSON.parse(raw); } catch { /* plain text */ }
  return { status: res.status, raw, data: data as T };
}

const ANSWERS = { accounts: 'LinkedIn for me and for the company.', topics: 'Workflows, small teams, plain software', off_limits: 'Politics, Harbor Hosting' };

async function reset(answers: Record<string, string> = ANSWERS): Promise<void> {
  await engine.waitForIdle();
  claude.setTransport(null);
  Object.assign(fake, { mode: 'ok', sends: [], keys: [] });
  config.gatewayUrl = `http://127.0.0.1:${(fakeGateway.address() as AddressInfo).port}/hook`;
  config.gatewayKey = GATEWAY_KEY;
  config.gatewayPosts = ['linkedin_personal'];
  for (const t of ['employee_drafts', 'trends', 'shots', 'posts', 'employee_questions', 'employee_chats', 'employee_threads', 'employee_log', 'employee_notes', 'settings']) {
    await db.query(`DELETE FROM ${t}`);
  }
  await settings.saveGeneralSetup({ timezone: 'UTC', monthly_limit: 20, owner_name: 'Sam Rivers', never_write: 'guru', mark_done: true });
  await settings.saveEmployeeSetup('social', { answers }, true);
  chat = await newChat();
}

const tools = social.buildSocialTools();
let chat = 0;

async function newChat(question = 'Write a post', routine: string | null = null): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    "INSERT INTO employee_chats (employee, routine_key, question, status, is_sample) VALUES ('social', $1, $2, 'done', false) RETURNING id",
    [routine, question],
  );
  return rows[0].id;
}

type Ctx = Parameters<typeof tools.save_post.run>[1];
function ctx(over: Json = {}): Ctx {
  return { employeeId: 'social', chatId: chat, draftId: null, deep: true, proof: new ProofTracker(), markOutsideText: engine.markOutsideText, ...over } as Ctx;
}

async function update(body = 'Cut the contact form from 11 questions to 3. More people finish it now.'): Promise<number> {
  return (await db.query<{ id: number }>("INSERT INTO employee_log (employee, kind, body, is_sample) VALUES ('social', 'owner', $1, false) RETURNING id", [body])).rows[0].id;
}

const TEXT = 'I cut our contact form from 11 questions to 3.\n\nThe other eight were for us, not for the person who fills it in.\n\nMore people finish it now.';
const run = async (name: string, input: Json, c = ctx()): Promise<Json> => JSON.parse(await tools[name].run(input, c)) as Json;

async function post(over: Json = {}, c = ctx()): Promise<{ draft: number; post: number }> {
  const id = await update();
  const out = await run('save_post', {
    platform: 'linkedin_personal', topic: 'work', title: 'Three questions', body: TEXT,
    sources: [{ fact: 'The form went from 11 questions to 3.', from: 'update', update_id: id }], ...over,
  }, c);
  return { draft: Number(out.draft_id), post: Number(out.post_id) };
}

interface View {
  id: number; status: string; fingerprint: string; final_text: string; body: string; flags: string[]; can_approve: boolean; by_gateway: boolean;
  problem: { text: string } | null; send_error: string | null; planned_at: string | null; account: string; previous: { note: string } | null;
}
const view = async (id: number): Promise<View> => (await call<View>(`/api/drafts/${id}`)).data;
const press = async (id: number, what: string, body?: Json): Promise<{ status: number; raw: string; data: View }> =>
  call<View>(`/api/drafts/${id}/${what}`, 'POST', body || { fingerprint: (await view(id)).fingerprint });
const row = async (id: number): Promise<Json> => (await db.query('SELECT * FROM posts WHERE id = $1', [id])).rows[0] as Json;
const soon = (hours: number): Date => new Date(Date.now() + hours * 3_600_000);

const reply = (content: unknown[], stop: string): ClaudeReply =>
  ({ id: 'm', type: 'message', role: 'assistant', model: 'test', content, stop_reason: stop, usage: { input_tokens: 10, output_tokens: 5 } }) as unknown as ClaudeReply;

test.before(async () => {
  await new Promise<void>((r) => fakeGateway.listen(0, '127.0.0.1', r));
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  server = await start();
  clock.stop();
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
  config.publicUrl = base;
  const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'test-part6-password-123' }) });
  cookie = (login.headers.get('set-cookie') || '').split(';')[0];
});

test.beforeEach(async () => { await reset(); });

test.after(async () => {
  await engine.waitForIdle();
  clock.stop();
  server.closeAllConnections();
  server.close();
  fakeGateway.closeAllConnections();
  fakeGateway.close();
  await db.pool?.end();
  fs.rmSync(TEMP_DIR, { recursive: true, force: true });
});

test('one idea becomes a draft for one platform, comes back with a note, changes, and is approved', async () => {
  assert.equal((await call('/api/social/ideas', 'POST', { idea: 'The form with three questions\nWe had eleven.' })).status, 201);
  const idea = (await db.query("SELECT id, title FROM posts WHERE status = 'idea'")).rows[0] as { id: number; title: string };
  assert.equal(idea.title, 'The form with three questions');
  const id = await update();
  const source = { fact: 'The form went from 11 questions to 3.', from: 'update', update_id: id };

  // A run the way the engine does it: Claude asks for tools, the server runs them.
  const seen: string[] = [];
  const script = (steps: Array<[string, Json]>): void => {
    let step = 0;
    claude.setTransport(async (req) => {
      seen.push(JSON.stringify(req));
      const next = steps[step++];
      return next ? reply([{ type: 'tool_use', id: `t${step}-${seen.length}`, name: next[0], input: next[1] }], 'tool_use') : reply([{ type: 'text', text: 'It waits for you.' }], 'end_turn');
    });
  };
  const input = { post_id: idea.id, platform: 'linkedin_personal', topic: 'work', title: 'Three questions', body: TEXT, sources: [source] };
  script([['read_updates', {}], ['deep_work', {}], ['save_post', input]]);
  assert.equal((await call(`/api/social/posts/${idea.id}/write`, 'POST', {})).status, 201);
  await engine.waitForIdle();
  assert.ok(seen[0].includes(`post_id ${idea.id}`));
  const d = (await db.query("SELECT id FROM employee_drafts WHERE target_table = 'posts'")).rows[0] as { id: number };
  assert.ok(d, seen[seen.length - 1].slice(-330));
  const first = await view(d.id);
  assert.equal(first.status, 'waiting');
  assert.equal(first.final_text, TEXT);
  assert.deepEqual(first.flags, []);
  assert.equal((await call(`/api/social/posts/${idea.id}/write`, 'POST', {})).status, 409);

  const shorter = 'I cut our contact form from 11 questions to 3.\n\nThe other eight were for us.';
  script([['deep_work', {}], ['save_post', { ...input, body: shorter }]]);
  const back = await press(d.id, 'send-back', { note: 'Shorter, and stop after the second line.' });
  assert.equal(back.status, 201, back.raw);
  await engine.waitForIdle();
  const second = await view(d.id);
  assert.equal(second.status, 'waiting');
  assert.equal(second.body, shorter);
  assert.match(second.previous?.note || '', /Shorter/);
  assert.equal(second.planned_at, first.planned_at, 'a rewrite keeps the planned time');

  assert.equal((await press(d.id, 'approve', { fingerprint: first.fingerprint })).status, 409, 'the old text cannot be approved');
  const yes = await press(d.id, 'approve');
  assert.equal(yes.data.status, 'approved', yes.raw);
  assert.equal(fake.sends.length, 0, 'nothing leaves before its time');
});

test('an approved post goes out at its planned time, once, with exactly the approved text', async () => {
  const p = await post();
  const planned = new Date(String((await view(p.draft)).planned_at));
  assert.equal(planned.getUTCHours(), 14);
  await run('save_shot', { title: 'The new form', what_to_show: 'The form on a phone, with no names on it.', media: 'photo', hold: 'upright', post_id: p.post });
  assert.equal((await press(p.draft, 'approve')).data.status, 'approved');
  assert.equal(await drafts.sendDue(new Date(planned.getTime() - 60_000)), 0);
  assert.equal((await call(`/api/drafts/${p.draft}`, 'PATCH', { fingerprint: (await view(p.draft)).fingerprint, body: 'Other text here.' })).status, 409, 'approved text cannot be changed');
  const due = new Date(planned.getTime() + 60_000);
  const both = await Promise.all([drafts.sendDue(due), drafts.sendDue(due)]);
  assert.equal(both[0] + both[1], 1);
  assert.equal(fake.sends.length, 1);
  const { idempotency_key: key, ...sent } = fake.sends[0];
  assert.deepEqual(sent, { action: 'post.publish', version: 1, platform: 'linkedin_personal', title: 'Three questions', text: TEXT });
  assert.ok(String(key).length > 10);
  assert.equal((await view(p.draft)).status, 'sent');
  const saved = await row(p.post);
  assert.equal(saved.status, 'posted');
  assert.equal(saved.url, 'https://social.example/p/1');
  assert.equal((await db.query('SELECT status FROM shots')).rows[0].status, 'skipped');
  assert.equal((await db.query("SELECT count(*)::int AS n FROM employee_log WHERE body LIKE 'Posted %'")).rows[0].n, 1);
});

test('take back, a gateway that says no, one that says nothing, and one that lost the account', async () => {
  const p = await post();
  await press(p.draft, 'approve');
  assert.equal((await press(p.draft, 'take-back', {})).data.status, 'waiting');
  assert.equal((await press(p.draft, 'take-back', {})).status, 409);
  assert.equal(await drafts.sendDue(soon(100)), 0);

  await press(p.draft, 'approve');
  fake.mode = 'refuse';
  await drafts.sendDue(soon(100));
  const no = await view(p.draft);
  assert.equal(no.status, 'waiting');
  assert.match(no.send_error || '', /Token expired/);
  assert.equal(await drafts.sendDue(soon(200)), 0, 'a refused post is not tried again by itself');

  await press(p.draft, 'approve');
  config.gatewayPosts = [];
  await drafts.sendDue(soon(100));
  assert.match((await view(p.draft)).send_error || '', /cannot send/);
  config.gatewayPosts = ['linkedin_personal'];

  // No planned time: it leaves right after the yes.
  const edited = await call<View>(`/api/drafts/${p.draft}`, 'PATCH', { fingerprint: (await view(p.draft)).fingerprint, planned_local: '' });
  assert.equal(edited.data.planned_at, null, edited.raw);
  fake.mode = 'hang up';
  assert.equal((await press(p.draft, 'approve')).data.status, 'unsure');
  const tries = fake.sends.length;
  await drafts.sendDue(soon(100));
  assert.equal(fake.sends.length, tries);
  assert.equal((await press(p.draft, 'arrived', { arrived: true })).status, 200);
  assert.equal((await row(p.post)).status, 'posted');
});

test('an account the gateway does not know is posted by hand, and Instagram always is', async () => {
  const p = await post({ platform: 'x_personal', body: 'I cut our contact form from 11 questions to 3. More people finish it now.' });
  const v = await view(p.draft);
  assert.equal(v.by_gateway, false);
  assert.equal(v.can_approve, false);
  assert.equal((await press(p.draft, 'approve')).status, 409);
  assert.equal((await press(p.draft, 'sent-by-hand')).data.status, 'sent_by_hand');
  assert.equal((await row(p.post)).status, 'posted');
  assert.equal(fake.sends.length, 0);
  config.gatewayPosts = ['instagram'];
  assert.equal(gateway.canPublish('instagram'), false);
  assert.match(gateway.setupProblem() || '', /Instagram needs a picture/);
  config.gatewayPosts = ['myspace'];
  assert.match(gateway.setupProblem() || '', /myspace/);
});

test('a post needs the stronger model, true sources, and nothing from the owner\'s own no list', async () => {
  await assert.rejects(post({}, ctx({ deep: false })), /deep_work/);
  await assert.rejects(post({ sources: [] }), /sources needs/);
  await assert.rejects(post({ sources: [{ fact: 'It is true.', from: 'update', update_id: 999999 }] }), /no update or log entry/);
  await assert.rejects(post({ platform: 'myspace' }), /platform must be/);
  await assert.rejects(post({ platform: 'x', body: 'word '.repeat(80) }), /Too long/);
  await assert.rejects(post({ body: `${TEXT}\n\nAsk [name] about it.` }), /Blanks/);
  await assert.rejects(post({ body: `${TEXT}\n\nHarbor Hosting did not like it.` }), /never wants/);
  await assert.rejects(post({ body: `${TEXT}\n\nI am no guru.` }), /never wants/);
  await assert.rejects(post({ body: `${TEXT}\n\nhttps://nobody.example/opened` }), /Nobody opened/);
  await assert.rejects(post({ when: 'tomorrow' }), /when must be/);
  await assert.rejects(post({ when: '2020-01-01 10:00' }), /past/);

  const page = 'https://news.example/forms';
  const words = 'Short forms win because every extra question gives the reader one more reason to leave.';
  const about = [{ fact: 'A study likes short forms.', from: 'page', url: page, quote: 'every extra question gives the reader one more reason to leave' }];
  await assert.rejects(post({ sources: about }), /did not open/);
  const c = ctx();
  c.proof.recordOpened(page, words, 'web_fetch');
  await assert.rejects(post({ sources: [{ ...about[0], quote: 'forms are dead now' }] }, c), /do not stand/);
  await assert.rejects(post({ sources: about, body: `${TEXT} ${words}` }, c), /copied from the page/);
  const ok = await post({ sources: about }, c);
  // The update is not cited here, so its numbers have no source and are flagged.
  assert.ok((await view(ok.draft)).flags.some((f) => /11/.test(f)), JSON.stringify((await view(ok.draft)).flags));
  // Sent back later: the page was not opened in the new run, but the same words were proven before.
  await db.query("UPDATE employee_drafts SET status = 'returned' WHERE id = $1", [ok.draft]);
  await run('save_post', { post_id: ok.post, platform: 'linkedin_personal', topic: 'news', title: 'Short forms', body: 'I like short forms. Here is why I cut mine.', sources: about }, ctx({ draftId: ok.draft }));
  assert.equal((await view(ok.draft)).body, 'I like short forms. Here is why I cut mine.');
});

test('worn-out lines, hype and too many hashtags are flagged, and the owner may still decide', async () => {
  const p = await post({ body: `${TEXT}\n\nLet that sink in.\n\nThoughts?\n#forms #web #work #people` });
  const flags = (await view(p.draft)).flags.join('|');
  assert.match(flags, /let that sink in/i);
  assert.match(flags, /empty question/);
  assert.match(flags, /4 hashtags/);
  const saved = await call<View>(`/api/drafts/${p.draft}`, 'PATCH', { fingerprint: (await view(p.draft)).fingerprint, body: `${TEXT} It took 99 days.`, planned_local: toLocal(soon(48), 'UTC') });
  assert.equal(saved.status, 200, saved.raw);
  assert.match(saved.data.flags.join('|'), /99/);
  const r = await row(p.post);
  assert.match(String(r.owner_body), /99 days/);
  assert.ok(!String(r.drafted).includes('99'));
  const long = await call<View>(`/api/drafts/${p.draft}`, 'PATCH', { fingerprint: saved.data.fingerprint, body: 'x'.repeat(3100) });
  assert.match(long.data.problem?.text || '', /Too long/);
});

test('limits: 8 posts, 6 ideas, 5 requests, one account once in a routine, no repeats, one post a day on an account', async () => {
  const days: string[] = [];
  const stories = ['Coffee tastes better near a window seat.', 'Printers fear only silence and patience.', 'Our cat walked over the budget sheet.', 'Monday meetings moved outdoors again.', 'Nobody reads manuals until midnight.', 'Old keyboards sound like rain falling.', 'Paper maps never lose their signal.', 'Umbrellas vanish faster than pens do.'];
  for (const body of stories) {
    const p = await post({ body, title: body.slice(0, 20) });
    days.push(String((await view(p.draft)).planned_at).slice(0, 10));
  }
  assert.equal(new Set(days).size, 8);
  await assert.rejects(post(), /8 posts wait/);
  assert.match((await social.skipReason('personal'))?.text || '', /8 posts wait/);
  await db.query("UPDATE employee_drafts SET status = 'dropped' WHERE id = (SELECT max(id) FROM employee_drafts)");
  await assert.rejects(post({ body: stories[0] }), /says the same/);
  chat = await newChat('Routine', 'personal');
  await post({ platform: 'threads' });
  await db.query("UPDATE employee_drafts SET status = 'dropped' WHERE account = 'threads'");
  await assert.rejects(post({ platform: 'threads', body: stories[1] }), /already wrote a post/);

  const names = ['Slow mornings', 'Broken printers', 'Garden walks', 'Night trains', 'Loud keyboards', 'Lost umbrellas'];
  for (const title of names) await run('save_idea', { title, notes: 'It really happened on Tuesday.' });
  await assert.rejects(run('save_idea', { title: 'Seven', notes: 'It really happened on Tuesday.' }), /6 ideas are open/);
  assert.equal((await call('/api/social/ideas', 'POST', { idea: 'One more idea' })).status, 409);
  const shot = { title: 'A desk', what_to_show: 'The desk from above, no papers.', media: 'clip', hold: 'sideways', seconds: 10 };
  await assert.rejects(run('save_shot', { ...shot, seconds: 200 }), /3 to 60/);
  for (let i = 0; i < 5; i++) await run('save_shot', shot);
  await assert.rejects(run('save_shot', shot), /5 photo and clip/);
});

test('trends: only opened pages, only numbers from the page, never the same creator, and two buttons', async () => {
  const c = ctx();
  const page = 'https://blog.example/ada';
  c.proof.recordOpened(page, 'Ada Stone wrote about a broken form. 412 comments. She showed the mistake before she showed the repair and people loved it.', 'web_fetch');
  const good = { kind: 'creator', title: 'Ada Stone', url: page, numbers: '412 comments', why_it_worked: 'It opened with the mistake.', how_to_use_it: 'Show your own broken form first.' };
  await assert.rejects(run('save_trend', { ...good, url: 'https://blog.example/other' }, c), /did not open/);
  await assert.rejects(run('save_trend', { ...good, numbers: '9000 likes' }, c), /9000/);
  await assert.rejects(run('save_trend', { ...good, title: 'Bo Lake' }, c), /does not stand/);
  await assert.rejects(run('save_trend', { ...good, how_to_use_it: 'She showed the mistake before she showed the repair and people loved it.' }, c), /copied/);
  await run('save_trend', good, c);
  await assert.rejects(run('save_trend', good, c), /Never the same creator/);
  for (const title of ['Forms', 'Clinics']) await run('save_trend', { ...good, kind: 'topic', title, numbers: undefined }, c);
  for (const n of ['One', 'Two', 'Three']) await run('save_trend', { ...good, kind: 'script', title: `Script ${n}`, numbers: undefined, script: 'Look at this form. It had too many questions. Now look at this one.' }, c);
  await assert.rejects(run('save_trend', { ...good, kind: 'script', title: 'Script Four', numbers: undefined, script: 'Look at this form. It had too many questions. Now look at this one.' }, c), /already has 3/);

  const id = async (title: string): Promise<number> => (await db.query('SELECT id FROM trends WHERE title = $1', [title])).rows[0].id;
  assert.equal((await call(`/api/social/trends/${await id('Forms')}/no`, 'POST', {})).status, 200);
  assert.equal((await call(`/api/social/trends/${await id('Forms')}/no`, 'POST', {})).status, 409);
  const asked: string[] = [];
  claude.setTransport(async (req) => { asked.push(JSON.stringify(req)); return reply([{ type: 'text', text: 'Ok.' }], 'end_turn'); });
  assert.equal((await call(`/api/social/trends/${await id('Clinics')}/write`, 'POST', {})).status, 201);
  await engine.waitForIdle();
  assert.equal(asked.length, 1);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM posts WHERE status = 'idea' AND title = 'Clinics'")).rows[0].n, 1);
  const read = await tools.read_updates.run({}, ctx());
  assert.match(read, /"trends_the_owner_refused":\["Forms"\]/);
  assert.match(read, /"creators_already_shown":\["Ada Stone"\]/);
});

test('an idea without a text is written up by itself, once, and only when that is possible', async () => {
  const sent: string[] = [];
  const send = async (_id: string, body: Record<string, unknown>): Promise<void> => { sent.push(String(body.message)); };
  await run('save_idea', { title: 'Its own idea', notes: 'Not from the owner, so it waits.' });
  assert.equal(await social.writeSavedIdeas(send), null);
  await call('/api/social/ideas', 'POST', { idea: 'Why I print my to-do list', platform: 'threads' });
  await assert.rejects(social.writeSavedIdeas(async () => { throw new Error('The queue is full.'); }), /queue/);
  assert.ok(await social.writeSavedIdeas(send));
  assert.equal(await social.writeSavedIdeas(send), null);
  assert.equal(sent.length, 1);
  assert.match(sent[0], /my idea "Why I print my to-do list"/);
});

test('the review: edits side by side, and no averages under 8 posts', async () => {
  assert.match((await social.skipReason('review'))?.text || '', /Nothing was posted or changed/);
  const p = await post();
  await call(`/api/drafts/${p.draft}`, 'PATCH', { fingerprint: (await view(p.draft)).fingerprint, body: 'Three questions are enough.' });
  assert.equal(await social.skipReason('review'), null);
  const add = async (n: number): Promise<void> => {
    for (let i = 0; i < n; i++) await db.query("INSERT INTO posts (title, status, platform, posted_at, likes) VALUES ('p', 'posted', 'x', now(), $1)", [10 + i]);
  };
  await add(7);
  const few = await run('compare_edits', {});
  assert.match(String(few.averages), /None/);
  assert.equal((few.changed_by_the_owner as Json[])[0].final_text, 'Three questions are enough.');
  await add(1);
  assert.deepEqual((await run('compare_edits', {})).averages, { likes: 12.6 });
});

test('routines that have nothing to do cost nothing', async () => {
  assert.equal(await social.skipReason('trends'), null);
  assert.equal(await social.skipReason('company'), null);
  await post();
  assert.match((await social.skipReason('personal'))?.text || '', /planned for tomorrow/);
  assert.equal(await social.skipReason('company'), null);
  await settings.saveEmployeeSetup('social', { answers: { accounts: '', topics: '' } }, true);
  assert.match((await social.skipReason('trends'))?.text || '', /setup page/);
  assert.match((await social.skipReason('company'))?.text || '', /company account/);
});

test('numbers, photos, voice, and sample data that can do nothing', async () => {
  const p = await post();
  assert.equal((await call(`/api/social/posts/${p.post}`, 'POST', { action: 'numbers', likes: 3 })).status, 409, 'not out yet');
  await press(p.draft, 'sent-by-hand').then((r) => assert.equal(r.status, 200, r.raw));
  assert.equal((await call(`/api/social/posts/${p.post}`, 'POST', { action: 'numbers', likes: -1 })).status, 400);
  assert.equal((await call(`/api/social/posts/${p.post}`, 'POST', { action: 'numbers', url: 'javascript:alert(1)' })).status, 400);
  const ok = await call(`/api/social/posts/${p.post}`, 'POST', { action: 'numbers', likes: '31', url: 'https://social.example/9' });
  assert.equal(ok.data.likes, 31, ok.raw);
  assert.equal((await call('/api/social/voice', 'POST', { samples: 'short' })).status, 400);
  const asked: string[] = [];
  claude.setTransport(async (req) => { asked.push(JSON.stringify(req)); return reply([{ type: 'text', text: 'Ok.' }], 'end_turn'); });
  assert.equal((await call('/api/social/voice', 'POST', { samples: 'I write short lines. '.repeat(15) })).status, 201);
  await engine.waitForIdle();
  assert.match(asked[0], /voice skill/);
  assert.equal((await call('/api/social/ideas', 'POST', { idea: 'x y z' }, false)).status, 401);
  assert.equal((await call('/api/social/posts/1/write/more', 'POST', {})).status, 404);

  await reset();
  await loadSampleData();
  interface Page { work_items: Array<{ id: number }>; extra_items: Array<{ id: number }>; drafts: View[]; social: { trends: Array<{ id: number }>; platforms: Record<string, { by_gateway: boolean }> } }
  const page = (await call<Page>('/api/employees/social')).data;
  assert.equal(page.social.platforms.linkedin_personal.by_gateway, true);
  assert.equal(page.social.trends.length, 2);
  for (const x of page.work_items) {
    assert.equal((await call(`/api/social/posts/${x.id}`, 'POST', { action: 'remove' })).status, 409);
    assert.equal((await call(`/api/social/posts/${x.id}/write`, 'POST', {})).status, 409);
  }
  for (const x of page.social.trends) {
    assert.equal((await call(`/api/social/trends/${x.id}/write`, 'POST', {})).status, 409);
    assert.equal((await call(`/api/social/trends/${x.id}/no`, 'POST', {})).status, 409);
  }
  assert.equal((await call(`/api/social/shots/${page.extra_items[0].id}`, 'POST', { status: 'done' })).status, 409);
  assert.equal((await press(page.drafts[0].id, 'approve')).status, 409);
  await clearSampleData();
  for (const t of ['posts', 'shots', 'trends', 'employee_drafts']) assert.equal((await db.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n, 0, t);
  await backup.backup({ dataDir: TEMP_DIR });
});

test('lengths and local times', () => {
  assert.equal(postLength('x', 'Read https://example.com/a/very/long/address/that/never/ends'), 28);
  assert.equal(postLength('x', '\u{1F600}'), 2);
  assert.equal(postLength('threads', '\u{1F600}'), 1);
  assert.equal(parseLocal('2026-07-01 14:00', 'America/New_York')?.toISOString(), '2026-07-01T18:00:00.000Z');
  assert.equal(parseLocal('2026-02-30 14:00', 'UTC'), null);
  assert.equal(toLocal(new Date('2026-07-01T18:00:00Z'), 'America/New_York'), '2026-07-01T14:00');
});
