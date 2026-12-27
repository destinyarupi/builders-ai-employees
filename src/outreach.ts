// Client Outreach: who may be written to, why, and what happens with the answers.
// Every rule here is checked by the server. The prompt only explains them.
import crypto from 'crypto';
import * as db from './db';
import * as drafts from './drafts';
import type { DraftPolicy, DraftProblem, DraftRow, DraftStep, Queryable } from './drafts';
import { listEmployees } from './employees';
import * as gateway from './gateway';
import type { IncomingEmail } from './gateway';
import { HttpError } from './http';
import { STOP_LINE, newWords, returnDate, sortMail } from './mailsort';
import type { MailKind } from './mailsort';
import { normalizeQuoteText } from './proof';
import * as settings from './settings';
import * as checks from './textchecks';
import type { RoleToolContext, RoleToolHandler } from './tools';

export const MAX_WAITING_COMPANIES = 5;
export const MAX_COMPANIES_PER_RUN = 5;
export const DEFAULT_WEEKLY_COMPANIES = 10;
export const MAX_FOLLOW_UPS = 3;
export const FOLLOW_UP_DAYS = 5;
export const FIRST_EMAIL_WORDS = 100;
export const REPLY_WORDS = 200;
export const MIN_SENT_FOR_PERCENT = 20;
export const FRESH_DAYS: Record<string, number> = { complaint: 14, broken: 30, funding: 45, change: 45 };
const MAIL_CHECK_EVERY_MS = 60 * 60 * 1000;
const COMPANIES_PER_SEARCH = 25;
const DAY = 86_400_000;

export interface CompanyRow {
  id: number;
  company: string;
  title: string | null;
  contact: string | null;
  contact_role: string | null;
  email: string | null;
  email_source: string | null;
  url: string | null;
  domain: string | null;
  status: string;
  reason: string | null;
  reason_kind: string | null;
  reason_on: string | null;
  reason_url: string | null;
  reason_quote: string | null;
  country: string | null;
  timezone: string | null;
  register_url: string | null;
  stopped: boolean;
  bounced: boolean;
  sent_on: string | null;
  follow_up_count: number;
  next_step: string | null;
  due_at: Date | null;
  notes: string | null;
  added_by_owner: boolean;
  thread_ref: string | null;
  last_message_ref: string | null;
  last_sent_at: Date | null;
  mail_checked_at: Date | null;
  hold: string | null;
  is_sample: boolean;
}

interface MailRow {
  id: number;
  outreach_id: number;
  mail_ref: string;
  thread_ref: string | null;
  sender: string;
  subject: string | null;
  body: string;
  kind: MailKind;
  answered: boolean;
  received_at: Date;
}

// --- The owner's answers, read through the same connection as the change they guard ---

interface Owner {
  employeeId: string;
  name: string;
  profile: string;
  neverWrite: string;
  timezone: string;
  answers: Record<string, string>;
}

export function outreachEmployeeId(): string {
  return listEmployees().find((e) => e.workTable === 'outreach')?.id || 'outreach';
}

async function loadOwner(client: Queryable, employeeId = outreachEmployeeId()): Promise<Owner> {
  const { rows } = await client.query("SELECT key, value FROM settings WHERE key LIKE 'general.%' OR key LIKE 'emp.%.q.%'");
  const map = new Map((rows as Array<{ key: string; value: string }>).map((r) => [r.key, r.value]));
  const prefix = `emp.${employeeId}.q.`;
  const answers: Record<string, string> = {};
  for (const [k, v] of map) if (k.startsWith(prefix)) answers[k.slice(prefix.length)] = v.trim();
  return {
    employeeId,
    name: (map.get('general.owner_name') || '').trim(),
    profile: map.get('general.owner_profile') || '',
    neverWrite: map.get('general.never_write') || '',
    timezone: map.get('general.timezone') || 'UTC',
    answers,
  };
}

