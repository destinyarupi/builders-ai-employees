// Approval, enforced here and nowhere else. An employee can only save a draft. The only way
// out is approve() below, called by the page after the owner pressed Approve on the exact text.
//
//   waiting -> sending -> sent          the gateway gave a message id
//                      -> waiting       the gateway said no, nothing was sent
//                      -> unsure        nobody knows, the owner checks, never tried again by itself
//   waiting -> returned -> waiting      sent back with a note, the employee rewrites it
//   waiting -> sent_by_hand | dropped
//
// A post has one more stop: waiting -> approved -> sending. It leaves at its planned time, by
// itself, and the owner can take it back until then. What leaves is the text that was approved.
import crypto from 'crypto';
import type { PoolClient, QueryResult } from 'pg';
import { redactSecrets } from './config';
import * as db from './db';
import * as gateway from './gateway';
import { HttpError, errorMessage } from './http';
import { parseLocal } from './localtime';
import { loadOwner } from './owner';

export const CHANGED_MESSAGE = 'This changed since you opened it. Read it again first.';
export const STUCK_SENDING_MS = 5 * 60 * 1000;

export type DraftStep = 'first' | 'followup' | 'reply';

export interface DraftRow {
  id: number;
  employee: string;
  kind: string;
  step: DraftStep | null;
  target_table: string | null;
  target_id: number | null;
  recipient: string | null;
  account: string | null;
  subject: string | null;
  body: string;
  files: unknown[];
  planned_at: Date | string | null;
  notes: string | null;
  sources: unknown[];
  status: string;
  version: number;
  flags: string[];
  previous: { subject: string | null; body: string; recipient: string | null; note: string | null } | null;
  return_note: string | null;
  thread_ref: string | null;
  reply_to_ref: string | null;
  sent_text: string | null;
  send_key: string | null;
  send_error: string | null;
  sent_at: Date | string | null;
  fingerprint?: string | null;
  is_sample: boolean;
}

export interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<QueryResult>;
}

export interface SentIds {
  messageId: string | null;
  threadId: string | null;
  // Where a post can be read, when the gateway knows it.
  url?: string | null;
}

export interface DraftProblem {
  text: string;
  // Set when the fix is one field on the employee's setup page.
  setup_field?: string;
  // The other side is closed or must be left alone, so rewriting makes no sense either.
  closed?: boolean;
}

// What a kind of work adds to the shared approval rules. A draft whose table has no policy
// can never be sent, so a new employee is safe before anyone thinks about it.
export interface DraftPolicy {
  // The exact text that leaves, with everything the server adds.
  compose: (draft: DraftRow, client: Queryable) => Promise<{ text: string; account: string | null }>;
  // Why this draft may not leave now, or null. Runs again inside the sending transaction.
  problem: (draft: DraftRow, client: Queryable) => Promise<DraftProblem | null>;
  // Looks at the outside world right before sending, such as the mailbox.
  lookAgain: (draft: DraftRow) => Promise<DraftProblem | null>;
  // Locks the record behind the draft, so a "stop" and a send can never cross.
  lock: (draft: DraftRow, client: Queryable) => Promise<void>;
  flags: (draft: DraftRow, client: Queryable) => Promise<string[]>;
  onSent: (draft: DraftRow, client: Queryable, ids: SentIds) => Promise<void>;
  onDropped: (draft: DraftRow, client: Queryable) => Promise<void>;
  // Checks the owner's own change. Throws HttpError when it cannot be saved.
  onEdited: (draft: DraftRow, client: Queryable) => Promise<void>;
  revisePrompt: (draft: DraftRow, note: string) => string;
}

// Texts for a form that only the owner submits. They count as used when the owner presses "I applied".
const FORM_KINDS = new Set(['letter', 'answers']);

const policies = new Map<string, DraftPolicy>();

export function registerPolicy(targetTable: string, policy: DraftPolicy): void {
  policies.set(targetTable, policy);
}

function policyFor(draft: DraftRow): DraftPolicy | null {
  return (draft.target_table && policies.get(draft.target_table)) || null;
}

function needPolicy(draft: DraftRow): DraftPolicy {
  const policy = policyFor(draft);
  if (!policy) throw new HttpError(409, 'Drafts of this kind cannot be handled yet. They come in a later part.');
  return policy;
}

// One JSON list in a fixed order, so no two fields can ever run into each other.
export function fingerprintOf(draft: DraftRow, account: string | null, finalText: string): string {
  const planned = draft.planned_at ? new Date(draft.planned_at).toISOString() : null;
  const parts = [
    'draft-v1',
    draft.id,
    draft.kind,
    draft.step,
    draft.recipient,
    account,
    draft.subject,
    finalText,
    draft.files,
    planned,
    draft.thread_ref,
    draft.reply_to_ref,
  ];
  return crypto.createHash('sha256').update(JSON.stringify(parts), 'utf8').digest('hex');
}

async function composed(
  draft: DraftRow,
  policy: DraftPolicy,
  client: Queryable,
): Promise<{ text: string; account: string | null; fingerprint: string }> {
  const { text, account } = await policy.compose(draft, client);
  return { text, account, fingerprint: fingerprintOf(draft, account, text) };
}

const OPEN = new Set(['waiting', 'approved', 'returned', 'sending', 'unsure']);

function takenByGateway(draft: DraftRow, account: string | null): boolean {
  if (draft.kind === 'email') return gateway.isConfigured();
  return draft.kind === 'post' && gateway.canPublish(account);
}

// Adds what the page needs to a stored draft: the exact text, its fingerprint, and why it cannot leave.
export async function forPage(row: DraftRow): Promise<Record<string, unknown>> {
  const { send_key: _hidden, fingerprint: _stored, ...shown } = row;
  const policy = policyFor(row);
  if (!policy) return { ...shown, final_text: row.body, fingerprint: null, problem: null, can_approve: false, handled: false };
  if (!OPEN.has(row.status)) {
    return { ...shown, final_text: row.sent_text || row.body, fingerprint: null, problem: null, can_approve: false, handled: true };
  }
  const { text, account, fingerprint } = await composed(row, policy, db);
  const byGateway = takenByGateway(row, account);
  const problem = await policy.problem(row, db);
  return {
    ...shown,
    account,
    final_text: text,
    fingerprint,
    problem,
    handled: true,
    by_gateway: byGateway,
    can_approve: byGateway && row.status === 'waiting' && !row.is_sample && !problem,
  };
}

function parseId(raw: string): number {
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(404, 'Draft not found.');
  return id;
}