function today(timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

async function getCompany(id: number, client: Queryable, lock = false): Promise<CompanyRow> {
  const { rows } = await client.query(`SELECT * FROM outreach WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!rows[0]) throw new HttpError(404, 'That company is not on the list.');
  return rows[0] as CompanyRow;
}

async function log(client: Queryable, body: string): Promise<void> {
  await client.query("INSERT INTO employee_log (employee, kind, body, is_sample) VALUES ($1, 'did', $2, false)", [
    outreachEmployeeId(),
    body.slice(0, 1000),
  ]);
}

// --- Who must be left alone ---

const squeezed = (name: string): string => checks.nameKey(name).replace(/ /g, '');

async function closedReason(
  who: { company: string; domain: string | null; email: string | null },
  client: Queryable,
): Promise<string | null> {
  const mailDomain = who.email ? checks.companyDomain(who.email) : null;
  const { rows } = await client.query(
    `SELECT kind, why FROM do_not_contact
     WHERE (kind = 'domain' AND value = ANY($1)) OR (kind = 'name' AND value = $2) OR (kind = 'email' AND value = $3)`,
    [[who.domain, mailDomain].filter(Boolean), squeezed(who.company), (who.email || '').toLowerCase()],
  );
  const hits = rows as Array<{ kind: string; why: string }>;
  if (hits.some((r) => r.why === 'stop')) return `${who.company} asked to stop. It is closed for good.`;
  if (hits.some((r) => r.why === 'bounce')) return `Emails to ${who.email} bounce. That address gets no more emails.`;
  return null;
}

function neverReason(who: { company: string; domain: string | null; email: string | null }, owner: Owner): string | null {
  const mailDomain = who.email ? checks.companyDomain(who.email) : null;
  const list = owner.answers.never_contact || '';
  const hit =
    checks.neverContactHit(list, who.company, who.domain, who.email) ||
    (mailDomain && mailDomain !== who.domain ? checks.neverContactHit(list, who.company, mailDomain, who.email) : null);
  return hit ? `${who.company} matches "${hit.slice(0, 80)}" on your never contact list.` : null;
}

async function closeOpenDrafts(companyId: number, client: Queryable, why: string, steps: DraftStep[] | null): Promise<void> {
  await client.query(
    `UPDATE employee_drafts SET status = 'dropped', send_error = $2, updated_at = now()
     WHERE target_table = 'outreach' AND target_id = $1 AND status IN ('waiting', 'returned')
       AND ($3::text[] IS NULL OR step = ANY($3))`,
    [companyId, why, steps],
  );
}

async function closeForGood(company: CompanyRow, client: Queryable, alsoAddress: string | null = null): Promise<void> {
  const why = 'They asked to stop. Closed for good.';
  await client.query(
    `UPDATE outreach SET stopped = true, stopped_at = COALESCE(stopped_at, now()), status = 'closed', hold = NULL,
       due_at = NULL, next_step = $2, updated_at = now() WHERE id = $1`,
    [company.id, why],
  );
  if (company.is_sample) return;
  const items: Array<[string, string | null]> = [
    ['domain', company.domain],
    ['domain', company.email ? checks.companyDomain(company.email) : null],
    ['name', squeezed(company.company)],
    ['email', company.email ? company.email.toLowerCase() : null],
    ['email', alsoAddress],
  ];
  for (const [kind, value] of items) {
    if (!value) continue;
    await client.query(
      `INSERT INTO do_not_contact (kind, value, why, company) VALUES ($1, $2, 'stop', $3)
       ON CONFLICT (kind, value) DO UPDATE SET why = 'stop'`,
      [kind, value, company.company],
    );
  }
  await closeOpenDrafts(company.id, client, why, null);
  await client.query('UPDATE outreach_mail SET answered = true WHERE outreach_id = $1', [company.id]);
  await log(client, `${company.company} asked to stop. Closed for good, nothing more goes out to them.`);
}

// --- Mail ---

async function applyMail(companyId: number, mail: IncomingEmail, client: Queryable): Promise<MailKind | null> {
  const company = await getCompany(companyId, client, true);
  const kind = sortMail(mail);
  const added = await client.query(
    `INSERT INTO outreach_mail (outreach_id, mail_ref, thread_ref, sender, subject, body, kind, answered, received_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (outreach_id, mail_ref) DO NOTHING RETURNING id`,
    [
      company.id, mail.id, mail.thread_id, mail.from, mail.subject.slice(0, 300),
      (newWords(mail.text) || mail.text.trim()).slice(0, 8000) || '(empty)', kind, kind !== 'reply' && kind !== 'unclear', mail.received_at,
    ],
  );
  if (!added.rowCount || company.stopped) return null;

  if (kind === 'stop') {
    await closeForGood(company, client, mail.from);
  } else if (kind === 'bounce') {
    if (company.email) {
      await client.query(
        "INSERT INTO do_not_contact (kind, value, why, company) VALUES ('email', $1, 'bounce', $2) ON CONFLICT (kind, value) DO NOTHING",
        [company.email.toLowerCase(), company.company],
      );
    }
    await client.query(
      `UPDATE outreach SET bounced = true, due_at = NULL, updated_at = now(),
         next_step = 'The address bounced. Use another published address or LinkedIn.' WHERE id = $1`,
      [company.id],
    );
    await closeOpenDrafts(company.id, client, 'The address bounced.', null);
    await log(client, `The email to ${company.company} bounced. That address gets no more emails.`);
  } else if (kind === 'out_of_office') {
    const back = returnDate(mail.text, new Date(mail.received_at));
    const next = back ? new Date(back.getTime() + DAY) : new Date(Date.parse(mail.received_at) + FOLLOW_UP_DAYS * DAY);
    await client.query(
      'UPDATE outreach SET due_at = GREATEST(due_at, $2::timestamptz), updated_at = now() WHERE id = $1 AND due_at IS NOT NULL',
      [company.id, next.toISOString()],
    );
  } else if (kind === 'unclear') {
    await client.query(
      `UPDATE outreach SET hold = 'This answer could be a request to stop. Read it and decide. Nothing goes out to them until then.',
         updated_at = now() WHERE id = $1`,
      [company.id],
    );
  } else if (kind === 'reply') {
    await markReplied(company, client, new Date(mail.received_at));
  }
  return kind;
}

async function markReplied(company: CompanyRow, client: Queryable, at: Date): Promise<void> {
  await client.query(
    `UPDATE outreach SET status = CASE WHEN status IN ('to_contact', 'sent', 'closed') THEN 'replied' ELSE status END,
       replied_at = COALESCE(replied_at, $2), due_at = NULL, next_step = 'They answered. Answer them first.', updated_at = now()
     WHERE id = $1`,
    [company.id, at.toISOString()],
  );
  await closeOpenDrafts(company.id, client, 'They answered, so this one is not needed anymore.', ['first', 'followup']);
}

function belongsTo(mail: IncomingEmail, company: CompanyRow): boolean {
  if (mail.thread_id && mail.thread_id === company.thread_ref) return true;
  if (company.email && mail.from === company.email.toLowerCase()) return true;
  const domain = checks.companyDomain(mail.from);
  if (domain && (domain === company.domain || (company.email && domain === checks.companyDomain(company.email)))) return true;
  // A bounce comes from a mail server and names the address inside.
  return Boolean(company.email && sortMail(mail) === 'bounce' && checks.holdsEmail(mail.text, company.email));
}

export type MailboxState = { ok: true; found: number } | { ok: false; connected: boolean; reason: string };

// Reads new mail for one company or all of them. The question to the gateway is built here from our
// own list, so nothing an employee or an email says can make it look anywhere else.
export async function syncMailbox(companyId?: number): Promise<MailboxState> {
  if (!gateway.isConfigured()) {
    return { ok: false, connected: false, reason: 'No mailbox is connected.' };
  }
  const { rows } = await db.query<CompanyRow>(
    `SELECT * FROM outreach
     WHERE is_sample = false AND stopped = false AND last_sent_at IS NOT NULL AND ($1::bigint IS NULL OR id = $1)
     ORDER BY id`,
    [companyId ?? null],
  );
  const owner = await loadOwner(db);
  const own = (owner.answers.from_account || '').toLowerCase();
  let found = 0;
  for (let i = 0; i < rows.length; i += COMPANIES_PER_SEARCH) {
    const group = rows.slice(i, i + COMPANIES_PER_SEARCH);
    const started = new Date();
    const since = Math.min(...group.map((c) => (c.mail_checked_at || c.last_sent_at || started).getTime())) - 2 * DAY;
    const answer = await gateway.searchEmail({
      account: owner.answers.from_account || null,
      thread_ids: group.map((c) => c.thread_ref).filter((t): t is string => Boolean(t)),
      addresses: group.map((c) => c.email).filter((e): e is string => Boolean(e)),
      domains: Array.from(new Set(group.map((c) => c.domain).filter((d): d is string => Boolean(d)))),
      since: new Date(since).toISOString(),
    });
    if (!answer.ok) {
      await settings.put('outreach.mail_error', answer.reason);
      return { ok: false, connected: true, reason: answer.reason };
    }
    const mails = answer.messages.sort((a, b) => a.received_at.localeCompare(b.received_at));
    for (const mail of mails) {
      if (own && mail.from === own) continue;
      const company = group.find((c) => mail.thread_id && mail.thread_id === c.thread_ref) || group.find((c) => belongsTo(mail, c));
      if (!company) continue;
      // Mail from before we ever wrote to them is not an answer to us.
      if (company.sent_on && mail.received_at.slice(0, 10) < new Date(Date.parse(company.sent_on) - DAY).toISOString().slice(0, 10)) continue;
      const kind = await db.transaction((client) => applyMail(company.id, mail, client));
      if (kind) found += 1;
    }
    await db.query('UPDATE outreach SET mail_checked_at = $2 WHERE id = ANY($1)', [group.map((c) => c.id), started.toISOString()]);
  }
  if (companyId === undefined) {
    await settings.put('outreach.mail_checked_at', new Date().toISOString());
    await settings.del('outreach.mail_error');
  }
  return { ok: true, found };
}

// Called by the clock every minute. Reads the mailbox once an hour, so a "stop" counts the same day.
// Costs nothing: no call to Claude.
export async function hourlyMailCheck(now: Date = new Date()): Promise<void> {
  if (!gateway.isConfigured()) return;
  const last = Date.parse((await settings.get('outreach.mail_tried_at')) || '');
  if (Number.isFinite(last) && now.getTime() - last < MAIL_CHECK_EVERY_MS) return;
  await settings.put('outreach.mail_tried_at', now.toISOString());
  await syncMailbox();
}

// --- Approval rules for outreach drafts ---

async function companyOf(draft: DraftRow, client: Queryable): Promise<CompanyRow | null> {
  if (!draft.target_id) return null;
  const { rows } = await client.query('SELECT * FROM outreach WHERE id = $1', [draft.target_id]);
  return (rows[0] as CompanyRow) || null;
}

async function newestAnswer(companyId: number, client: Queryable): Promise<MailRow | null> {
  const { rows } = await client.query(
    "SELECT * FROM outreach_mail WHERE outreach_id = $1 AND kind = 'reply' AND answered = false ORDER BY received_at DESC, id DESC LIMIT 1",
    [companyId],
  );
  return (rows[0] as MailRow) || null;
}

function signatureOf(owner: Owner): string {
  return owner.answers.signature || owner.name;
}

const EMAIL_ADDRESS = /^[a-z0-9._%+'-]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;

function reasonTooOld(company: CompanyRow, owner: Owner): string | null {
  if (!company.reason_kind || !company.reason_on) return 'This company has no dated reason to write.';
  const limit = FRESH_DAYS[company.reason_kind];
  const age = checks.daysBetween(company.reason_on, today(owner.timezone));
  return age > limit ? `The reason to write is ${age} days old. After ${limit} days it does not count anymore.` : null;
}

export const outreachPolicy: DraftPolicy = {
  async compose(draft, client) {
    const owner = await loadOwner(client, draft.employee);
    if (draft.kind === 'message') return { text: draft.body, account: null };
    const footer = [STOP_LINE, owner.answers.postal_address || ''].filter(Boolean).join('\n');
    const text = [draft.body, signatureOf(owner), footer].filter(Boolean).join('\n\n');
    return { text, account: owner.answers.from_account || null };
  },

  async lock(draft, client) {
    if (draft.target_id) await client.query('SELECT id FROM outreach WHERE id = $1 FOR UPDATE', [draft.target_id]);
  },

  async problem(draft, client): Promise<DraftProblem | null> {
    const company = await companyOf(draft, client);
    if (!company) return { text: 'The company behind this draft is gone.', closed: true };
    const owner = await loadOwner(client, draft.employee);
    const who = { company: company.company, domain: company.domain, email: draft.recipient?.includes('@') ? draft.recipient : company.email };
    if (company.stopped) return { text: `${company.company} asked to stop. It is closed for good.`, closed: true };
    const closed = (await closedReason(who, client)) || neverReason(who, owner);
    if (closed) return { text: closed, closed: true };
    if (company.status === 'closed') return { text: `${company.company} is closed.`, closed: true };
    if (company.hold) return { text: `First decide about the unclear answer from ${company.company}.` };

    if (draft.step === 'first') {
      if (company.last_sent_at) return { text: `You already wrote to ${company.company}. Nobody gets a first email twice.`, closed: true };
      const old = reasonTooOld(company, owner);
      if (old) return { text: `${old} Send it back for a newer one, or drop it.` };
    } else if (draft.step === 'followup') {
      if (company.status !== 'sent') return { text: `${company.company} answered or moved on. No follow-up is needed.`, closed: true };
      if (company.follow_up_count >= MAX_FOLLOW_UPS) return { text: `${MAX_FOLLOW_UPS} follow-ups were sent already. That is the limit.`, closed: true };
      const early = tooEarly(company);
      if (early) return { text: early };
    } else if (draft.step === 'reply') {
      const newest = await newestAnswer(company.id, client);
      if (!newest) return { text: 'There is no open answer from them anymore.', closed: true };
      if (newest.mail_ref !== draft.reply_to_ref) return { text: 'They wrote again after this draft. Send it back so it reads the new message.' };
    } else {
      return { text: 'This draft does not say which step it is, so it cannot be sent.', closed: true };
    }

    if (draft.kind === 'message') return null;
    if (!draft.recipient || !EMAIL_ADDRESS.test(draft.recipient)) return { text: 'This draft has no valid email address.' };
    if (!signatureOf(owner)) {
      return { text: 'Add your name or a signature first. An email must say who it is from.', setup_field: 'signature' };
    }
    if (!owner.answers.postal_address) {
      return { text: 'Add your postal address first. Outreach emails cannot be approved without it.', setup_field: 'postal_address' };
    }
    return null;
  },

  // A follow-up or an answer never leaves on old news.
  async lookAgain(draft): Promise<DraftProblem | null> {
    if (draft.step === 'first' || !draft.target_id) return null;
    const box = await syncMailbox(draft.target_id);
    if (!box.ok) return { text: `The mailbox could not be read, so nothing was sent. ${box.reason}` };
    const { rows } = await db.query<{ status: string; send_error: string | null }>(
      'SELECT status, send_error FROM employee_drafts WHERE id = $1',
      [draft.id],
    );
    if (rows[0]?.status === 'dropped') return { text: `Not sent. ${rows[0].send_error || 'This draft was closed.'}`, closed: true };
    return this.problem(draft, db);
  },

  async flags(draft, client) {
    const company = await companyOf(draft, client);
    const owner = await loadOwner(client, draft.employee);
    return company ? draftFlags(draft, company, owner, client) : [];
  },

  async onSent(draft, client, ids) {
    const company = await getCompany(Number(draft.target_id), client);
    const followUps = company.follow_up_count + (draft.step === 'followup' ? 1 : 0);
    const more = draft.step !== 'reply' && followUps < MAX_FOLLOW_UPS;
    const next =
      draft.step === 'reply'
        ? 'You answered. Wait for them.'
        : more
          ? `Follow-up ${followUps + 1} of ${MAX_FOLLOW_UPS} in ${FOLLOW_UP_DAYS} days, unless they answer.`
          : 'The last follow-up is out. Leave them alone now.';
    // A stop that came in while this was on its way stays a stop.
    await client.query(
      `UPDATE outreach
       SET status = CASE WHEN status = 'to_contact' THEN 'sent' ELSE status END,
           sent_on = COALESCE(sent_on, now()::date), last_sent_at = now(), follow_up_count = $2,
           due_at = CASE WHEN $3 AND status IN ('to_contact', 'sent') THEN now() + make_interval(days => $4) ELSE NULL END,
           next_step = CASE WHEN stopped THEN next_step ELSE $5 END,
           thread_ref = COALESCE($6, thread_ref), last_message_ref = COALESCE($7, last_message_ref), updated_at = now()
       WHERE id = $1`,
      [company.id, followUps, more, FOLLOW_UP_DAYS, next, ids.threadId, ids.messageId],
    );
    if (draft.step === 'reply' && draft.reply_to_ref) {
      await client.query(
        `UPDATE outreach_mail SET answered = true WHERE outreach_id = $1
           AND received_at <= (SELECT received_at FROM outreach_mail WHERE outreach_id = $1 AND mail_ref = $2)`,
        [company.id, draft.reply_to_ref],
      );
    }
  },

  async onDropped(draft, client) {
    if (draft.step === 'reply') {
      await client.query("UPDATE outreach_mail SET answered = true WHERE outreach_id = $1 AND kind = 'reply'", [draft.target_id]);
      return;
    }
    await client.query(
      `UPDATE outreach SET due_at = NULL, updated_at = now(), next_step = 'You dropped the draft.',
         status = CASE WHEN $2 = 'first' AND status = 'to_contact' THEN 'closed' ELSE status END WHERE id = $1`,
      [draft.target_id, draft.step],
    );
  },

  async onEdited(draft, client) {
    if (draft.kind === 'message') return;
    const company = await getCompany(Number(draft.target_id), client);
    const to = (draft.recipient || '').toLowerCase();
    if (!EMAIL_ADDRESS.test(to)) throw new HttpError(400, 'The receiver must be one email address.');
    draft.recipient = to;
    if (to === (company.email || '').toLowerCase()) return;
    const owner = await loadOwner(client, draft.employee);
    const who = { company: company.company, domain: company.domain, email: to };
    const closed = (await closedReason(who, client)) || neverReason(who, owner);
    if (closed) throw new HttpError(409, closed);
    await client.query("UPDATE outreach SET email = $2, email_source = 'You typed it', bounced = false, updated_at = now() WHERE id = $1", [company.id, to]);
  },

  revisePrompt(draft, note) {
    return [
      `Rewrite draft ${draft.id}. The owner sent it back with this note:`,
      '',
      note,
      '',
      `Company id: ${draft.target_id}. Step: ${draft.step}. ${draft.subject ? `Subject: ${draft.subject}` : ''}`,
      'The old text:',
      '',
      draft.body,
      '',
      'Load the first-email skill, use deep_work, change what the note asks for, and call save_draft once for the same company and step.',
      'If the note says the reason is wrong or too old, find a newer one first and save it with save_company.',
    ].join('\n');
  },
};

drafts.registerPolicy('outreach', outreachPolicy);

function tooEarly(company: CompanyRow): string | null {
  if (!company.last_sent_at) return `${company.company} never got a first message.`;
  const earliest = Math.max(company.last_sent_at.getTime() + FOLLOW_UP_DAYS * DAY, company.due_at ? company.due_at.getTime() : 0);
  if (Date.now() >= earliest) return null;
  return `Too early for a follow-up. The next one can go out on ${new Date(earliest).toISOString().slice(0, 10)}.`;
}

async function draftFlags(
  draft: Pick<DraftRow, 'kind' | 'step' | 'subject' | 'body'>,
  company: CompanyRow,
  owner: Owner,
  client: Queryable,
): Promise<string[]> {
  const mail = await client.query('SELECT body FROM outreach_mail WHERE outreach_id = $1', [company.id]);
  const facts = [
    owner.profile, ...Object.values(owner.answers), company.company, company.reason, company.reason_quote, company.reason_on,
    company.title, ...(mail.rows as Array<{ body: string }>).map((m) => m.body),
  ].join('\n');
  const text = `${draft.subject || ''}\n${draft.body}`;
  const flags = checks.softFlags(text, facts);
  const blanks = checks.findBlanks(text);
  if (blanks.length) flags.push(`Blank to fill in: ${blanks.join(', ')}`);
  const never = checks.neverWriteHits(text, owner.neverWrite);
  if (never.length) flags.push(`On your never write list: ${never.join(', ')}`);
  const max = draft.step === 'reply' ? REPLY_WORDS : FIRST_EMAIL_WORDS;
  const words = checks.countWords(draft.body);
  if (words >= max) flags.push(`${words} words. It should stay under ${max}`);
  if (draft.step !== 'reply' && checks.findLinks(text).length) flags.push('Holds a link, which a first email should not have');
  if (company.country === 'GB' && !company.register_url) {
    flags.push('United Kingdom, and no company register page was found. Sole traders must agree first, so check that this is a limited company');
  }
  if (!owner.answers.countries) flags.push('You did not say which countries are allowed. Check the email rules there first');
  if (draft.step !== 'first' && draft.kind !== 'message' && !gateway.isConfigured()) {
    flags.push('No mailbox is connected. Check yourself that they did not answer since');
  }
  return flags;
}

// --- Tools ---

function text(value: unknown, field: string, max: number, min = 1): string {
  if (typeof value !== 'string' || value.trim().length < min) {
    throw new HttpError(400, `${field} is required${min > 1 ? ` (at least ${min} characters)` : ''}.`);
  }
  const out = value.replace(/\r\n?/g, '\n').trim();
  if (out.length > max) throw new HttpError(400, `${field} must be ${max} characters or fewer.`);
  return out;
}

function optional(value: unknown, field: string, max: number): string | null {
  if (value === undefined || value === null || value === '') return null;
  return text(value, field, max);
}

const COUNTRY_WORDS: Record<string, string[]> = {
  GB: ['uk', 'u.k.', 'united kingdom', 'great britain', 'britain', 'england', 'scotland', 'wales', 'northern ireland'],
  US: ['usa', 'us', 'u.s.', 'u.s.a.', 'united states', 'america', 'the states'],
  NL: ['holland', 'netherlands'],
  AE: ['uae', 'united arab emirates', 'dubai'],
};

export function countryAllowed(code: string, answer: string): boolean {
  const said = ` ${answer.toLowerCase().replace(/[^\p{L}\p{N}.]+/gu, ' ')} `;
  if (/\b(?:any|all|every|worldwide|anywhere|everywhere)\b/.test(said)) return true;
  const names = [...(COUNTRY_WORDS[code] || [])];
  const official = new Intl.DisplayNames(['en'], { type: 'region' }).of(code);
  if (official) names.push(official.toLowerCase().replace(/[^\p{L}\p{N}.]+/gu, ' '));
  if (names.some((n) => said.includes(` ${n} `) || said.includes(` ${n}. `))) return true;
  // Two capital letters, so the word "in" is not India.
  return new RegExp(`\\b${code}\\b`).test(answer);
}

function weeklyLimit(owner: Owner): number {
  const n = Number(/\d+/.exec(owner.answers.weekly_companies || '')?.[0]);
  return Number.isFinite(n) && n >= 0 && owner.answers.weekly_companies ? Math.min(n, 50) : DEFAULT_WEEKLY_COMPANIES;
}

async function count(client: Queryable, sql: string, params: unknown[] = []): Promise<number> {
  return Number((await client.query(sql, params)).rows[0].n);
}

const savedThisWeek = (client: Queryable): Promise<number> =>
  count(client, "SELECT count(*)::int AS n FROM outreach WHERE is_sample = false AND added_by_owner = false AND created_at > now() - interval '7 days'");

const waitingCompanies = (client: Queryable): Promise<number> =>
  count(
    client,
    `SELECT count(DISTINCT target_id)::int AS n FROM employee_drafts
     WHERE target_table = 'outreach' AND is_sample = false AND status IN ('waiting', 'returned', 'sending', 'unsure')`,
  );

// What the owner wrote in this chat. A routine prompt is not the owner typing.
async function ownerWords(chatId: number): Promise<string> {
  const { rows } = await db.query<{ question: string }>(
    `SELECT c.question FROM employee_chats c
     WHERE c.routine_key IS NULL AND c.draft_id IS NULL AND c.id <= $1
       AND (c.id = $1 OR c.thread_id = (SELECT thread_id FROM employee_chats WHERE id = $1))`,
    [chatId],
  );
  return rows.map((r) => r.question).join('\n');
}

async function saveCompany(input: Record<string, unknown>, ctx: RoleToolContext): Promise<string> {
  const owner = await loadOwner(db, ctx.employeeId);
  const now = today(owner.timezone);
  const name = text(input.company, 'company', 120, 2);
  const url = text(input.website, 'website', 500);
  const contact = text(input.contact, 'contact (the one person to write to)', 120, 2);
  const role = text(input.contact_role, 'contact_role', 120, 2);
  const reason = text(input.reason, 'reason', 600, 15);
  const kind = text(input.reason_kind, 'reason_kind', 20);
  const country = text(input.country, 'country', 2, 2).toUpperCase();
  const quote = text(input.reason_quote, 'reason_quote', 600, 8);
  const reasonUrl = text(input.reason_url, 'reason_url', 1000);
  const register = optional(input.register_url, 'register_url', 1000);
  const timezone = optional(input.timezone, 'timezone', 80);
  const email = optional(input.email, 'email', 320)?.toLowerCase() || null;

  if (!(kind in FRESH_DAYS)) throw new HttpError(400, `reason_kind must be one of: ${Object.keys(FRESH_DAYS).join(', ')}.`);
  if (!/^[A-Z]{2}$/.test(country)) throw new HttpError(400, 'country must be a two-letter code, such as US or GB.');
  if (owner.answers.countries && !countryAllowed(country, owner.answers.countries)) {
    throw new HttpError(400, `The owner did not allow ${country}. Allowed: ${owner.answers.countries.slice(0, 200)}. Pick another company.`);
  }

  // The website and the reason must be pages this run really opened.
  const domain = checks.companyDomain(url);
  if (!ctx.proof.getOpened(url) && !(domain && ctx.proof.openedPageWith((p) => checks.companyDomain(p.url) === domain))) {
    throw new HttpError(400, `Open the company's own website (${url}) in this run before saving it.`);
  }
  const page = ctx.proof.getOpened(reasonUrl);
  if (!page) {
    throw new HttpError(400, `The page behind the reason was never opened in this run: ${reasonUrl}. Search results do not count.`);
  }
  const pageText = normalizeQuoteText(page.text);
  if (!pageText.includes(normalizeQuoteText(quote))) {
    throw new HttpError(400, 'reason_quote was not found on that page. Copy the exact words.');
  }
  if (checks.looksLikeJobAd(reasonUrl, `${quote} ${reason}`)) {
    throw new HttpError(400, 'A job ad is not a reason to write. Job ads belong to the career side. Find another reason or drop this company.');
  }

  let reasonOn = now;
  if (kind === 'broken') {
    // Seen today, on their own site. The server sets the date.
    if (!domain || checks.companyDomain(reasonUrl) !== domain) {
      throw new HttpError(400, "For something broken, reason_url must be the page on the company's own website.");
    }
  } else {
    reasonOn = text(input.reason_on, 'reason_on (the date of the reason, YYYY-MM-DD)', 10, 10);
    if (!checks.validDay(reasonOn)) throw new HttpError(400, 'reason_on must be a real date as YYYY-MM-DD.');
    const words = text(input.date_words, 'date_words (the date exactly as the page shows it)', 80, 3);
    if (!pageText.includes(normalizeQuoteText(words)) || !checks.dateWordsMatch(words, reasonOn, now)) {
      throw new HttpError(400, `The page must show the date itself. "${words}" was not found there or does not mean ${reasonOn}. No date, no reason.`);
    }
    const age = checks.daysBetween(reasonOn, now);
    if (age < -1) throw new HttpError(400, 'reason_on is in the future.');
    if (age > FRESH_DAYS[kind]) {
      throw new HttpError(400, `That reason is ${age} days old. A ${kind} counts for ${FRESH_DAYS[kind]} days. Find a newer one or drop this company.`);
    }
  }
  if (register && !ctx.proof.getOpened(register)) throw new HttpError(400, 'register_url was not opened in this run. Open it or leave it out.');

  let emailSource: string | null = null;
  if (email) {
    if (!EMAIL_ADDRESS.test(email)) throw new HttpError(400, 'email must be one address.');
    const shown = ctx.proof.openedPageWith((p) => checks.holdsEmail(p.text, email));
    if (shown) emailSource = shown.url;
    else if (checks.holdsEmail(await ownerWords(ctx.chatId), email)) emailSource = 'You typed it';
    else {
      throw new HttpError(400, `No page opened in this run shows ${email}, and the owner did not type it. Never guess an address. Leave email out and write a message for LinkedIn or the contact form.`);
    }
  }

  const who = { company: name, domain, email };
  const never = neverReason(who, owner);
  if (never) throw new HttpError(409, `${never} Leave them alone.`);

  return db.transaction(async (client) => {
    // One at a time, so two runs cannot both take the last free place or save the same company.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('outreach.save_company'))");
    const closed = await closedReason(who, client);
    if (closed) throw new HttpError(409, `${closed} Do not add it again.`);

    const known = (
      await client.query('SELECT * FROM outreach WHERE is_sample = false AND (domain = $1 OR name_key = $2) ORDER BY id LIMIT 1', [
        domain,
        squeezed(name),
      ])
    ).rows[0] as CompanyRow | undefined;

    const values = [
      name, reason.slice(0, 120), contact, role, email, emailSource, url, domain, squeezed(name), reasonUrl, reason, kind, reasonOn, quote,
      country, timezone, register, ctx.chatId || null,
    ];
    if (known) {
      const rewriting = ctx.draftId
        ? await count(client, "SELECT count(*)::int AS n FROM employee_drafts WHERE id = $1 AND target_table = 'outreach' AND target_id = $2", [ctx.draftId, known.id])
        : 0;
      const open = await count(
        client,
        "SELECT count(*)::int AS n FROM employee_drafts WHERE target_table = 'outreach' AND target_id = $1 AND status IN ('waiting', 'returned', 'sending', 'unsure')",
        [known.id],
      );
      if (known.status !== 'to_contact' || known.last_sent_at || (open && !rewriting)) {
        throw new HttpError(409, `${known.company} is already on the list (id ${known.id}, ${known.status}). A company is never contacted twice as if it were new.`);
      }
      // Keep an address the owner typed.
      await client.query(
        `UPDATE outreach SET company = $1, title = $2, contact = $3, contact_role = $4,
           email = CASE WHEN added_by_owner AND email IS NOT NULL THEN email ELSE $5 END,
           email_source = CASE WHEN added_by_owner AND email IS NOT NULL THEN email_source ELSE $6 END,
           url = $7, domain = COALESCE($8, domain), name_key = $9, reason_url = $10, reason = $11, reason_kind = $12, reason_on = $13,
           reason_quote = $14, country = $15, timezone = $16, register_url = $17, saved_by_chat_id = $18,
           next_step = 'Write the first message.', updated_at = now()
         WHERE id = $19`,
        [...values, known.id],
      );
      return JSON.stringify({ saved: true, company_id: known.id, updated: true, email: known.added_by_owner && known.email ? known.email : email });
    }

    if ((await count(client, 'SELECT count(*)::int AS n FROM outreach WHERE saved_by_chat_id = $1', [ctx.chatId])) >= MAX_COMPANIES_PER_RUN) {
      throw new HttpError(409, `${MAX_COMPANIES_PER_RUN} companies in one run is the limit. Finish now.`);
    }
    const limit = weeklyLimit(owner);
    if ((await savedThisWeek(client)) >= limit) {
      throw new HttpError(409, `The owner wants ${limit} new companies a week, and that number is reached. Finish now.`);
    }
    const { rows } = await client.query(
      `INSERT INTO outreach (company, title, contact, contact_role, email, email_source, url, domain, name_key, reason_url, reason,
         reason_kind, reason_on, reason_quote, country, timezone, register_url, saved_by_chat_id, source, next_step)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'Found by the employee','Write the first message.')
       RETURNING id`,
      values,
    );
    return JSON.stringify({ saved: true, company_id: rows[0].id, email, channel: email ? 'email' : 'message (LinkedIn or contact form)' });
  });
}

async function saveDraft(input: Record<string, unknown>, ctx: RoleToolContext): Promise<string> {
  const owner = await loadOwner(db, ctx.employeeId);
  const companyId = Number(input.company_id);
  if (!Number.isSafeInteger(companyId) || companyId < 1) throw new HttpError(400, 'company_id must be the id from save_company or check_mailbox.');
  const step = text(input.step, 'step', 20) as DraftStep;
  if (!['first', 'followup', 'reply'].includes(step)) throw new HttpError(400, 'step must be first, followup or reply.');
  const body = text(input.body, 'body', 6000, 20);
  const notes = optional(input.notes, 'notes', 1500);
  let company = await getCompany(companyId, db);
  if (company.is_sample) throw new HttpError(409, 'That is a sample company.');

  let old: DraftRow | null = null;
  if (ctx.draftId) {
    old = (await db.query('SELECT * FROM employee_drafts WHERE id = $1', [ctx.draftId])).rows[0] as DraftRow;
    if (!old || old.target_table !== 'outreach' || Number(old.target_id) !== companyId || old.step !== step) {
      throw new HttpError(409, 'This run may only rewrite the draft that was sent back: same company, same step.');
    }
  }

  // Read the mailbox right before writing. An answer, a stop or a bounce changes everything.
  if (step !== 'first') {
    const box = await syncMailbox(companyId);
    if (!box.ok && box.connected) {
      throw new HttpError(409, `The mailbox could not be read, so no ${step === 'reply' ? 'answer' : 'follow-up'} may be written now. ${box.reason} Tell the owner.`);
    }
    company = await getCompany(companyId, db);
  }

  // After the first message the server keeps the way it was sent.
  const before = (
    await db.query<{ kind: string; subject: string | null }>(
      "SELECT kind, subject FROM employee_drafts WHERE target_table = 'outreach' AND target_id = $1 AND status IN ('sent', 'sent_by_hand') ORDER BY id LIMIT 1",
      [companyId],
    )
  ).rows[0];
  const kind = step !== 'first' && before ? before.kind : text(input.channel, 'channel', 10);
  if (kind !== 'email' && kind !== 'message') throw new HttpError(400, 'channel must be email or message.');
  if (kind === 'email' && (!company.email || company.bounced)) {
    throw new HttpError(409, `There is no working published address for ${company.company}. Use channel "message" and write for LinkedIn or the contact form.`);
  }

  const answer = step === 'reply' ? await newestAnswer(companyId, db) : null;

  let subject: string | null = null;
  if (kind === 'email') {
    if (step === 'first') {
      subject = text(input.subject, 'subject', 120, 3);
      if (/[\n]/.test(subject)) throw new HttpError(400, 'subject must be one line.');
      if (/^(?:re|fwd?)\s*:/i.test(subject)) throw new HttpError(400, 'A first email must not pretend to be an answer. Remove "Re:" from the subject.');
    } else {
      // Same thread, so the server sets the subject.
      const base = (answer?.subject || before?.subject || text(input.subject, 'subject', 120, 3)).replace(/^(?:\s*(?:re|fwd?)\s*:)+\s*/i, '');
      subject = `Re: ${base}`.replace(/\s+/g, ' ').slice(0, 200);
    }
  }

  // Order of the step.
  if (step === 'first') {
    if (company.last_sent_at || company.status !== 'to_contact') throw new HttpError(409, `${company.company} is ${company.status}. Nobody gets a first email twice.`);
    if (!company.reason_url || !company.reason_quote) throw new HttpError(409, 'No reason, no email. Find a dated reason on an opened page and save it with save_company first.');
    const stale = reasonTooOld(company, owner);
    if (stale) throw new HttpError(409, `${stale} Find a newer one and save it with save_company.`);
    if (!ctx.deep) throw new HttpError(409, 'Call deep_work first. The stronger model writes first emails.');
  }
  if (step === 'reply' && !answer) throw new HttpError(409, `${company.company} has no open answer to reply to.`);
  const allowed = await outreachPolicy.problem(
    {
      id: 0, employee: ctx.employeeId, kind, step, target_table: 'outreach', target_id: companyId,
      recipient: kind === 'email' ? company.email : null, reply_to_ref: answer?.mail_ref || null,
    } as DraftRow,
    db,
  );
  // A missing postal address stops the sending, not the writing.
  if (allowed && !allowed.setup_field) throw new HttpError(409, allowed.text);

  // The words.
  const all = `${subject || ''}\n${body}`;
  const facts = [owner.profile, ...Object.values(owner.answers)].join('\n');
  const max = step === 'reply' ? REPLY_WORDS : FIRST_EMAIL_WORDS;
  const words = checks.countWords(body);
  if (words >= max) throw new HttpError(400, `The text has ${words} words. It must stay under ${max}. Cut it, do not shrink the point.`);
  const blanks = checks.findBlanks(all);
  if (blanks.length) throw new HttpError(400, `Blanks are left in the text: ${blanks.join(', ')}. Fill them with something true or rewrite the line.`);
  const never = checks.neverWriteHits(all, owner.neverWrite);
  if (never.length) throw new HttpError(400, `The owner never wants to write: ${never.join(', ')}.`);
  if (body.includes(STOP_LINE) || (owner.answers.postal_address && body.includes(owner.answers.postal_address))) {
    throw new HttpError(400, 'Leave out the signature, the postal address and the stop line. The server adds them.');
  }
  const links = checks.findLinks(all);
  if (step !== 'reply') {
    if (links.length) throw new HttpError(400, `No links before they ask: ${links.join(', ')}.`);
    if (checks.findPrices(all).length) throw new HttpError(400, 'No prices before they ask.');
    if (checks.mentionsFile(all)) throw new HttpError(400, 'No files before they ask.');
    if (checks.holdsList(body)) throw new HttpError(400, 'No list of services. Pick the one thing that fits their problem.');
  }
  const typed = `${facts}\n${await ownerWords(ctx.chatId)}`;
  for (const link of links) {
    if (!ctx.proof.getOpened(link) && !ctx.proof.getOpened(`https://${link}`) && !typed.includes(link)) {
      throw new HttpError(400, `This link was not opened in this run and is not from the owner: ${link}.`);
    }
  }
  for (const address of checks.findEmails(all)) {
    const seen = address === company.email || checks.holdsEmail(typed, address) || ctx.proof.openedPageWith((p) => checks.holdsEmail(p.text, address));
    if (!seen) throw new HttpError(400, `No opened page shows ${address}. Never guess an address.`);
  }
  if (step === 'followup') {
    const { rows } = await db.query<{ body: string }>(
      "SELECT body FROM employee_drafts WHERE target_table = 'outreach' AND target_id = $1 AND status IN ('sent', 'sent_by_hand')",
      [companyId],
    );
    if (rows.some((r) => checks.overlap(r.body, body) > 0.6)) {
      throw new HttpError(400, 'This says the same as an earlier message. A follow-up must bring something new, or not be sent.');
    }
  }

  const sources = company.reason_url ? [{ url: company.reason_url, label: company.reason_kind, note: company.reason_quote }] : [];
  if (company.email && kind === 'email' && company.email_source?.startsWith('http')) {
    sources.push({ url: company.email_source, label: 'address', note: `Shows ${company.email}` });
  }

  return db.transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('outreach.save_draft'))");
    const locked = await getCompany(companyId, client, true);
    if (locked.stopped || locked.hold) throw new HttpError(409, `${locked.company} was closed or put on hold in the meantime. Leave them alone.`);
    const flags = await draftFlags({ kind, step, subject, body }, locked, owner, client);
    if (old) {
      await drafts.saveRewrite(old.id, { subject, body, notes, sources, flags }, client);
      return JSON.stringify({ saved: true, draft_id: old.id, words, flags, note: 'The new version waits for the owner.' });
    }
    if (step === 'first' && (await waitingCompanies(client)) >= MAX_WAITING_COMPANIES) {
      throw new HttpError(409, `${MAX_WAITING_COMPANIES} companies already have a draft waiting. No new first emails until the owner clears some. Finish now.`);
    }
    const id = await drafts.saveNew(
      {
        employee: ctx.employeeId, kind, step, target_table: 'outreach', target_id: companyId,
        recipient: kind === 'email' ? locked.email : `${locked.contact || locked.company} (LinkedIn or contact form)`,
        subject, body, notes, sources, flags,
        thread_ref: step === 'first' ? null : answer?.thread_ref || locked.thread_ref,
        reply_to_ref: step === 'reply' ? answer?.mail_ref || null : step === 'followup' ? locked.last_message_ref : null,
      },
      client,
    );
    await client.query("UPDATE outreach SET next_step = 'A draft waits for you.', updated_at = now() WHERE id = $1", [companyId]);
    return JSON.stringify({ saved: true, draft_id: id, words, flags, note: 'It waits for the owner. Nothing was sent.' });
  });
}

const DUE = "is_sample = false AND status = 'sent' AND stopped = false AND bounced = false AND hold IS NULL AND due_at IS NOT NULL AND due_at <= now()";
const NO_OPEN_DRAFT = `NOT EXISTS (SELECT 1 FROM employee_drafts d WHERE d.target_table = 'outreach' AND d.target_id = outreach.id
  AND d.status IN ('waiting', 'returned', 'sending', 'unsure'))`;

async function openReplies(client: Queryable): Promise<Array<MailRow & { company: string }>> {
  const { rows } = await client.query(
    `SELECT m.*, outreach.company FROM outreach_mail m JOIN outreach ON outreach.id = m.outreach_id
     WHERE m.kind = 'reply' AND m.answered = false AND outreach.stopped = false AND outreach.hold IS NULL AND ${NO_OPEN_DRAFT}
     ORDER BY m.received_at LIMIT 20`,
  );
  return rows as Array<MailRow & { company: string }>;
}

async function checkMailbox(ctx: RoleToolContext): Promise<string> {
  const owner = await loadOwner(db, ctx.employeeId);
  const box = await syncMailbox();
  const readable = box.ok || !box.connected;
  const replies = await openReplies(db);
  const due = readable
    ? (await db.query<CompanyRow>(`SELECT * FROM outreach WHERE ${DUE} AND ${NO_OPEN_DRAFT} ORDER BY due_at LIMIT 20`)).rows
    : [];
  const earlier = async (id: number): Promise<string[]> =>
    (
      await db.query<{ body: string }>(
        "SELECT body FROM employee_drafts WHERE target_table = 'outreach' AND target_id = $1 AND status IN ('sent', 'sent_by_hand') ORDER BY id",
        [id],
      )
    ).rows.map((r) => r.body);
  const waiting = await waitingCompanies(db);
  const known = (await db.query<{ company: string; domain: string | null }>(
    'SELECT company, domain FROM outreach WHERE is_sample = false ORDER BY id DESC LIMIT 200',
  )).rows;
  const mine = (await db.query<{ id: number; company: string; url: string | null; contact: string | null; notes: string | null }>(
    `SELECT id, company, url, contact, notes FROM outreach WHERE is_sample = false AND added_by_owner = true AND status = 'to_contact' AND ${NO_OPEN_DRAFT} ORDER BY id LIMIT 20`,
  )).rows;

  const parts = [
    box.ok ? 'Mailbox: read just now.' : box.connected ? `Mailbox: COULD NOT BE READ. ${box.reason} Write no follow-ups. Tell the owner.` : 'Mailbox: not connected. The owner sends by hand and tells you about answers.',
    `New first emails you may still write: ${Math.max(0, MAX_WAITING_COMPANIES - waiting)} (${waiting} companies have a draft waiting).`,
    `New companies you may still save this week: ${Math.max(0, weeklyLimit(owner) - (await savedThisWeek(db)))}.`,
    `Answers to write first: ${replies.length}.`,
  ];
  for (const r of replies) {
    parts.push(
      `Company id ${r.outreach_id}, ${r.company}, step "reply".\nWhat you sent before:\n${(await earlier(r.outreach_id)).join('\n---\n')}\n${ctx.markOutsideText('an email', `Subject: ${r.subject || ''}\n\n${r.body}`)}`,
    );
  }
  parts.push(`Follow-ups due: ${due.length}.`);
  for (const c of due) {
    parts.push(
      `Company id ${c.id}, ${c.company}, contact ${c.contact || 'unknown'}, step "followup" number ${c.follow_up_count + 1} of ${MAX_FOLLOW_UPS}. Reason: ${c.reason || ''} (${c.reason_on || ''}, ${c.reason_url || ''}).\nWhat you sent before:\n${(await earlier(c.id)).join('\n---\n')}`,
    );
  }
  if (mine.length) parts.push(`Companies the owner added, still without a message:\n${mine.map((c) => `- id ${c.id}: ${c.company} ${c.url || ''} ${c.notes || ''}`).join('\n')}`);
  parts.push(`Already on the list, never save again: ${known.map((k) => k.company + (k.domain ? ` (${k.domain})` : '')).join(', ') || 'none'}.`);
  return parts.join('\n\n');
}