async function load(id: number, client: Queryable, lock = false): Promise<DraftRow> {
  const { rows } = await client.query(`SELECT * FROM employee_drafts WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!rows[0]) throw new HttpError(404, 'Draft not found.');
  return rows[0] as DraftRow;
}

export async function getForPage(rawId: string): Promise<Record<string, unknown>> {
  return forPage(await load(parseId(rawId), db));
}

const STATUS_WORDS: Record<string, string> = {
  approved: 'You approved this one already. Take it back first.',
  sending: 'This draft is being sent right now.',
  sent: 'This draft was already sent.',
  sent_by_hand: 'You already sent this one yourself.',
  unsure: 'Nobody knows yet if this one arrived. Check it first, then press "It arrived" or "It did not arrive".',
  returned: 'This draft is being rewritten. Wait for the new version.',
  dropped: 'This draft was dropped.',
};

function mustWait(draft: DraftRow): void {
  if (draft.status !== 'waiting') {
    throw new HttpError(409, STATUS_WORDS[draft.status] || 'This draft is not waiting for you.');
  }
}

function noSample(draft: DraftRow): void {
  if (draft.is_sample) throw new HttpError(409, 'This is sample data. It can never be sent.');
}

function refuse(problem: DraftProblem | null): void {
  if (problem) throw new HttpError(409, problem.text);
}

function sameFingerprint(given: unknown, now: string): boolean {
  if (typeof given !== 'string' || !/^[0-9a-f]{64}$/.test(given)) return false;
  return crypto.timingSafeEqual(Buffer.from(given, 'hex'), Buffer.from(now, 'hex'));
}

// Locks the record first and the draft second. Every path that touches both uses this order.
async function lockBoth(id: number, client: PoolClient): Promise<{ draft: DraftRow; policy: DraftPolicy }> {
  const peek = await load(id, client);
  const policy = needPolicy(peek);
  await policy.lock(peek, client);
  return { draft: await load(id, client, true), policy };
}

export async function approve(rawId: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const id = parseId(rawId);
  const first = await load(id, db);
  const policy = needPolicy(first);
  noSample(first);
  mustWait(first);
  if (FORM_KINDS.has(first.kind)) {
    throw new HttpError(409, 'This belongs to an application form. Copy it, submit the form yourself, then press "I applied" on the job.');
  }
  if (first.kind !== 'email' && first.kind !== 'post') {
    throw new HttpError(409, 'This one is not an email. Copy it, send it yourself, then press "I sent it".');
  }
  const seen = await composed(first, policy, db);
  if (!takenByGateway(first, seen.account)) {
    throw new HttpError(
      409,
      first.kind === 'post'
        ? 'Your gateway does not post to this account. Copy the text, post it yourself, then press "I posted it".'
        : 'No sending gateway is connected. Copy the text, send it yourself, then press "I sent it".',
    );
  }
  if (!sameFingerprint(body.fingerprint, seen.fingerprint)) throw new HttpError(409, CHANGED_MESSAGE);
  refuse(await policy.problem(first, db));
  refuse(await policy.lookAgain(first));

  const later = first.kind === 'post' && first.planned_at !== null && new Date(first.planned_at).getTime() > Date.now();
  if (later) await claim(id, 'waiting', body.fingerprint, 'approved');
  else await deliver(id, await claim(id, 'waiting', body.fingerprint, 'sending'));
  return getForPage(rawId);
}

interface Claimed {
  draft: DraftRow;
  account: string | null;
  text: string;
}

// Everything is checked once more behind the locks, and the text that was checked is the text that leaves.
async function claim(id: number, from: 'waiting' | 'approved', fingerprint: unknown, to: 'approved' | 'sending'): Promise<Claimed> {
  return db.transaction(async (client) => {
    const { draft, policy } = await lockBoth(id, client);
    noSample(draft);
    if (draft.status !== from) throw new HttpError(409, STATUS_WORDS[draft.status] || 'This draft is not waiting for you.');
    const now = await composed(draft, policy, client);
    if (!sameFingerprint(fingerprint, now.fingerprint)) throw new HttpError(409, CHANGED_MESSAGE);
    if (!takenByGateway(draft, now.account)) throw new HttpError(409, 'Your gateway cannot send this one anymore.');
    refuse(await policy.problem(draft, client));
    if (!draft.send_key || !draft.subject || (draft.kind === 'email' && !draft.recipient)) {
      throw new HttpError(409, 'This draft has no receiver or subject, so it cannot be sent.');
    }
    const done = await client.query(
      `UPDATE employee_drafts
       SET status = $5, sending_at = CASE WHEN $5 = 'sending' THEN now() END, send_error = NULL, fingerprint = $3, sent_text = $4, updated_at = now()
       WHERE id = $1 AND version = $2 AND status = $6 AND is_sample = false`,
      [id, draft.version, now.fingerprint, now.text, to, from],
    );
    if (done.rowCount !== 1) throw new HttpError(409, CHANGED_MESSAGE);
    return { draft, account: now.account, text: now.text };
  });
}

// The one place where something leaves. Only a draft that claim() moved to "sending" gets here.
async function deliver(id: number, { draft, account, text }: Claimed): Promise<void> {
  const key = String(draft.send_key);
  const subject = String(draft.subject);
  const result =
    draft.kind === 'post'
      ? await gateway.publishPost({ platform: String(account), title: subject, text }, key)
      : await gateway.sendEmail(
          { account, to: String(draft.recipient), subject, text, thread_id: draft.thread_ref, reply_to_message_id: draft.reply_to_ref },
          key,
        );
  if (result.outcome === 'ok') {
    await recordSent(id, ['sending', 'unsure'], { threadId: null, ...result });
  } else if (result.outcome === 'refused') {
    await giveBack(id, 'sending', `Not sent. ${result.reason}`);
  } else {
    await db.query(
      `UPDATE employee_drafts SET status = 'unsure', send_error = $2, updated_at = now()
       WHERE id = $1 AND status = 'sending'`,
      [id, result.reason],
    );
  }
}

async function giveBack(id: number, from: 'approved' | 'sending', why: string | null): Promise<boolean> {
  const { rowCount } = await db.query(
    `UPDATE employee_drafts SET status = 'waiting', send_error = $3, sending_at = NULL, sent_text = NULL, fingerprint = NULL, updated_at = now()
     WHERE id = $1 AND status = $2`,
    [id, from, why],
  );
  return Boolean(rowCount);
}

// Sends the approved posts whose time has come. Each one is claimed first, so two ticks cannot send it twice.
export async function sendDue(now: Date = new Date()): Promise<number> {
  const { rows } = await db.query<{ id: number; fingerprint: string | null }>(
    `SELECT id, fingerprint FROM employee_drafts
     WHERE status = 'approved' AND is_sample = false AND planned_at <= $1 ORDER BY planned_at, id LIMIT 20`,
    [now.toISOString()],
  );
  let tried = 0;
  for (const row of rows) {
    const id = Number(row.id);
    try {
      const ready = await claim(id, 'approved', row.fingerprint, 'sending');
      tried++;
      await deliver(id, ready);
    } catch (err) {
      if (err instanceof HttpError) await giveBack(id, 'approved', `Not posted. ${err.message}`);
      else console.error('approved post failed:', id, redactSecrets(errorMessage(err)));
    }
  }
  return tried;
}

export async function takeBack(rawId: string): Promise<Record<string, unknown>> {
  const id = parseId(rawId);
  if (!(await giveBack(id, 'approved', null))) {
    const { status } = await load(id, db);
    throw new HttpError(409, status === 'waiting' ? 'This draft waits for you already.' : STATUS_WORDS[status] || 'This draft cannot be taken back.');
  }
  return getForPage(rawId);
}

async function recordSent(
  id: number,
  from: string[],
  ids: SentIds,
  byHand = false,
): Promise<void> {
  await db.transaction(async (client) => {
    const { draft, policy } = await lockBoth(id, client);
    if (!from.includes(draft.status)) mustWait(draft);
    noSample(draft);
    const text = draft.sent_text || (await composed(draft, policy, client)).text;
    await client.query(
      `UPDATE employee_drafts
       SET status = $2, sent_at = COALESCE(sending_at, now()), send_error = NULL, sent_text = $3,
           message_ref = $4, thread_ref = COALESCE($5, thread_ref), updated_at = now()
       WHERE id = $1`,
      [id, byHand ? 'sent_by_hand' : 'sent', text, ids.messageId, ids.threadId],
    );
    await policy.onSent(draft, client, ids);
  });
}

// The owner looked in their own mailbox and tells us what happened.
export async function settleUnsure(rawId: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const id = parseId(rawId);
  if (typeof body.arrived !== 'boolean') throw new HttpError(400, 'arrived must be true or false.');
  if (body.arrived) {
    const draft = await load(id, db);
    if (draft.status !== 'unsure') throw new HttpError(409, 'This draft is not waiting for that answer.');
    await recordSent(id, ['unsure'], { messageId: null, threadId: null });
  } else {
    const done = await db.query(
      `UPDATE employee_drafts
       SET status = 'waiting', sending_at = NULL, sent_text = NULL, updated_at = now(),
           send_error = 'You said it did not arrive. Approve uses the same key as before, so your gateway can refuse a second copy.'
       WHERE id = $1 AND status = 'unsure' AND is_sample = false`,
      [id],
    );
    if (!done.rowCount) throw new HttpError(409, 'This draft is not waiting for that answer.');
  }
  return getForPage(rawId);
}

export async function sentByHand(rawId: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const id = parseId(rawId);
  const draft = await load(id, db);
  noSample(draft);
  mustWait(draft);
  if (FORM_KINDS.has(draft.kind)) throw new HttpError(409, 'Press "I applied" on the job when the form is out.');
  if (!sameFingerprint(body.fingerprint, (await composed(draft, needPolicy(draft), db)).fingerprint)) {
    throw new HttpError(409, CHANGED_MESSAGE);
  }
  await recordSent(id, ['waiting'], { messageId: null, threadId: null }, true);
  return getForPage(rawId);
}

export async function drop(rawId: string): Promise<Record<string, unknown>> {
  const id = parseId(rawId);
  await db.transaction(async (client) => {
    const { draft, policy } = await lockBoth(id, client);
    mustWait(draft);
    await client.query("UPDATE employee_drafts SET status = 'dropped', updated_at = now() WHERE id = $1", [id]);
    if (!draft.is_sample) await policy.onDropped(draft, client);
  });
  return getForPage(rawId);
}

function editedText(value: unknown, field: string, max: number, oneLine: boolean): string {
  if (typeof value !== 'string' || !value.trim()) throw new HttpError(400, `${field} cannot be empty.`);
  const text = value.replace(/\r\n?/g, '\n').trim();
  if (text.length > max) throw new HttpError(400, `${field} must be ${max} characters or fewer.`);
  if (oneLine && /[\u0000-\u001f\u007f]/.test(text)) throw new HttpError(400, `${field} must be one line.`);
  return text;
}

export async function edit(rawId: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const id = parseId(rawId);
  for (const key of Object.keys(body)) {
    if (!['fingerprint', 'subject', 'body', 'recipient', 'planned_local'].includes(key)) throw new HttpError(400, `"${key}" cannot be changed here.`);
  }
  await db.transaction(async (client) => {
    const { draft, policy } = await lockBoth(id, client);
    noSample(draft);
    mustWait(draft);
    if (!sameFingerprint(body.fingerprint, (await composed(draft, policy, client)).fingerprint)) {
      throw new HttpError(409, CHANGED_MESSAGE);
    }
    const next: DraftRow = { ...draft };
    if (body.body !== undefined) next.body = editedText(body.body, 'The text', 20_000, false);
    if (body.subject !== undefined && (draft.kind === 'email' || draft.kind === 'post')) next.subject = editedText(body.subject, 'The subject', 200, true);
    if (body.recipient !== undefined) next.recipient = editedText(body.recipient, 'The receiver', 320, true);
    if (body.planned_local !== undefined && draft.kind === 'post') next.planned_at = await plannedTime(body.planned_local, draft.employee, client);
    await policy.onEdited(next, client);
    next.flags = await policy.flags(next, client);
    await client.query(
      `UPDATE employee_drafts
       SET subject = $2, body = $3, recipient = $4, flags = $5::jsonb, planned_at = $6, previous = NULL, send_error = NULL,
           version = version + 1, updated_at = now()
       WHERE id = $1`,
      [id, next.subject, next.body, next.recipient, JSON.stringify(next.flags), next.planned_at],
    );
  });
  return getForPage(rawId);
}

// The time on the owner's clock. Empty means: as soon as it is approved.
async function plannedTime(value: unknown, employee: string, client: Queryable): Promise<Date | null> {
  if (value === null || value === '') return null;
  const at = typeof value === 'string' ? parseLocal(value, (await loadOwner(client, employee)).timezone) : null;
  if (!at) throw new HttpError(400, 'The planned time must be a day and a time.');
  return at;
}

type Enqueue = (employeeId: string, job: { draftId: number; prompt: string; threadTitle: string }) => Promise<unknown>;

export async function sendBack(rawId: string, body: Record<string, unknown>, enqueue: Enqueue): Promise<Record<string, unknown>> {
  const id = parseId(rawId);
  const note = editedText(body.note, 'Your note', 2000, false);
  const draft = await db.transaction(async (client) => {
    const locked = await lockBoth(id, client);
    noSample(locked.draft);
    mustWait(locked.draft);
    const problem = await locked.policy.problem(locked.draft, client);
    if (problem?.closed) refuse(problem);
    await client.query(
      "UPDATE employee_drafts SET status = 'returned', return_note = $2, send_error = NULL, updated_at = now() WHERE id = $1",
      [id, note],
    );
    return locked.draft;
  });
  try {
    await enqueue(draft.employee, {
      draftId: id,
      prompt: needPolicy(draft).revisePrompt(draft, note),
      threadTitle: `Rewrite: ${draft.subject || draft.recipient || `draft ${id}`}`.slice(0, 120),
    });
  } catch (err) {
    await rewriteEnded(id, 'The rewrite could not start. This is still the old version.');
    throw err;
  }
  return getForPage(rawId);
}

// Called when a rewrite run ends in any way. A draft that was not saved again goes back to the owner.
export async function rewriteEnded(id: number, message: string): Promise<void> {
  await db.query(
    "UPDATE employee_drafts SET status = 'waiting', send_error = $2, updated_at = now() WHERE id = $1 AND status = 'returned'",
    [id, message],
  );
}

// "Try again" on a failed rewrite only makes sense while the old version still waits.
export async function reopenRewrite(id: number, client: Queryable): Promise<void> {
  const done = await client.query(
    `UPDATE employee_drafts SET status = 'returned', send_error = NULL, updated_at = now()
     WHERE id = $1 AND status = 'waiting' AND return_note IS NOT NULL AND is_sample = false`,
    [id],
  );
  if (!done.rowCount) throw new HttpError(409, 'This draft changed or was closed since that run. Send it back again instead.');
}

export async function saveRewrite(
  id: number,
  next: { subject: string | null; body: string; notes: string | null; sources: unknown[]; flags: string[]; planned_at?: Date | string | null },
  client: Queryable,
): Promise<void> {
  const done = await client.query(
    `UPDATE employee_drafts
     SET previous = jsonb_build_object('subject', subject, 'body', body, 'recipient', recipient, 'note', return_note),
         subject = $2, body = $3, notes = $4, sources = $5::jsonb, flags = $6::jsonb, planned_at = COALESCE($7, planned_at),
         status = 'waiting', return_note = NULL, send_error = NULL, version = version + 1, updated_at = now()
     WHERE id = $1 AND status = 'returned' AND is_sample = false`,
    [id, next.subject, next.body, next.notes, JSON.stringify(next.sources), JSON.stringify(next.flags), next.planned_at ?? null],
  );
  if (!done.rowCount) throw new HttpError(409, 'This draft was closed in the meantime. Stop here.');
}

export async function saveNew(
  draft: Pick<DraftRow, 'employee' | 'kind' | 'step' | 'target_table' | 'target_id' | 'recipient' | 'subject' | 'body' | 'notes' | 'sources' | 'flags' | 'thread_ref' | 'reply_to_ref'> &
    Partial<Pick<DraftRow, 'account' | 'planned_at'>>,
  client: Queryable,
): Promise<number> {
  try {
    // The key is stored with the draft, so every try of this draft uses the same one.
    const { rows } = await client.query(
      `INSERT INTO employee_drafts
         (employee, kind, step, target_table, target_id, recipient, subject, body, notes, sources, flags, thread_ref, reply_to_ref, send_key, account, planned_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12, $13, $14, $15, $16)
       RETURNING id`,
      [
        draft.employee, draft.kind, draft.step, draft.target_table, draft.target_id, draft.recipient, draft.subject, draft.body,
        draft.notes, JSON.stringify(draft.sources), JSON.stringify(draft.flags), draft.thread_ref, draft.reply_to_ref, crypto.randomUUID(),
        draft.account ?? null, draft.planned_at ?? null,
      ],
    );
    return rows[0].id as number;
  } catch (err) {
    if (err && typeof err === 'object' && (err as { code?: string }).code === '23505') {
      throw new HttpError(409, 'There is already an open draft like this one.');
    }
    throw err;
  }
}

// A draft still "sending" after a restart, or long after the time limit, may have left. The owner checks.
export async function settleStuck(all: boolean): Promise<number> {
  const { rowCount } = await db.query(
    `UPDATE employee_drafts
     SET status = 'unsure', send_error = 'The server stopped while this was being sent.', updated_at = now()
     WHERE status = 'sending' AND ($1 OR sending_at IS NULL OR sending_at < now() - ($2 || ' milliseconds')::interval)`,
    [all, String(STUCK_SENDING_MS)],
  );
  return rowCount || 0;
}