export interface WeeklyNumbers {
  week: Record<'first' | 'followups' | 'replies' | 'calls' | 'won', number>;
  total: Record<'first' | 'followups' | 'replies' | 'calls' | 'won' | 'stopped' | 'bounced', number>;
  by_reason: Array<{ reason: string; sent: number; replies: number }>;
  // Null until enough was sent. Percentages of a handful of messages mean nothing.
  reply_rate: number | null;
  call_rate: number | null;
  needed_for_percent: number;
}

export async function weeklyNumbers(sample = false): Promise<WeeklyNumbers> {
  const { rows } = await db.query(
    `WITH sent AS (
       SELECT step, sent_at FROM employee_drafts
       WHERE target_table = 'outreach' AND is_sample = $1 AND status IN ('sent', 'sent_by_hand')
     ), o AS (SELECT * FROM outreach WHERE is_sample = $1), w AS (SELECT now() - interval '7 days' AS at)
     SELECT (SELECT count(*) FROM sent WHERE step = 'first')::int AS first,
            (SELECT count(*) FROM sent WHERE step = 'followup')::int AS followups,
            (SELECT count(*) FROM sent, w WHERE step = 'first' AND sent_at > w.at)::int AS week_first,
            (SELECT count(*) FROM sent, w WHERE step = 'followup' AND sent_at > w.at)::int AS week_followups,
            (SELECT count(*) FROM o WHERE replied_at IS NOT NULL)::int AS replies,
            (SELECT count(*) FROM o, w WHERE replied_at > w.at)::int AS week_replies,
            (SELECT count(*) FROM o WHERE call_at IS NOT NULL)::int AS calls,
            (SELECT count(*) FROM o, w WHERE call_at > w.at)::int AS week_calls,
            (SELECT count(*) FROM o WHERE won_at IS NOT NULL)::int AS won,
            (SELECT count(*) FROM o, w WHERE won_at > w.at)::int AS week_won,
            (SELECT count(*) FROM o WHERE stopped)::int AS stopped,
            (SELECT count(*) FROM o WHERE bounced)::int AS bounced`,
    [sample],
  );
  const n = rows[0] as Record<string, number>;
  const reasons = await db.query<{ reason: string; sent: number; replies: number }>(
    `SELECT reason_kind AS reason, count(*)::int AS sent, count(replied_at)::int AS replies FROM outreach
     WHERE is_sample = $1 AND last_sent_at IS NOT NULL AND reason_kind IS NOT NULL GROUP BY reason_kind ORDER BY 2 DESC, 1`,
    [sample],
  );
  const enough = n.first >= MIN_SENT_FOR_PERCENT;
  return {
    week: { first: n.week_first, followups: n.week_followups, replies: n.week_replies, calls: n.week_calls, won: n.week_won },
    total: { first: n.first, followups: n.followups, replies: n.replies, calls: n.calls, won: n.won, stopped: n.stopped, bounced: n.bounced },
    by_reason: reasons.rows,
    reply_rate: enough ? Math.round((n.replies / n.first) * 100) : null,
    call_rate: enough ? Math.round((n.calls / n.first) * 100) : null,
    needed_for_percent: MIN_SENT_FOR_PERCENT,
  };
}

export function numbersText(n: WeeklyNumbers): string {
  const line = (label: string, s: Record<string, number>): string =>
    `${label}: ${s.first} first messages, ${s.followups} follow-ups, ${s.replies} companies answered, ${s.calls} calls, ${s.won} won.`;
  return [
    line('Last 7 days', n.week),
    `${line('All time', n.total)} ${n.total.stopped} asked to stop, ${n.total.bounced} bounced.`,
    `By reason: ${n.by_reason.map((r) => `${r.reason} ${r.sent} written to, ${r.replies} answered`).join('; ') || 'nothing yet'}.`,
    n.reply_rate === null
      ? `Under ${n.needed_for_percent} first messages, so there are no percentages. Do not work any out yourself, they would mean nothing.`
      : `Answer rate ${n.reply_rate}%, call rate ${n.call_rate}%.`,
  ].join('\n');
}

const str = (description: string): Record<string, unknown> => ({ type: 'string', description });

export function buildOutreachTools(): Record<string, RoleToolHandler> {
  return {
    save_company: {
      spec: {
        name: 'save_company',
        description:
          'Save one company with one person and one fresh, dated reason to write. The server checks every page, quote, date and address against what you opened in this run. Also use it to give a company the owner added its reason.',
        input_schema: {
          type: 'object',
          properties: {
            company: str('Company name.'),
            website: str("The company's own website. Open it first."),
            contact: str('The one person to write to.'),
            contact_role: str('Their role, such as owner or office manager.'),
            email: str('Only an address an opened page shows, or the owner typed. Leave out when there is none. Never guess.'),
            country: str('Two-letter code, such as US or GB.'),
            timezone: str('IANA time zone of the company, such as America/Chicago.'),
            register_url: str('Opened page of an official company register. Needed for the United Kingdom.'),
            reason: str('What happened, in one or two plain sentences.'),
            reason_kind: { type: 'string', enum: Object.keys(FRESH_DAYS), description: 'complaint 14 days, broken 30, funding 45, change 45. A job ad is never a reason.' },
            reason_url: str('The exact opened page that shows it.'),
            reason_quote: str('The exact words on that page.'),
            reason_on: str('Date of the reason as YYYY-MM-DD. Leave out for broken, the server uses today.'),
            date_words: str('The date exactly as the page shows it, such as "3 December 2026" or "2 weeks ago". Leave out for broken.'),
          },
          required: ['company', 'website', 'contact', 'contact_role', 'country', 'reason', 'reason_kind', 'reason_url', 'reason_quote'],
          additionalProperties: false,
        },
      },
      doing: (input) => `Saving ${typeof input.company === 'string' ? input.company.slice(0, 60) : 'a company'}`,
      run: saveCompany,
    },
    save_draft: {
      spec: {
        name: 'save_draft',
        description:
          'Save one message for the owner to approve. Nothing is sent. Write only the message: the server adds the signature, the stop line and the postal address, and sets the subject of follow-ups and answers.',
        input_schema: {
          type: 'object',
          properties: {
            company_id: { type: 'integer', description: 'Id from save_company or check_mailbox.' },
            step: { type: 'string', enum: ['first', 'followup', 'reply'] },
            channel: { type: 'string', enum: ['email', 'message'], description: 'message is for LinkedIn or a contact form, when no address is published.' },
            subject: str('For a first email: short, plain and true.'),
            body: str(`Under ${FIRST_EMAIL_WORDS} words for first and followup, under ${REPLY_WORDS} for reply.`),
            notes: str('For the owner only: why this company, and what you are not sure about.'),
          },
          required: ['company_id', 'step', 'body'],
          additionalProperties: false,
        },
      },
      doing: () => 'Saving a draft for your approval',
      run: saveDraft,
    },
    check_mailbox: {
      spec: {
        name: 'check_mailbox',
        description:
          'Read new answers from companies on the list. Shows answers to write first, follow-ups that are due, how many first emails you may still write, and every company already on the list. Takes no search words.',
        input_schema: { type: 'object', properties: {}, required: [], additionalProperties: false },
      },
      doing: () => 'Checking for answers',
      run: (_input, ctx) => checkMailbox(ctx),
    },
    weekly_numbers: {
      spec: {
        name: 'weekly_numbers',
        description: 'The counted numbers of outreach. Use these and never count or estimate yourself.',
        input_schema: { type: 'object', properties: {}, required: [], additionalProperties: false },
      },
      doing: () => 'Counting messages and answers',
      run: async () => numbersText(await weeklyNumbers()),
    },
  };
}

// --- Before a routine starts: is there anything to do? Costs nothing. ---

export async function skipReason(routineKey: string): Promise<{ text: string; failed: boolean } | null> {
  const skip = (words: string): { text: string; failed: boolean } => ({ text: `${words} Skipped with no call to Claude.`, failed: false });
  if (routineKey === 'scoreboard') {
    const n = await weeklyNumbers();
    return n.total.first + n.total.followups === 0 ? skip('Nothing was sent yet, so there is nothing to count.') : null;
  }
  if (routineKey !== 'prospects' && routineKey !== 'followups') return null;

  const box = await syncMailbox();
  if (!box.ok && box.connected && routineKey === 'followups') {
    return { text: `The mailbox could not be read, so no follow-ups were written. ${box.reason}`, failed: true };
  }
  if ((await openReplies(db)).length) return null;
  if (routineKey === 'followups') {
    const due = await count(db, `SELECT count(*)::int AS n FROM outreach WHERE ${DUE} AND ${NO_OPEN_DRAFT}`);
    return due ? null : skip('No follow-ups are due and nobody is waiting for an answer.');
  }
  const owner = await loadOwner(db);
  if (!owner.answers.target_group) return skip('Say which group of businesses it should look for first, on the setup page.');
  if ((await waitingCompanies(db)) >= MAX_WAITING_COMPANIES) {
    return skip(`${MAX_WAITING_COMPANIES} companies already have a draft waiting for you.`);
  }
  const limit = weeklyLimit(owner);
  if ((await savedThisWeek(db)) >= limit) return skip(`Your ${limit} new companies for this week are done.`);
  return null;
}

// --- What the owner does on the page ---

function companyId(raw: string): number {
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(404, 'That company is not on the list.');
  return id;
}

export async function addCompany(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const name = text(body.company, 'The company name', 120, 2);
  const url = optional(body.url, 'The website', 500);
  if (url && !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(url)) throw new HttpError(400, 'The website must start with https://');
  const contact = optional(body.contact, 'The person', 120);
  const notes = optional(body.notes, 'The note', 1000);
  const email = optional(body.email, 'The email', 320)?.toLowerCase() || null;
  if (email && !EMAIL_ADDRESS.test(email)) throw new HttpError(400, 'That is not one email address.');
  const domain = (url && checks.companyDomain(url)) || (email && checks.companyDomain(email)) || null;
  const who = { company: name, domain, email };
  return db.transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('outreach.save_company'))");
    const closed = (await closedReason(who, client)) || neverReason(who, await loadOwner(client));
    if (closed) throw new HttpError(409, closed);
    const known = await client.query(
      'SELECT company, status FROM outreach WHERE is_sample = false AND (domain = $1 OR name_key = $2) LIMIT 1',
      [domain, squeezed(name)],
    );
    if (known.rows[0]) throw new HttpError(409, `${known.rows[0].company} is already on your list.`);
    const { rows } = await client.query(
      `INSERT INTO outreach (company, contact, email, email_source, url, domain, name_key, notes, source, added_by_owner, next_step)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'You added it', true, 'Press Write to them when you are ready.') RETURNING *`,
      [name, contact, email, email ? 'You typed it' : null, url, domain, squeezed(name), notes],
    );
    return rows[0];
  });
}

// Checks the company and returns the chat message that starts the work.
export async function writeToMessage(rawId: string): Promise<string> {
  const company = await getCompany(companyId(rawId), db);
  if (company.is_sample) throw new HttpError(409, 'This is sample data.');
  const closed = company.stopped ? `${company.company} asked to stop. It is closed for good.` : await closedReason(company, db);
  if (closed) throw new HttpError(409, closed);
  if (company.last_sent_at || company.status !== 'to_contact') throw new HttpError(409, `You already wrote to ${company.company}.`);
  return [
    `Write to ${company.company} (company id ${company.id}).`,
    company.url ? `Website: ${company.url}` : 'I did not give a website. Find their own site first.',
    company.contact ? `Person: ${company.contact}` : '',
    company.email ? `Email: ${company.email}` : '',
    company.notes ? `My note: ${company.notes}` : '',
    'Find one fresh, dated reason on a page you open, save it with save_company, then write the first message for me to approve. If there is no true reason, tell me so and write nothing.',
  ].filter(Boolean).join('\n');
}

export async function companyAction(rawId: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const id = companyId(rawId);
  const action = typeof body.action === 'string' ? body.action : '';
  return db.transaction(async (client) => {
    const company = await getCompany(id, client, true);
    if (company.is_sample) throw new HttpError(409, 'This is sample data. Add a real company to try this.');
    if (company.stopped) throw new HttpError(409, `${company.company} asked to stop. It is closed for good.`);
    if (action === 'stop') {
      await closeForGood(company, client);
    } else if (action === 'not_a_stop') {
      if (!company.hold) throw new HttpError(409, 'There is nothing to decide here.');
      const mail = await client.query("UPDATE outreach_mail SET kind = 'reply', answered = false WHERE outreach_id = $1 AND kind = 'unclear' RETURNING received_at", [id]);
      await client.query('UPDATE outreach SET hold = NULL WHERE id = $1', [id]);
      await markReplied(company, client, mail.rows[0]?.received_at || new Date());
    } else if (action === 'replied') {
      if (!company.last_sent_at) throw new HttpError(409, `You did not write to ${company.company} yet.`);
      const words = optional(body.text, 'Their answer', 8000);
      if (words) {
        await applyMail(id, {
          id: `typed-${crypto.randomUUID()}`, thread_id: company.thread_ref, from: company.email || 'typed by you',
          subject: '', text: words, received_at: new Date().toISOString(), automatic: false,
        }, client);
      } else {
        await markReplied(company, client, new Date());
      }
    } else if (action === 'call' || action === 'won') {
      await client.query(
        `UPDATE outreach SET status = $2, due_at = NULL, call_at = CASE WHEN $2 = 'call' THEN COALESCE(call_at, now()) ELSE call_at END,
           won_at = CASE WHEN $2 = 'won' THEN COALESCE(won_at, now()) ELSE won_at END,
           replied_at = CASE WHEN last_sent_at IS NOT NULL THEN COALESCE(replied_at, now()) ELSE replied_at END,
           next_step = $3, updated_at = now() WHERE id = $1`,
        [id, action, action === 'call' ? 'A call is planned or done.' : 'Won. They are a client now.'],
      );
      await closeOpenDrafts(id, client, 'You moved this company on.', ['first', 'followup']);
    } else if (action === 'close') {
      await client.query("UPDATE outreach SET status = 'closed', hold = NULL, due_at = NULL, next_step = 'You closed it.', updated_at = now() WHERE id = $1", [id]);
      await closeOpenDrafts(id, client, 'You closed this company.', null);
      await client.query('UPDATE outreach_mail SET answered = true WHERE outreach_id = $1', [id]);
    } else {
      throw new HttpError(400, 'action must be replied, call, won, close, stop or not_a_stop.');
    }
    return (await client.query('SELECT * FROM outreach WHERE id = $1', [id])).rows[0];
  });
}

// Everything the outreach page shows besides the drafts.
export async function pageData(): Promise<Record<string, unknown>> {
  const [companies, mail, checked, error, numbers, sampleOnly] = await Promise.all([
    db.query('SELECT * FROM outreach ORDER BY (hold IS NOT NULL) DESC, updated_at DESC LIMIT 200'),
    db.query(
      `SELECT id, outreach_id, sender, subject, body, kind, answered, received_at FROM outreach_mail ORDER BY received_at DESC LIMIT 300`,
    ),
    settings.get('outreach.mail_checked_at'),
    settings.get('outreach.mail_error'),
    weeklyNumbers(),
    count(db, 'SELECT count(*)::int AS n FROM outreach WHERE is_sample = false'),
  ]);
  const showSample = sampleOnly === 0 && companies.rows.length > 0;
  return {
    companies: companies.rows,
    mail: mail.rows,
    mailbox: { connected: gateway.isConfigured(), checked_at: checked, error },
    numbers: showSample ? await weeklyNumbers(true) : numbers,
    numbers_are_sample: showSample,
    limits: { waiting: MAX_WAITING_COMPANIES, follow_ups: MAX_FOLLOW_UPS },
  };
}
