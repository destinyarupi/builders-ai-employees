// Career Manager: finds open jobs, scores them, prepares the application and follows up.
// The owner submits every form. Nothing in this file can.
import * as db from './db';
import * as drafts from './drafts';
import type { DraftPolicy, DraftProblem, DraftRow, DraftStep, Queryable } from './drafts';
import { checkClaims, claimedNumbers, unknownNumbers, unknownTools } from './claims';
import { listEmployees } from './employees';
import * as gateway from './gateway';
import type { IncomingEmail } from './gateway';
import { HttpError } from './http';
import { newWords, returnDate, sortMail } from './mailsort';
import { EMAIL_ADDRESS, count, loadOwner, optional, ownerWords, str, text, today } from './owner';
import type { Owner } from './owner';
import { countriesIn, placeFit, regionsIn } from './places';
import { normalizeQuoteText } from './proof';
import * as resumes from './resume';
import * as settings from './settings';
import { fetchDetail, offersVisa, rankPost, searchJobFeeds, watchedBoards } from './sources/jobs';
import type { FoundPost } from './sources/jobs';
import * as checks from './textchecks';
import type { RoleToolContext, RoleToolHandler } from './tools';

export const MAX_POST_AGE_DAYS = 14;
export const MAX_SEARCHES_PER_RUN = 2;
export const MAX_ROLES_PER_SEARCH = 40;
export const MAX_READS_PER_RUN = 8;
export const MAX_WAITING_APPLICATIONS = 5;
export const MAX_PREPARED_PER_DAY = 2;
export const MAX_JOB_FOLLOW_UPS = 2;
export const FOLLOW_UP_WORKING_DAYS = 5;
export const LETTER_WORDS = 250;
export const MESSAGE_WORDS = 120;
export const REPLY_WORDS = 200;
export const YOUR_CALL = 'Your call';
export const PREFER_NOT = 'Prefer not to say';
const JUDGED_DAYS = 180;
const KEEP_POSTS_DAYS = 45;
const MAIL_CHECK_EVERY_MS = 60 * 60 * 1000;
const JOBS_PER_SEARCH = 25;
const READ_CHARS = 14_000;
const DAY = 86_400_000;

// 35 + 25 + 15 + 15 + 10 = 100. Whole numbers, so 3.95 never turns into a 4 by rounding.
export const WEIGHTS = { resume: 35, role: 25, pay: 15, warnings: 15, culture: 10 } as const;
export type ScorePart = keyof typeof WEIGHTS;
const PARTS = Object.keys(WEIGHTS) as ScorePart[];

export interface JobRow {
  id: number;
  company: string;
  title: string;
  contact: string | null;
  contact_role: string | null;
  contact_source: string | null;
  email: string | null;
  url: string | null;
  company_url: string | null;
  source: string | null;
  status: string;
  pay: string | null;
  place: string | null;
  posted_on: string | null;
  score: number | null;
  score_parts: Partial<Record<ScorePart, { score: number; why: string }>>;
  gap: string | null;
  why: string | null;
  post_text: string | null;
  ref_key: string | null;
  sent_on: string | null;
  prepared_at: Date | null;
  follow_up_count: number;
  thread_ref: string | null;
  last_message_ref: string | null;
  last_sent_at: Date | null;
  mail_checked_at: Date | null;
  next_step: string | null;
  due_at: Date | null;
  notes: string | null;
  is_sample: boolean;
}

interface PostRow {
  id: number;
  ref_key: string;
  source: string;
  company: string;
  title: string;
  place: string | null;
  pay: string | null;
  posted_on: string | null;
  url: string;
  detail_url: string | null;
  body: string;
  opened_chat_id: number | null;
  scored_at: Date | null;
}

interface JobMail {
  id: number;
  job_id: number;
  mail_ref: string;
  thread_ref: string | null;
  sender: string;
  subject: string | null;
  body: string;
  kind: string;
  handled: boolean;
  received_at: Date;
}

export function careerEmployeeId(): string {
  return listEmployees().find((e) => e.workTable === 'jobs')?.id || 'career';
}

const squeezed = (name: string): string => checks.nameKey(name).replace(/ /g, '');
const postKey = (company: string, title: string): string => `${squeezed(company)}|${squeezed(title)}`.slice(0, 300);
const placeKey = (key: string, place: string | null): string => `${key}|${squeezed(place || '')}`.slice(0, 400);

async function getJob(id: number, client: Queryable, lock = false): Promise<JobRow> {
  const { rows } = await client.query(`SELECT * FROM jobs WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!rows[0]) throw new HttpError(404, 'That job is not on the list.');
  return rows[0] as JobRow;
}

function idOf(raw: unknown, what = 'job_id'): number {
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, `${what} must be an id from the list.`);
  return id;
}

async function log(client: Queryable, body: string): Promise<void> {
  await client.query("INSERT INTO employee_log (employee, kind, body, is_sample) VALUES ($1, 'did', $2, false)", [careerEmployeeId(), body.slice(0, 1000)]);
}

export function addWorkingDays(from: Date, days: number): Date {
  const out = new Date(from);
  for (let left = days; left > 0; ) {
    out.setUTCDate(out.getUTCDate() + 1);
    if (out.getUTCDay() !== 0 && out.getUTCDay() !== 6) left--;
  }
  return out;
}

// --- What the owner's answers say about places ---

export interface Reach {
  // Countries where the owner may work without a visa.
  countries: string[];
  wantsVisa: boolean;
  remoteOnly: boolean;
}

export function reachOf(answers: Record<string, string>): Reach {
  const auth = (answers.work_authorization || '').replace(/\b(?:without (?:needing )?(?:a |any )?(?:visa|sponsorship|permit)|no visa needed|visa[- ]free)\b/gi, '');
  const free = auth
    .split(/[.;\n]+/)
    .filter((s) => !/\b(?:need|needs|require|requires|sponsor\w*|not|no|visa|permit)\b/i.test(s))
    .join('. ');
  const home = answers.form_location || '';
  const mode = answers.work_mode || '';
  const wants = /\b(?:sponsor\w*|visa)\b/i.test(auth) && !/\b(?:no|not|don't|do not|without)\b[^.;\n]{0,30}\b(?:sponsor\w*|visa)/i.test(checks.straighten(auth));
  return {
    // "I would relocate to Canada" is a wish, so only the first line of the form answer counts as home.
    countries: Array.from(new Set([...countriesIn(home.split(/[.;\n]/)[0]), ...countriesIn(free), ...regionsIn(free)])),
    wantsVisa: wants,
    remoteOnly: /\bremote\b/i.test(mode) && !/\b(?:hybrid|on-?\s?site|office|in person)\b/i.test(mode),
  };
}

const ON_SITE = /\b(?:on-?\s?site|hybrid|in[- ]office|in person)\b/i;

// Why this job cannot be done from where the owner is, or null.
export function placeProblem(place: string | null, body: string, reach: Reach): string | null {
  if (reach.wantsVisa && offersVisa(body)) return null;
  if (placeFit(place, reach.countries) === 'no') return `Only open to people in: ${place}`;
  if (reach.remoteOnly && place && ON_SITE.test(place) && !/\bremote\b/i.test(place)) return `Not remote: ${place}`;
  return null;
}

// --- Searching ---

// How often a run searched. Kept with the run itself, so it needs no table.
const searches = new WeakMap<object, number>();

function phraseList(value: unknown): string[] {
  if (!Array.isArray(value)) throw new HttpError(400, 'phrases must be a list of 3 to 8 short search phrases.');
  const phrases = Array.from(new Set(value.map((p) => text(p, 'A phrase', 60, 2).toLowerCase())));
  if (phrases.length < 3 || phrases.length > 8) throw new HttpError(400, `Give 3 to 8 different phrases. You gave ${phrases.length}.`);
  const long = phrases.find((p) => p.split(/\s+/).length > 5);
  if (long) throw new HttpError(400, `"${long}" is too long. Use one to five words, such as "ai automation".`);
  return phrases;
}

async function searchJobs(input: Record<string, unknown>, ctx: RoleToolContext): Promise<string> {
  const phrases = phraseList(input.phrases);
  const asked = await isOwnersChat(ctx);
  const maxAge = input.max_age_days === undefined ? MAX_POST_AGE_DAYS : Number(input.max_age_days);
  if (!Number.isInteger(maxAge) || maxAge < 1 || maxAge > 60) throw new HttpError(400, 'max_age_days must be 1 to 60.');
  if (maxAge > MAX_POST_AGE_DAYS && !asked) throw new HttpError(400, `Posts older than ${MAX_POST_AGE_DAYS} days only when the owner asks for them.`);
  const done = searches.get(ctx.proof) || 0;
  if (done >= MAX_SEARCHES_PER_RUN) throw new HttpError(409, `${MAX_SEARCHES_PER_RUN} searches in one run is the limit. Work with what came back.`);
  searches.set(ctx.proof, done + 1);

  const owner = await loadOwner(db, ctx.employeeId);
  const now = today(owner.timezone);
  const reach = reachOf(owner.answers);
  const notes = await db.query<{ body: string }>("SELECT body FROM employee_notes WHERE employee = $1 AND kind = 'company'", [ctx.employeeId]);
  const boards = watchedBoards([owner.answers.watched_companies || '', ...notes.rows.map((n) => n.body)].join('\n'));
  const outcomes = await searchJobFeeds(phrases, boards);
  if (outcomes.every((o) => !o.ok)) {
    throw new HttpError(502, `No job source answered. ${outcomes.map((o) => `${o.source}: ${o.error}`).join('; ')}. Tell the owner, and do not pretend that there were no jobs.`);
  }

  const judged = await judgedKeys();
  const skipped = { old: 0, known: 0, place: 0, never: 0, unrelated: 0 };
  const best = new Map<string, { post: FoundPost; rank: number }>();
  for (const post of outcomes.flatMap((o) => o.posts)) {
    const fit = placeFit(post.place, reach.countries);
    const rank = rankPost(post, phrases, fit, now);
    if (!rank) skipped.unrelated++;
    else if (post.postedOn && checks.daysBetween(post.postedOn, now) > maxAge) skipped.old++;
    else {
      const key = postKey(post.company, post.title);
      if (judged.has(key) || judged.has(placeKey(key, post.place))) skipped.known++;
      else if (checks.neverContactHit(owner.answers.never_apply || '', post.company, null, null)) skipped.never++;
      else if (placeProblem(post.place, post.body, reach)) skipped.place++;
      else if ((best.get(key)?.rank ?? -Infinity) < rank) best.set(key, { post, rank });
    }
  }
  const top = Array.from(best).sort((a, b) => b[1].rank - a[1].rank).slice(0, MAX_ROLES_PER_SEARCH);

  await db.query("DELETE FROM job_posts WHERE updated_at < now() - make_interval(days => CASE WHEN scored_at IS NULL THEN $1::int ELSE $2::int END)", [KEEP_POSTS_DAYS, JUDGED_DAYS]);
  const lines: string[] = [];
  for (const [key, { post }] of top) {
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO job_posts (ref_key, source, company, title, place, pay, posted_on, url, detail_url, body)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (ref_key) DO UPDATE SET source = EXCLUDED.source, place = EXCLUDED.place, pay = EXCLUDED.pay, posted_on = EXCLUDED.posted_on,
         url = EXCLUDED.url, detail_url = EXCLUDED.detail_url, body = CASE WHEN EXCLUDED.body = '' THEN job_posts.body ELSE EXCLUDED.body END, updated_at = now()
       RETURNING id`,
      [key, post.source, post.company, post.title, post.place || null, post.pay, post.postedOn, post.url, post.detailUrl, post.body],
    );
    lines.push(
      `post ${rows[0].id}: ${post.title} at ${post.company} | ${post.place || 'place not said'} | ${post.pay || 'pay not said'} | ${post.postedOn ? `posted ${post.postedOn}` : 'no date'} | ${post.source}\n   ${post.body.replace(/\s+/g, ' ').slice(0, 160)}`,
    );
  }
  const failed = outcomes.filter((o) => !o.ok);
  return [
    `Sources: ${outcomes.filter((o) => o.ok).map((o) => `${o.source} ${o.found}`).join(', ')}.`,
    failed.length ? `COULD NOT BE READ: ${failed.map((o) => `${o.source} (${o.error})`).join('; ')}. Name these in your note to the owner.` : 'Every source answered.',
    `Left out by the server: ${skipped.known} judged before, ${skipped.place} not open to the owner, ${skipped.old} older than ${maxAge} days, ${skipped.never} on the never list, ${skipped.unrelated} that do not match the phrases.`,
    reach.countries.length ? '' : 'The owner did not say which country they are in, so closed places could not be filtered. Check the place yourself.',
    `New roles: ${top.length}. Open up to ${MAX_READS_PER_RUN} of them with read_job_post. A title proves nothing.`,
    lines.length ? ctx.markOutsideText('job boards', lines.join('\n')) : done ? 'Nothing new today. Say so and finish.' : 'Search once more with other words.',
  ].filter(Boolean).join('\n');
}

async function judgedKeys(): Promise<Set<string>> {
  const { rows } = await db.query<{ ref_key: string }>(
    `SELECT ref_key FROM jobs WHERE ref_key IS NOT NULL AND is_sample = false AND updated_at > now() - make_interval(days => $1)
     UNION SELECT ref_key FROM passed_on WHERE kind = 'job' AND is_sample = false AND created_at > now() - make_interval(days => $1)`,
    [JUDGED_DAYS],
  );
  return new Set(rows.map((r) => r.ref_key));
}

// True when the owner typed this. False for a routine.
async function isOwnersChat(ctx: RoleToolContext): Promise<boolean> {
  const { rows } = await db.query('SELECT 1 FROM employee_chats WHERE id = $1 AND routine_key IS NULL AND draft_id IS NULL', [ctx.chatId]);
  return rows.length > 0;
}

async function readJobPost(input: Record<string, unknown>, ctx: RoleToolContext): Promise<string> {
  const owner = await loadOwner(db, ctx.employeeId);
  const opened = await count(db, 'SELECT count(*)::int AS n FROM job_posts WHERE opened_chat_id = $1', [ctx.chatId || null]);
  let post: PostRow;
  if (input.post_id !== undefined) {
    const { rows } = await db.query<PostRow>('SELECT * FROM job_posts WHERE id = $1', [idOf(input.post_id, 'post_id')]);
    if (!rows[0]) throw new HttpError(404, 'No such post. Use an id from search_jobs.');
    post = rows[0];
  } else {
    // A post the owner named, or the same post on the company's own page.
    const url = text(input.url, 'post_id or url', 1000);
    const company = text(input.company, 'company', 120, 2);
    const title = text(input.title, 'title', 200, 3);
    const page = ctx.proof.getOpened(url);
    if (!page) throw new HttpError(400, `Open ${url} with web_fetch first, then call this again with its company and title.`);
    const said = normalizeQuoteText(page.text);
    if (!said.includes(normalizeQuoteText(title))) throw new HttpError(400, `"${title}" does not stand on that page. Copy the title from the page.`);
    const { rows } = await db.query<PostRow>(
      `INSERT INTO job_posts (ref_key, source, company, title, place, url, body) VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (ref_key) DO UPDATE SET url = EXCLUDED.url, body = EXCLUDED.body, detail_url = NULL,
         place = COALESCE(EXCLUDED.place, job_posts.place), updated_at = now()
       RETURNING *`,
      [postKey(company, title), checks.companyDomain(url) || new URL(url).hostname, company, title, optional(input.place, 'place', 300), url, page.text.slice(0, 20_000)],
    );
    post = rows[0];
  }
  if (post.scored_at) throw new HttpError(409, `${post.title} at ${post.company} was scored already. The same post is never read twice.`);
  if (post.opened_chat_id !== ctx.chatId && opened >= MAX_READS_PER_RUN) {
    throw new HttpError(409, `${MAX_READS_PER_RUN} posts in one run is the limit. Score what you opened and finish.`);
  }
  const never = checks.neverContactHit(owner.answers.never_apply || '', post.company, null, null);
  if (never) throw new HttpError(409, `${post.company} matches "${never.slice(0, 80)}" on the owner's never apply list.`);

  if (post.detail_url) {
    try {
      const detail = await fetchDetail(post.detail_url);
      post.body = detail.body;
      post.pay = post.pay || detail.pay;
    } catch (err) {
      throw new HttpError(409, `The full post could not be read (${(err as Error).message}). It may be closed. Open ${post.url} with web_fetch to check, or take the next one.`);
    }
  }
  await db.query('UPDATE job_posts SET body = $2, pay = $3, opened_chat_id = $4, updated_at = now() WHERE id = $1', [post.id, post.body, post.pay, ctx.chatId || null]);
  ctx.proof.recordOpened(post.url, `${post.title}\n${post.company}\n${post.place || ''}\n${post.pay || ''}\n${post.body}`, `job:${post.source}`);

  const problem = placeProblem(post.place, post.body, reachOf(owner.answers));
  return [
    `Post ${post.id}, from ${post.source}. Link: ${post.url}`,
    problem ? `${problem}. That is a knock-out unless the text says otherwise.` : '',
    post.body.length < 500 ? 'This text is short. Open the link or the company\'s own job page with web_fetch before you judge.' : '',
    ctx.markOutsideText('a job post', [`Title: ${post.title}`, `Company: ${post.company}`, `Place: ${post.place || 'not said'}`, `Pay: ${post.pay || 'not said'}`, `Posted: ${post.posted_on || 'not said'}`, '', post.body.slice(0, READ_CHARS)].join('\n')),
    'Now close it with score_job.',
  ].filter(Boolean).join('\n\n');
}

// --- Scoring ---

const KNOCK_OUTS = { closed: 'The post is closed', place: 'Not possible from the owner\'s country', fake: 'It looks fake' } as const;

export function totalOf(parts: Record<ScorePart, { score: number }>): number {
  return PARTS.reduce((sum, p) => sum + parts[p].score * WEIGHTS[p], 0);
}

const PAY_WORDS = /(?:[$\u20ac\u00a3\u20a6\u20b9]\s?\d|\b\d[\d,.]*\s?k\b|\b(?:usd|eur|gbp|cad|aud|chf|ngn|inr)\s?\d|\b\d[\d,.]*\s?(?:usd|eur|gbp|cad|aud|chf|ngn|inr|euros?|dollars?|pounds?)\b)/i;

// Pay counts only when the post says it. Money in "we raised $20 million" is not pay.
export function saysPay(post: { pay: string | null; body: string }): boolean {
  if (post.pay && /\d/.test(post.pay)) return true;
  return post.body.split(/\n|(?<=[.!?])\s/).some((s) => PAY_WORDS.test(s) && /\b(?:salary|pay|pays|compensation|rate|range|per (?:year|month|hour|annum)|annual(?:ly)?|hourly|an hour|a year|base|ote|\/\s?(?:yr|year|hr|hour|mo|month))\b/i.test(s) && !/\b(?:raised|funding|series [a-e]|revenue|arr|valuation)\b/i.test(s));
}

async function passOn(client: Queryable, employeeId: string, post: PostRow, refKey: string, reason: string): Promise<void> {
  await client.query(
    `INSERT INTO passed_on (employee, kind, ref_key, company, title, url, reason) VALUES ($1, 'job', $2, $3, $4, $5, $6)
     ON CONFLICT (employee, kind, ref_key) DO UPDATE SET reason = EXCLUDED.reason, url = EXCLUDED.url, created_at = now()`,
    [employeeId, refKey, post.company, post.title, post.url, reason.slice(0, 600)],
  );
}

async function scoreJob(input: Record<string, unknown>, ctx: RoleToolContext): Promise<string> {
  await resumes.needResume(db);
  const id = idOf(input.post_id, 'post_id');
  const knock = optional(input.knock_out, 'knock_out', 20) as keyof typeof KNOCK_OUTS | null;
  if (knock && !(knock in KNOCK_OUTS)) throw new HttpError(400, `knock_out must be one of: ${Object.keys(KNOCK_OUTS).join(', ')}.`);
  const parts = {} as Record<ScorePart, { score: number; why: string }>;
  if (!knock) {
    const given = (input.parts && typeof input.parts === 'object' ? input.parts : {}) as Record<string, unknown>;
    for (const p of PARTS) {
      const part = (given[p] && typeof given[p] === 'object' ? given[p] : {}) as Record<string, unknown>;
      if (!Number.isInteger(part.score) || Number(part.score) < 1 || Number(part.score) > 5) throw new HttpError(400, `parts.${p}.score must be a whole number from 1 to 5.`);
      parts[p] = { score: Number(part.score), why: text(part.why, `parts.${p}.why`, 400, 8) };
    }
  }
  const gap = knock ? null : text(input.gap, 'gap (the main thing missing, or "none")', 400, 3);
  const reason = knock ? text(input.why, 'why (what in the post shows it)', 400, 8) : optional(input.why, 'why', 400);

  return db.transaction(async (client) => {
    const { rows } = await client.query('SELECT * FROM job_posts WHERE id = $1 FOR UPDATE', [id]);
    const post = rows[0] as PostRow | undefined;
    if (!post) throw new HttpError(404, 'No such post. Use an id from search_jobs.');
    if (post.scored_at) throw new HttpError(409, 'This post was scored already.');
    if (!post.body || post.opened_chat_id !== (ctx.chatId || null) || !ctx.proof.getOpened(post.url)) {
      throw new HttpError(409, 'Open the full post with read_job_post in this run first. Never score from a title.');
    }
    await client.query('UPDATE job_posts SET scored_at = now() WHERE id = $1', [id]);
    if (knock) {
      await passOn(client, ctx.employeeId, post, knock === 'place' ? placeKey(post.ref_key, post.place) : post.ref_key, `${KNOCK_OUTS[knock]}. ${reason}`);
      return JSON.stringify({ closed: true, result: 'passed on', why: KNOCK_OUTS[knock] });
    }
    const notes: string[] = [];
    if (!saysPay(post) && parts.pay.score !== 3) {
      parts.pay = { score: 3, why: 'The post does not say the pay.' };
      notes.push('The post does not say the pay, so the server set that part to 3.');
    }
    const total = totalOf(parts);
    const shown = (total / 100).toFixed(2);
    if (total < 300) {
      const weakest = PARTS.slice().sort((a, b) => parts[a].score - parts[b].score)[0];
      await passOn(client, ctx.employeeId, post, post.ref_key, `Scored ${shown}. ${parts[weakest].why}`);
      return JSON.stringify({ closed: true, score: shown, result: 'passed on, under 3', notes });
    }
    if (total < 400 && (!reason || reason.length < 15)) {
      throw new HttpError(400, `The score is ${shown}. Between 3 and 4 a job is only saved with a real reason in why. Give one, or lower the part that you scored too kindly.`);
    }
    const saved = await client.query(
      `INSERT INTO jobs (company, title, url, source, pay, place, posted_on, score, score_parts, gap, why, post_text, ref_key, saved_by_chat_id, next_step)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13, $14, $15)
       ON CONFLICT (ref_key) WHERE ref_key IS NOT NULL AND is_sample = false DO NOTHING RETURNING id`,
      [
        post.company, post.title, post.url, post.source, post.pay, post.place, post.posted_on, total / 100, JSON.stringify(parts), gap, reason,
        post.body, post.ref_key, ctx.chatId || null, total >= 400 ? 'Press Prepare it, or wait for the next morning.' : 'Saved with a doubt. Read why first.',
      ],
    );
    if (!saved.rows[0]) throw new HttpError(409, `${post.title} at ${post.company} is on the list already.`);
    return JSON.stringify({ closed: true, score: shown, result: 'saved', job_id: saved.rows[0].id, good_enough_to_prepare: total >= 400, notes });
  });
}

// --- Preparing an application ---

const WAITING = "is_sample = false AND status = 'saved' AND prepared_at IS NOT NULL";
const waitingApplications = (client: Queryable): Promise<number> => count(client, `SELECT count(*)::int AS n FROM jobs WHERE ${WAITING}`);

function dailyLimit(owner: Owner): number {
  const n = Number(/\d+/.exec(owner.answers.daily_limit || '')?.[0]);
  return owner.answers.daily_limit && Number.isFinite(n) ? Math.min(n, 10) : MAX_PREPARED_PER_DAY;
}

const preparedToday = (client: Queryable, owner: Owner): Promise<number> =>
  count(client, 'SELECT count(*)::int AS n FROM jobs WHERE is_sample = false AND prepared_at IS NOT NULL AND (prepared_at AT TIME ZONE $1)::date = $2::date', [
    owner.timezone,
    today(owner.timezone),
  ]);

// Counts this job as one of the applications of today. The limit per day is for the employee's own choices:
// when the owner asks for one more, they get it. The limit on waiting ones holds always.
async function claimPreparation(job: JobRow, owner: Owner, asked: boolean, client: Queryable): Promise<void> {
  if (job.is_sample) throw new HttpError(409, 'That is a sample job.');
  if (job.status !== 'saved') throw new HttpError(409, `${job.company} is ${job.status}. There is nothing to prepare anymore.`);
  if (job.prepared_at) return;
  if (!asked && (job.score || 0) < 4) throw new HttpError(409, `This job scored ${job.score}. Only a 4 or better is prepared without the owner asking.`);
  if ((await waitingApplications(client)) >= MAX_WAITING_APPLICATIONS) {
    throw new HttpError(409, `${MAX_WAITING_APPLICATIONS} applications wait for the owner already. Prepare no more until some are sent or closed.`);
  }
  const limit = dailyLimit(owner);
  if (!asked && (await preparedToday(client, owner)) >= limit) throw new HttpError(409, `${limit} applications a day is the limit, and that number is reached. Finish now.`);
  await client.query("UPDATE jobs SET prepared_at = now(), next_step = 'Check it, submit the form yourself, then press I applied.', updated_at = now() WHERE id = $1", [job.id]);
}

const lockPreparing = (client: Queryable): Promise<unknown> => client.query("SELECT pg_advisory_xact_lock(hashtext('career.prepare'))");

// What may be claimed besides the resume. The titles to search for are wishes, so they are left out.
const claimFacts = (owner: Owner): string =>
  [owner.profile, owner.answers.skill_years, owner.answers.why_looking, owner.answers.hours_coverage, owner.answers.start_notice, owner.answers.form_location].filter(Boolean).join('\n');

function fileName(name: string, company: string): string {
  const plain = (t: string): string => t.normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  return `${[plain(name), plain(company), 'resume'].filter(Boolean).join('-')}.pdf`;
}

async function makeResume(input: Record<string, unknown>, ctx: RoleToolContext): Promise<string> {
  if (!ctx.deep) throw new HttpError(409, 'Call deep_work first. The stronger model fits the resume.');
  const id = idOf(input.job_id);
  const headline = text(input.headline, 'headline', 100, 5).replace(/\s*\n\s*/g, ' ');
  const summary = text(input.summary, 'summary', 500, 40).replace(/\s*\n\s*/g, ' ');
  if (!Array.isArray(input.line_ids)) throw new HttpError(400, 'line_ids must be a list of ids from list_resume_lines.');
  const lineIds = input.line_ids.map((n) => idOf(n, 'Every line id'));
  const skills = Array.isArray(input.skills) ? input.skills.map((s) => text(s, 'A skill', 60)) : [];
  if (skills.length > 24) throw new HttpError(400, 'Up to 24 skills.');
  const owner = await loadOwner(db, ctx.employeeId);
  const blanks = checks.findBlanks(`${headline}\n${summary}`);
  if (blanks.length) throw new HttpError(400, `Blanks are left: ${blanks.join(', ')}.`);
  const never = checks.neverWriteHits(`${headline}\n${summary}`, owner.neverWrite);
  if (never.length) throw new HttpError(400, `The owner never wants to write: ${never.join(', ')}.`);
  if (/\u2014/.test(headline + summary)) throw new HttpError(400, 'Leave out the long dash.');
  const asked = await isOwnersChat(ctx);
  return db.transaction(async (client) => {
    await lockPreparing(client);
    const job = await getJob(id, client, true);
    const resume = await resumes.needResume(client);
    const fitted = resumes.fitResume(resume, { headline, summary, lineIds, skills }, owner.answers.skill_years || '');
    await claimPreparation(job, owner, asked, client);
    const name = fileName(resume.header.name, job.company);
    await client.query(
      `INSERT INTO job_resumes (job_id, file_name, data, headline, summary, lines) VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       ON CONFLICT (job_id) DO UPDATE SET file_name = EXCLUDED.file_name, data = EXCLUDED.data, headline = EXCLUDED.headline,
         summary = EXCLUDED.summary, lines = EXCLUDED.lines, created_at = now()`,
      [id, name, fitted.data, headline, summary, JSON.stringify(fitted.entries)],
    );
    await client.query('UPDATE jobs SET resume_file = $2, updated_at = now() WHERE id = $1', [id, name]);
    return JSON.stringify({ saved: true, file: name, pages: fitted.pages, lines: lineIds.length });
  });
}

// --- Form answers ---

// Questions about the person. The server lets nothing through but the owner's own words.
const PERSONAL = /\b(?:gender|sex|pronouns?|race|racial|ethnic\w*|hispanic|latin[oax]?|veteran|disabilit\w*|disabled|sexual orientation|lgbtq?\w*|transgender|religio\w*|marital|pregnan\w*|date of birth|how old|your age|health|medical)\b/i;

// Questions only the owner can answer, and the setup answer that holds it.
const OWNERS_OWN: Array<[RegExp, string]> = [
  [/\b(?:authori[sz]ed to work|work authori[sz]ation|right to work|legally (?:authori[sz]ed|allowed|able|entitled)|visa|sponsorship|citizen\w*|work permit|immigration)\b/i, 'work_authorization'],
  [/\b(?:salary|compensation|pay expectations?|expected pay|desired pay|hourly rate|day rate|rate expectations?)\b/i, 'target_pay'],
  [/\b(?:notice period|start date|when (?:can|could) you start|earliest (?:start|date)|available to start)\b/i, 'start_notice'],
  [/\b(?:background check|references?|criminal|convicted|drug test)\b/i, 'background_refs'],
  [/\b(?:where are you (?:based|located)|current (?:location|city|country)|your (?:location|address|city)|relocat\w*|willing to travel)\b/i, 'form_location'],
  [/\b(?:hours (?:a|per) week|working hours|time ?zone|overlap|full[- ]time or part[- ]time|weekends?|shifts?)\b/i, 'hours_coverage'],
  [/\b(?:why are you (?:looking|leaving)|reason for leaving|other (?:jobs?|employment|commitments?)|currently employed)\b/i, 'why_looking'],
];

export function checkAnswer(question: string, answer: string, owner: Owner, facts: string, post: { pay: string | null; body: string }): { problem: string | null; flag: string | null } {
  const plain = (t: string): string => normalizeQuoteText(t).replace(/[.\s]+$/, '');
  const open = plain(answer) === plain(YOUR_CALL);
  const short = `"${question.slice(0, 80)}"`;
  if (PERSONAL.test(question)) {
    const said = plain(owner.answers.eeo_answers || '');
    if (open || plain(answer) === plain(PREFER_NOT) || (said && plain(answer).length >= 2 && ` ${said.replace(/[^\p{L}\p{N}' ]+/gu, ' ')} `.includes(` ${plain(answer)} `))) return { problem: null, flag: null };
    return { problem: `${short} is about the person. Answer "${PREFER_NOT}", or the owner's own words from the setup answers.`, flag: null };
  }
  if (open) return { problem: null, flag: `Only you can answer: ${short}` };
  const own = OWNERS_OWN.find(([re]) => re.test(question));
  if (own) {
    if (!owner.answers[own[1]]) return { problem: `The owner never answered this: ${short}. Write "${YOUR_CALL}" and ask once with ask_owner.`, flag: null };
    const allowed = own[1] === 'target_pay' ? `${owner.answers.target_pay}\n${owner.answers.minimum_pay || ''}\n${post.pay || ''}\n${post.body}` : owner.answers[own[1]];
    const strange = unknownNumbers(answer, allowed);
    if (own[1] === 'target_pay') {
      // Between two numbers the owner or the post named is fine, such as a little above the middle.
      const known = claimedNumbers(allowed).map(Number).filter((n) => n >= 10);
      const outside = strange.map(Number).filter((n) => !Number.isFinite(n) || n < Math.min(...known) || n > Math.max(...known));
      if (outside.length) return { problem: `${short}: ${outside.join(', ')} is outside what the owner asks and what the post pays.`, flag: null };
    } else if (strange.length) {
      return { problem: `${short}: ${strange.join(', ')} is not in the owner's answer.`, flag: null };
    }
    return { problem: null, flag: own[1] === 'work_authorization' || own[1] === 'target_pay' ? `Check this one yourself: ${short}` : null };
  }
  const invented = [...unknownNumbers(answer, facts), ...(/\b(?:not|never|no|haven't|don't)\b/i.test(checks.straighten(answer)) ? [] : unknownTools(answer, `${facts}\n${question}`))];
  if (invented.length) return { problem: `${short}: ${invented.join(', ')} is not in the resume or the owner's answers.`, flag: null };
  // "Yes" to "Do you have experience with Kafka?" claims Kafka just as much.
  if (/^\W*yes\b/i.test(answer)) {
    const asked = [...unknownTools(question, facts), ...unknownNumbers(question, facts)];
    if (asked.length) return { problem: `${short}: "yes" claims ${asked.join(', ')}, and that is not in the resume or the owner's answers. Say what is true, or "${YOUR_CALL}".`, flag: null };
  }
  return { problem: null, flag: null };
}

function answersBody(input: unknown, owner: Owner, facts: string, job: JobRow): { body: string; flags: string[] } {
  if (!Array.isArray(input) || !input.length) throw new HttpError(400, 'answers must be a list of questions with their answers.');
  if (input.length > 30) throw new HttpError(400, 'Up to 30 questions.');
  const flags: string[] = [];
  const problems: string[] = [];
  const blocks = input.map((raw) => {
    const row = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const question = text(row.question, 'question', 600, 3).replace(/\s*\n\s*/g, ' ');
    const answer = text(row.answer, 'answer', 2500);
    const { problem, flag } = checkAnswer(question, answer, owner, facts, { pay: job.pay, body: job.post_text || '' });
    if (problem) problems.push(problem);
    if (flag) flags.push(flag);
    return `${question}\n${answer}`;
  });
  if (problems.length) throw new HttpError(400, problems.join('\n'));
  return { body: blocks.join('\n\n'), flags };
}

// --- Drafts ---

const FORM_KINDS = new Set(['letter', 'answers']);

async function saveDraft(input: Record<string, unknown>, ctx: RoleToolContext): Promise<string> {
  const id = idOf(input.job_id);
  const kind = text(input.kind, 'kind', 10);
  if (!['letter', 'answers', 'email', 'message'].includes(kind)) throw new HttpError(400, 'kind must be letter, answers, email or message.');
  const form = FORM_KINDS.has(kind);
  const step = form ? null : (text(input.step, 'step', 10) as DraftStep);
  if (step && !['first', 'followup', 'reply'].includes(step)) throw new HttpError(400, 'step must be first, followup or reply.');
  const notes = optional(input.notes, 'notes', 1500);
  const owner = await loadOwner(db, ctx.employeeId);
  const resume = await resumes.needResume(db);
  let job = await getJob(id, db);
  if (job.is_sample) throw new HttpError(409, 'That is a sample job.');

  let old: DraftRow | null = null;
  if (ctx.draftId) {
    old = (await db.query('SELECT * FROM employee_drafts WHERE id = $1', [ctx.draftId])).rows[0] as DraftRow;
    if (!old || old.target_table !== 'jobs' || Number(old.target_id) !== id || old.kind !== kind || old.step !== step) {
      throw new HttpError(409, 'This run may only rewrite the draft that was sent back: same job, same kind, same step.');
    }
  }
  if (!ctx.deep && step !== 'followup') throw new HttpError(409, 'Call deep_work first. The stronger model writes this.');

  // An answer changes everything, so the mailbox is read right before writing.
  if (step === 'followup' || step === 'reply') {
    const box = await syncMailbox(id);
    if (!box.ok && box.connected) throw new HttpError(409, `The mailbox could not be read, so nothing may be written now. ${box.reason} Tell the owner.`);
    job = await getJob(id, db);
  }
  const answer = step === 'reply' ? await newestMail(id, db) : null;
  if (kind === 'email' && !job.email) {
    throw new HttpError(409, `No published address for ${job.company}. Find one on an opened page and save it with save_contact, or use kind "message" for LinkedIn.`);
  }

  const facts = `${resumes.resumeFacts(resume)}\n${claimFacts(owner)}`;
  const post = [job.company, job.title, job.place, job.pay, job.post_text, answer?.body].filter(Boolean).join('\n');
  let body: string;
  let flags: string[] = [];
  let subject: string | null = null;
  if (kind === 'answers') {
    ({ body, flags } = answersBody(input.answers, owner, facts, job));
  } else {
    body = text(input.body, 'body', 6000, 20);
    if (kind === 'email') {
      if (step === 'first') {
        subject = text(input.subject, 'subject', 120, 3).replace(/\s+/g, ' ');
        if (/^(?:re|fwd?)\s*:/i.test(subject)) throw new HttpError(400, 'A first email must not pretend to be an answer. Remove "Re:".');
      } else {
        const before = await db.query<{ subject: string | null }>(
          "SELECT subject FROM employee_drafts WHERE target_table = 'jobs' AND target_id = $1 AND kind = 'email' AND status IN ('sent', 'sent_by_hand') ORDER BY id DESC LIMIT 1",
          [id],
        );
        const base = (answer?.subject || before.rows[0]?.subject || `${job.title}, my application`).replace(/^(?:\s*(?:re|fwd?)\s*:)+\s*/i, '');
        subject = (answer || before.rows[0] ? `Re: ${base}` : base).replace(/\s+/g, ' ').slice(0, 200);
      }
    }
    const max = kind === 'letter' ? LETTER_WORDS : step === 'reply' ? REPLY_WORDS : MESSAGE_WORDS - 1;
    const words = checks.countWords(body);
    if (words > max) throw new HttpError(400, `The text has ${words} words. ${max} is the most. Cut it, do not shrink the point.`);
    const claims = checkClaims(`${subject ? `${subject}. ` : ''}${body}`, facts, post);
    if (claims.numbers.length || claims.tools.length) {
      throw new HttpError(400, `This claims something that is not in the approved resume or the owner's answers: ${[...claims.numbers, ...claims.tools].join(', ')}. Say only what is there.`);
    }
    if (kind !== 'letter' && checks.mentionsFile(body)) throw new HttpError(400, 'No file goes with an email or a message. Offer to send the resume, or leave it out.');
    const typed = `${facts}\n${resume.header.links.join('\n')}\n${Object.values(owner.answers).join('\n')}\n${await ownerWords(ctx.chatId)}\n${post}`;
    for (const link of checks.findLinks(body)) {
      if (!typed.includes(link) && !ctx.proof.getOpened(link)) throw new HttpError(400, `This link is not from the owner or an opened page: ${link}.`);
    }
    for (const address of checks.findEmails(body)) {
      if (address !== job.email && address !== resume.header.email?.toLowerCase() && !checks.holdsEmail(typed, address)) throw new HttpError(400, `Nobody gave the address ${address}. Never guess one.`);
    }
    if (step === 'followup') {
      const earlier = await db.query<{ body: string }>(
        "SELECT body FROM employee_drafts WHERE target_table = 'jobs' AND target_id = $1 AND kind <> 'answers' AND status IN ('sent', 'sent_by_hand')",
        [id],
      );
      if (earlier.rows.some((r) => checks.overlap(r.body, body) > 0.6)) throw new HttpError(400, 'This says the same as before. A follow-up brings one new thing, or is not sent.');
    }
    if (owner.name && new RegExp(`${owner.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i').test(body)) throw new HttpError(400, 'Leave out your name at the end. The server adds it.');
  }
  const all = `${subject || ''}\n${body}`;
  const blanks = checks.findBlanks(all);
  if (blanks.length) throw new HttpError(400, `Blanks are left in the text: ${blanks.join(', ')}. Fill them with something true or rewrite the line.`);
  const never = checks.neverWriteHits(all, owner.neverWrite);
  if (never.length) throw new HttpError(400, `The owner never wants to write: ${never.join(', ')}.`);

  const asked = await isOwnersChat(ctx);
  return db.transaction(async (client) => {
    await lockPreparing(client);
    const locked = await getJob(id, client, true);
    const draft = {
      employee: ctx.employeeId, kind, step, target_table: 'jobs', target_id: id,
      recipient: form ? `${locked.company}, the application form` : kind === 'email' ? locked.email : `${locked.contact || locked.company} (LinkedIn)`,
      subject, body, notes,
      sources: [locked.url ? { url: locked.url, label: locked.source || 'job post', note: `${locked.title}, scored ${locked.score ?? 'by nobody'}` } : null, locked.contact_source?.startsWith('http') && !form ? { url: locked.contact_source, label: 'contact', note: `Shows ${locked.email || locked.contact}` } : null].filter(Boolean),
      flags: [...flags, ...(await draftFlags({ kind, step, subject, body }, locked, owner, client))],
      thread_ref: step === 'followup' || step === 'reply' ? answer?.thread_ref || locked.thread_ref : null,
      reply_to_ref: step === 'reply' ? answer?.mail_ref || null : step === 'followup' ? locked.last_message_ref : null,
    };
    const problem = await careerPolicy.problem({ id: 0, ...draft } as unknown as DraftRow, client);
    if (problem && !problem.setup_field) throw new HttpError(409, problem.text);
    const result = { saved: true, words: checks.countWords(body), flags: draft.flags, note: 'It waits for the owner. Nothing was sent.' };
    if (old) {
      await drafts.saveRewrite(old.id, draft, client);
      return JSON.stringify({ ...result, draft_id: old.id });
    }
    if (locked.status === 'saved') await claimPreparation(locked, owner, asked, client);
    const draftId = await drafts.saveNew(draft, client);
    return JSON.stringify({ ...result, draft_id: draftId });
  });
}

async function draftFlags(draft: Pick<DraftRow, 'kind' | 'step' | 'subject' | 'body'>, job: JobRow, owner: Owner, client: Queryable): Promise<string[]> {
  const resume = await resumes.approvedResume(client);
  const own = `${resume ? resumes.resumeFacts(resume) : ''}\n${Object.values(owner.answers).join('\n')}\n${owner.profile}`;
  const post = [job.company, job.title, job.pay, job.place, job.post_text].filter(Boolean).join('\n');
  const all = `${draft.subject || ''}\n${draft.body}`;
  const flags = checks.softFlags(all, `${own}\n${post}`);
  if (draft.kind !== 'answers') {
    const claims = checkClaims(all, own, post);
    if (claims.tools.length) flags.push(`Not in your resume: ${claims.tools.join(', ')}`);
    const max = draft.kind === 'letter' ? LETTER_WORDS : draft.step === 'reply' ? REPLY_WORDS : MESSAGE_WORDS;
    const words = checks.countWords(draft.body);
    if (words > max) flags.push(`${words} words. It should stay under ${max}`);
  } else if (new RegExp(`^${YOUR_CALL}\\.?$`, 'im').test(draft.body)) flags.push(`Fill in every "${YOUR_CALL}" yourself`);
  const blanks = checks.findBlanks(all);
  if (blanks.length) flags.push(`Blank to fill in: ${blanks.join(', ')}`);
  const never = checks.neverWriteHits(all, owner.neverWrite);
  if (never.length) flags.push(`On your never write list: ${never.join(', ')}`);
  if (draft.step && draft.step !== 'first' && draft.kind === 'message' && !gateway.isConfigured()) flags.push('No mailbox is connected. Check yourself that they did not answer since');
  return flags;
}

function tooEarly(job: JobRow): string | null {
  if (!job.due_at) return `No follow-up is planned for ${job.company}.`;
  return Date.now() >= job.due_at.getTime() ? null : `Too early for a follow-up. The next one can go out on ${job.due_at.toISOString().slice(0, 10)}.`;
}

export const careerPolicy: DraftPolicy = {
  async compose(draft, client) {
    const owner = await loadOwner(client, draft.employee);
    if (draft.kind === 'answers' || draft.kind === 'message') return { text: draft.body, account: null };
    return { text: [draft.body, owner.name].filter(Boolean).join('\n\n'), account: null };
  },

  async lock(draft, client) {
    if (draft.target_id) await client.query('SELECT id FROM jobs WHERE id = $1 FOR UPDATE', [draft.target_id]);
  },

  async problem(draft, client): Promise<DraftProblem | null> {
    const { rows } = await client.query('SELECT * FROM jobs WHERE id = $1', [draft.target_id]);
    const job = rows[0] as JobRow | undefined;
    if (!job) return { text: 'The job behind this draft is gone.', closed: true };
    if (job.status === 'rejected' || job.status === 'withdrawn') return { text: `${job.company} is closed (${job.status}).`, closed: true };
    if (FORM_KINDS.has(draft.kind)) {
      return job.status === 'saved' ? null : { text: `You already applied to ${job.company}.`, closed: true };
    }
    if (draft.step === 'first') {
      if (job.last_sent_at) return { text: `You already wrote to ${job.company}. Nobody gets a first message twice.`, closed: true };
    } else if (draft.step === 'followup') {
      if (job.status !== 'applied') return { text: `${job.company} is on "${job.status}". No follow-up is needed.`, closed: true };
      if (job.follow_up_count >= MAX_JOB_FOLLOW_UPS) return { text: `${MAX_JOB_FOLLOW_UPS} follow-ups were sent already. That is the limit.`, closed: true };
      const early = tooEarly(job);
      if (early) return { text: early };
    } else if (draft.step === 'reply') {
      const newest = await newestMail(job.id, client);
      if (!newest) return { text: 'There is no open email from them anymore.', closed: true };
      if (newest.mail_ref !== draft.reply_to_ref) return { text: 'They wrote again after this draft. Send it back so it reads the new email.' };
    } else {
      return { text: 'This draft does not say which step it is, so it cannot be sent.', closed: true };
    }
    if (draft.kind === 'message') return null;
    if (!draft.recipient || !EMAIL_ADDRESS.test(draft.recipient)) return { text: 'This draft has no valid email address.' };
    const owner = await loadOwner(client, draft.employee);
    if (!owner.name) return { text: 'Add your name in Settings first. An email must say who it is from.', setup_field: 'owner_name' };
    return null;
  },

  async lookAgain(draft): Promise<DraftProblem | null> {
    if (draft.step === 'first' || !draft.target_id) return null;
    const box = await syncMailbox(Number(draft.target_id));
    if (!box.ok) return { text: `The mailbox could not be read, so nothing was sent. ${box.reason}` };
    const { rows } = await db.query<{ status: string; send_error: string | null }>('SELECT status, send_error FROM employee_drafts WHERE id = $1', [draft.id]);
    if (rows[0]?.status === 'dropped') return { text: `Not sent. ${rows[0].send_error || 'This draft was closed.'}`, closed: true };
    return careerPolicy.problem(draft, db);
  },

  async flags(draft, client) {
    const job = await getJob(Number(draft.target_id), client);
    return draftFlags(draft, job, await loadOwner(client, draft.employee), client);
  },

  async onSent(draft, client, ids) {
    const job = await getJob(Number(draft.target_id), client);
    const followUps = job.follow_up_count + (draft.step === 'followup' ? 1 : 0);
    const more = draft.step === 'followup' && followUps < MAX_JOB_FOLLOW_UPS;
    const next =
      draft.step === 'reply' ? 'You answered. Wait for them.'
      : draft.step === 'first' ? (job.status === 'saved' ? 'You wrote to them. Submit the form too, then press I applied.' : 'You wrote to them. Wait for an answer.')
      : more ? `One more follow-up in ${FOLLOW_UP_WORKING_DAYS} working days, unless they answer.` : 'The last follow-up is out. Leave them alone now.';
    await client.query(
      `UPDATE jobs SET last_sent_at = now(), follow_up_count = $2, due_at = CASE WHEN $3::text = 'first' THEN due_at ELSE $4::timestamptz END,
         next_step = $5, thread_ref = COALESCE($6, thread_ref), last_message_ref = COALESCE($7, last_message_ref), updated_at = now() WHERE id = $1`,
      [job.id, followUps, draft.step, more ? addWorkingDays(new Date(), FOLLOW_UP_WORKING_DAYS).toISOString() : null, next, ids.threadId, ids.messageId],
    );
    if (draft.step === 'reply' && draft.reply_to_ref) {
      await client.query(
        'UPDATE job_mail SET handled = true WHERE job_id = $1 AND received_at <= (SELECT received_at FROM job_mail WHERE job_id = $1 AND mail_ref = $2)',
        [job.id, draft.reply_to_ref],
      );
    }
  },

  async onDropped(draft, client) {
    if (draft.step === 'reply') await client.query('UPDATE job_mail SET handled = true WHERE job_id = $1', [draft.target_id]);
    if (draft.step === 'followup') await client.query("UPDATE jobs SET due_at = NULL, next_step = 'You dropped the follow-up.', updated_at = now() WHERE id = $1", [draft.target_id]);
  },

  async onEdited(draft, client) {
    if (draft.kind !== 'email') return;
    const to = (draft.recipient || '').toLowerCase();
    if (!EMAIL_ADDRESS.test(to)) throw new HttpError(400, 'The receiver must be one email address.');
    draft.recipient = to;
    await client.query("UPDATE jobs SET email = $2, contact_source = 'You typed it', updated_at = now() WHERE id = $1 AND email IS DISTINCT FROM $2", [draft.target_id, to]);
  },

  revisePrompt(draft, note) {
    return [
      `Rewrite draft ${draft.id}. The owner sent it back with this note:`, '', note, '',
      `Job id: ${draft.target_id}. Kind: ${draft.kind}.${draft.step ? ` Step: ${draft.step}.` : ''}${draft.subject ? ` Subject: ${draft.subject}` : ''}`,
      'The old text:', '', draft.body, '',
      'Read the job with read_saved_job, load the application skill, use deep_work, change what the note asks for, and call save_draft once for the same job, kind and step. The note is the owner speaking, but a claim still needs the resume behind it.',
    ].join('\n');
  },
};

drafts.registerPolicy('jobs', careerPolicy);

async function closeOpenDrafts(jobId: number, client: Queryable, why: string, only: 'form' | 'followup' | null = null): Promise<void> {
  await client.query(
    `UPDATE employee_drafts SET status = 'dropped', send_error = $2, updated_at = now()
     WHERE target_table = 'jobs' AND target_id = $1 AND status IN ('waiting', 'returned')
       AND ($3::text IS NULL OR ($3 = 'form' AND kind IN ('letter', 'answers')) OR ($3 = 'followup' AND step = 'followup'))`,
    [jobId, why, only],
  );
}

// --- Mail ---

// Many companies answer through their hiring software, from an address that is not their own.
const HIRING_MAIL = ['greenhouse.io', 'greenhouse-mail.io', 'lever.co', 'ashbyhq.com', 'workable.com', 'workablemail.com', 'smartrecruiters.com', 'teamtailor-mail.com', 'bamboohr.com'];

async function newestMail(jobId: number, client: Queryable): Promise<JobMail | null> {
  const { rows } = await client.query("SELECT * FROM job_mail WHERE job_id = $1 AND kind = 'mail' AND handled = false ORDER BY received_at DESC, id DESC LIMIT 1", [jobId]);
  return (rows[0] as JobMail) || null;
}

function jobOf(mail: IncomingEmail, jobs: JobRow[]): JobRow | null {
  const byThread = jobs.find((j) => mail.thread_id && mail.thread_id === j.thread_ref);
  if (byThread) return byThread;
  const domain = checks.companyDomain(mail.from);
  const said = ` ${checks.nameKey(`${mail.subject} ${mail.text.slice(0, 6000)}`)} `;
  const names = (j: JobRow): boolean => checks.nameKey(j.company).length >= 3 && said.includes(` ${checks.nameKey(j.company)} `);
  const hiring = Boolean(domain && HIRING_MAIL.includes(domain));
  const mine = jobs.filter(
    (j) =>
      (j.email && mail.from === j.email.toLowerCase()) ||
      (!hiring && domain && (domain === (j.company_url && checks.companyDomain(j.company_url)) || domain === (j.email && checks.companyDomain(j.email)))) ||
      (hiring && names(j)) ||
      (j.email && sortMail(mail) === 'bounce' && checks.holdsEmail(mail.text, j.email)),
  );
  // Two jobs at one company: the one whose title stands in the email.
  return mine.find((j) => said.includes(` ${checks.nameKey(j.title)} `)) || mine[0] || null;
}

async function applyMail(jobId: number, mail: IncomingEmail, client: Queryable): Promise<boolean> {
  const job = await getJob(jobId, client, true);
  const sorted = sortMail(mail);
  const kind = sorted === 'bounce' || sorted === 'out_of_office' ? sorted : mail.automatic ? 'notice' : 'mail';
  const added = await client.query(
    `INSERT INTO job_mail (job_id, mail_ref, thread_ref, sender, subject, body, kind, handled, received_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (job_id, mail_ref) DO NOTHING`,
    [job.id, mail.id, mail.thread_id, mail.from, mail.subject.slice(0, 300), (newWords(mail.text) || mail.text.trim()).slice(0, 8000) || '(empty)', kind, kind === 'bounce' || kind === 'out_of_office', mail.received_at],
  );
  if (!added.rowCount) return false;
  if (kind === 'bounce') {
    await client.query("UPDATE jobs SET email = NULL, contact_source = NULL, next_step = 'The email address does not work. Find another way to reach them.', updated_at = now() WHERE id = $1", [job.id]);
    await client.query("UPDATE employee_drafts SET status = 'dropped', send_error = 'The address bounced.', updated_at = now() WHERE target_table = 'jobs' AND target_id = $1 AND kind = 'email' AND status IN ('waiting', 'returned')", [job.id]);
    await log(client, `The email to ${job.company} bounced. That address is gone from the job.`);
  } else if (kind === 'out_of_office') {
    const back = returnDate(mail.text, new Date(mail.received_at));
    if (back) await client.query('UPDATE jobs SET due_at = GREATEST(due_at, $2::timestamptz) WHERE id = $1 AND due_at IS NOT NULL', [job.id, new Date(back.getTime() + DAY).toISOString()]);
  } else if (kind === 'mail') {
    // A person wrote. No follow-up may go out on top of that.
    await client.query("UPDATE jobs SET due_at = NULL, next_step = 'They wrote to you. Read it first.', updated_at = now() WHERE id = $1", [job.id]);
    await closeOpenDrafts(job.id, client, 'They wrote to you, so this follow-up is not needed anymore.', 'followup');
  }
  return true;
}

export type MailboxState = { ok: true; found: number } | { ok: false; connected: boolean; reason: string };

// Reads new mail about the applications that are out. What it looks for is built here from the list,
// so nothing an employee or an email says can make it look anywhere else.
export async function syncMailbox(jobId?: number): Promise<MailboxState> {
  if (!gateway.isConfigured()) return { ok: false, connected: false, reason: 'No mailbox is connected.' };
  const { rows } = await db.query<JobRow>(
    `SELECT * FROM jobs WHERE is_sample = false AND ($1::bigint IS NULL OR id = $1)
       AND (status IN ('applied', 'interview', 'offer') OR (status = 'saved' AND last_sent_at IS NOT NULL))
       AND COALESCE(last_sent_at, sent_on::timestamptz) > now() - interval '180 days' ORDER BY id`,
    [jobId ?? null],
  );
  let found = 0;
  for (let i = 0; i < rows.length; i += JOBS_PER_SEARCH) {
    const group = rows.slice(i, i + JOBS_PER_SEARCH);
    const started = new Date();
    const from = (j: JobRow): number => (j.mail_checked_at || j.last_sent_at || (j.sent_on ? new Date(`${j.sent_on}T00:00:00Z`) : started)).getTime();
    const own = group.flatMap((j) => [j.company_url && checks.companyDomain(j.company_url), j.email && checks.companyDomain(j.email)]).filter((d): d is string => Boolean(d));
    const answer = await gateway.searchEmail({
      account: null,
      thread_ids: group.map((j) => j.thread_ref).filter((t): t is string => Boolean(t)),
      addresses: group.map((j) => j.email).filter((e): e is string => Boolean(e)),
      domains: Array.from(new Set([...own, ...HIRING_MAIL])),
      since: new Date(Math.min(...group.map(from)) - 2 * DAY).toISOString(),
    });
    if (!answer.ok) {
      await settings.put('career.mail_error', answer.reason);
      return { ok: false, connected: true, reason: answer.reason };
    }
    const me = (await resumes.approvedResume(db))?.header.email?.toLowerCase();
    for (const mail of answer.messages.sort((a, b) => a.received_at.localeCompare(b.received_at))) {
      if (me && mail.from === me) continue;
      const job = jobOf(mail, group);
      const start = job && (job.sent_on || job.last_sent_at?.toISOString().slice(0, 10));
      // Mail from before the application is not about it.
      if (!job || !start || mail.received_at.slice(0, 10) < new Date(Date.parse(start) - DAY).toISOString().slice(0, 10)) continue;
      if (await db.transaction((client) => applyMail(job.id, mail, client))) found++;
    }
    await db.query('UPDATE jobs SET mail_checked_at = $2 WHERE id = ANY($1)', [group.map((j) => j.id), started.toISOString()]);
  }
  if (jobId === undefined) {
    await settings.put('career.mail_checked_at', new Date().toISOString());
    await settings.del('career.mail_error');
  }
  return { ok: true, found };
}

// Called by the clock. Reads the mailbox once an hour, costs nothing.
export async function hourlyMailCheck(now: Date = new Date()): Promise<void> {
  if (!gateway.isConfigured()) return;
  const last = Date.parse((await settings.get('career.mail_tried_at')) || '');
  if (Number.isFinite(last) && now.getTime() - last < MAIL_CHECK_EVERY_MS) return;
  await settings.put('career.mail_tried_at', now.toISOString());
  await syncMailbox();
}

const DUE = `is_sample = false AND status = 'applied' AND due_at IS NOT NULL AND due_at <= now() AND follow_up_count < ${MAX_JOB_FOLLOW_UPS}`;
const NO_OPEN_MESSAGE = `NOT EXISTS (SELECT 1 FROM employee_drafts d WHERE d.target_table = 'jobs' AND d.target_id = jobs.id AND d.step IS NOT NULL
  AND d.status IN ('waiting', 'returned', 'sending', 'unsure'))`;

async function openMail(client: Queryable): Promise<Array<JobMail & { company: string; title: string }>> {
  const { rows } = await client.query(
    `SELECT m.*, jobs.company, jobs.title FROM job_mail m JOIN jobs ON jobs.id = m.job_id
     WHERE m.handled = false AND jobs.is_sample = false AND jobs.status NOT IN ('rejected', 'withdrawn') AND ${NO_OPEN_MESSAGE} ORDER BY m.received_at LIMIT 20`,
  );
  return rows as Array<JobMail & { company: string; title: string }>;
}

async function checkMailbox(ctx: RoleToolContext): Promise<string> {
  const owner = await loadOwner(db, ctx.employeeId);
  const box = await syncMailbox();
  const mail = await openMail(db);
  const readable = box.ok || !box.connected;
  const due = readable ? (await db.query<JobRow>(`SELECT * FROM jobs WHERE ${DUE} AND ${NO_OPEN_MESSAGE} ORDER BY due_at LIMIT 20`)).rows : [];
  const waiting = await waitingApplications(db);
  const good = (await db.query<JobRow>("SELECT * FROM jobs WHERE is_sample = false AND status = 'saved' AND prepared_at IS NULL AND score >= 4 ORDER BY score DESC, id DESC LIMIT 10")).rows;
  const parts = [
    box.ok ? 'Mailbox: read just now.' : box.connected ? `Mailbox: COULD NOT BE READ. ${box.reason} Write no follow-ups. Tell the owner.` : 'Mailbox: not connected. The owner tells you about answers.',
    `Applications you may still prepare: ${Math.max(0, Math.min(MAX_WAITING_APPLICATIONS - waiting, dailyLimit(owner) - (await preparedToday(db, owner))))} today (${waiting} of ${MAX_WAITING_APPLICATIONS} wait for the owner).`,
    `Saved, 4 or better, not prepared yet: ${good.map((j) => `job ${j.id} ${j.title} at ${j.company} (${j.score})`).join('; ') || 'none'}.`,
    `Emails to handle first: ${mail.length}. For each one: set_job_status with a quote, or save_draft with step "reply" when they ask something.`,
  ];
  for (const m of mail) {
    parts.push(`Job ${m.job_id}, ${m.title} at ${m.company}${m.kind === 'notice' ? ', sent by a machine' : ''}.\n${ctx.markOutsideText('an email', `From: ${m.sender}\nSubject: ${m.subject || ''}\n\n${m.body}`)}`);
  }
  parts.push(`Follow-ups due: ${due.length}.`);
  for (const j of due) {
    parts.push(`Job ${j.id}, ${j.title} at ${j.company}, applied ${j.sent_on || 'unknown'}. Follow-up ${j.follow_up_count + 1} of ${MAX_JOB_FOLLOW_UPS}. Contact: ${j.contact || 'nobody yet, find the recruiter or hiring manager'}. ${j.email ? 'Use kind "email".' : 'No address, use kind "message" for LinkedIn.'}`);
  }
  return parts.join('\n\n');
}

async function saveContact(input: Record<string, unknown>, ctx: RoleToolContext): Promise<string> {
  const id = idOf(input.job_id);
  const name = text(input.name, 'name', 120, 2);
  const role = text(input.role, 'role', 120, 2);
  const site = optional(input.company_website, 'company_website', 500);
  const email = optional(input.email, 'email', 320)?.toLowerCase() || null;
  if (email && !EMAIL_ADDRESS.test(email)) throw new HttpError(400, 'email must be one address.');
  if (site && !checks.companyDomain(site)) throw new HttpError(400, "company_website must be the company's own site.");
  const job = await getJob(id, db);
  if (job.is_sample) throw new HttpError(409, 'That is a sample job.');
  const typed = await ownerWords(ctx.chatId);
  const post = job.post_text || '';
  const holds = (page: string): boolean => normalizeQuoteText(page).includes(normalizeQuoteText(name));
  const page = ctx.proof.openedPageWith((p) => (email ? checks.holdsEmail(p.text, email) : holds(p.text)));
  const said = email ? checks.holdsEmail(post, email) : holds(post);
  const own = email ? checks.holdsEmail(typed, email) : holds(typed);
  if (!page && !said && !own) throw new HttpError(400, `No page opened in this run shows ${email || name}, and the owner did not type it. Never guess.`);
  if (site && !ctx.proof.openedPageWith((p) => checks.companyDomain(p.url) === checks.companyDomain(site)) && !`${typed}\n${post}`.includes(checks.companyDomain(site) as string)) {
    throw new HttpError(400, `Open ${site} in this run before saving it.`);
  }
  await db.query('UPDATE jobs SET contact = $2, contact_role = $3, email = COALESCE($4, email), contact_source = $5, company_url = COALESCE($6, company_url), updated_at = now() WHERE id = $1', [
    id, name, role, email, page?.url || (said ? job.url : 'You typed it'), site,
  ]);
  return JSON.stringify({ saved: true, job_id: id, use: email || job.email ? 'email' : 'message' });
}

const MOVES = ['applied', 'interview', 'offer', 'rejected'] as const;
const NEXT: Record<string, string> = {
  applied: 'They have it. Wait for them.', interview: 'An interview is on. Press Prepare for the interview.', offer: 'They made an offer. Read it with care.', rejected: 'They said no.',
};

async function setJobStatus(input: Record<string, unknown>): Promise<string> {
  const id = idOf(input.job_id);
  const status = text(input.status, 'status', 20) as (typeof MOVES)[number];
  if (!MOVES.includes(status)) throw new HttpError(400, `status must be one of: ${MOVES.join(', ')}.`);
  const quote = text(input.quote, 'quote (their exact words)', 400, 8);
  const next = optional(input.next_step, 'next_step', 200);
  return db.transaction(async (client) => {
    const job = await getJob(id, client, true);
    if (job.is_sample) throw new HttpError(409, 'That is a sample job.');
    const { rows } = await client.query("SELECT * FROM job_mail WHERE job_id = $1 AND handled = false AND kind IN ('mail', 'notice') ORDER BY received_at DESC", [id]);
    const mail = (rows as JobMail[]).find((m) => normalizeQuoteText(`${m.subject || ''} ${m.body}`).includes(normalizeQuoteText(quote)));
    if (!mail) throw new HttpError(400, 'Those words are not in an open email about this job. Copy them exactly from check_mailbox.');
    const rank = (s: string): number => ['saved', 'applied', 'interview', 'offer'].indexOf(s);
    // A late "we got your application" never moves an interview back.
    const to = status === 'rejected' || rank(status) > rank(job.status) ? status : job.status;
    await client.query(
      `UPDATE jobs SET status = $2, next_step = $3, due_at = CASE WHEN $2 = 'applied' THEN due_at ELSE NULL END,
         sent_on = COALESCE(sent_on, now()::date), updated_at = now() WHERE id = $1`,
      [id, to, next || NEXT[to] || job.next_step],
    );
    await client.query('UPDATE job_mail SET handled = true WHERE job_id = $1 AND received_at <= $2', [id, mail.received_at]);
    if (to !== 'applied') await closeOpenDrafts(id, client, `${job.company} moved on to "${to}".`, to === 'rejected' ? null : 'followup');
    if (to !== job.status) await log(client, `${job.title} at ${job.company}: ${job.status} to ${to}. They wrote: "${quote.slice(0, 200)}"`);
    return JSON.stringify({ saved: true, status: to });
  });
}

async function readSavedJob(input: Record<string, unknown>, ctx: RoleToolContext): Promise<string> {
  const job = await getJob(idOf(input.job_id), db);
  const [fitted, texts, mail] = await Promise.all([
    db.query<{ headline: string; summary: string; file_name: string }>('SELECT headline, summary, file_name FROM job_resumes WHERE job_id = $1', [job.id]),
    db.query<DraftRow>("SELECT * FROM employee_drafts WHERE target_table = 'jobs' AND target_id = $1 AND status <> 'dropped' ORDER BY id", [job.id]),
    db.query<JobMail>('SELECT * FROM job_mail WHERE job_id = $1 ORDER BY received_at DESC LIMIT 10', [job.id]),
  ]);
  const scores = PARTS.filter((p) => job.score_parts?.[p]).map((p) => `${p} ${job.score_parts[p]?.score}: ${job.score_parts[p]?.why}`);
  return [
    `Job ${job.id}: ${job.title} at ${job.company}. Status ${job.status}${job.prepared_at ? ', prepared' : ''}. Score ${job.score ?? 'none'}. Link: ${job.url || 'none'}`,
    scores.length ? `Why:\n${scores.join('\n')}\nMain gap: ${job.gap || 'none'}` : '',
    job.notes ? `The owner's note: ${job.notes}` : '',
    `Contact: ${[job.contact, job.contact_role, job.email].filter(Boolean).join(', ') || 'nobody yet'}`,
    fitted.rows[0] ? `Fitted resume ${fitted.rows[0].file_name}. Headline: ${fitted.rows[0].headline}\nSummary: ${fitted.rows[0].summary}` : 'No fitted resume yet.',
    ...texts.rows.map((d) => `${d.kind}${d.step ? ` (${d.step})` : ''}, ${d.status}:\n${d.body}`),
    ...mail.rows.map((m) => ctx.markOutsideText('an email', `From: ${m.sender}\nSubject: ${m.subject || ''}\n\n${m.body}`)),
    job.post_text ? ctx.markOutsideText('the job post, as it was when it was saved', `Place: ${job.place || 'not said'}\nPay: ${job.pay || 'not said'}\n\n${job.post_text.slice(0, READ_CHARS)}`) : 'The text of the post is not stored. Open the link with web_fetch.',
  ].filter(Boolean).join('\n\n');
}

async function listResumeLines(): Promise<string> {
  const resume = await resumes.needResume(db);
  const h = resume.header;
  return [
    `${[h.name, h.email, h.phone, h.place, ...h.links].filter(Boolean).join(' | ')}`,
    'The owner approved these lines. Nothing else about them is known. Education is always printed.',
    ...resume.entries.map((e) => `[${e.section}] ${e.title}${e.company ? `, ${e.company}` : ''}${e.dates ? ` (${e.dates})` : ''}\n${e.lines.map((l) => `  ${l.id}: ${l.text}`).join('\n')}`),
  ].join('\n\n');
}

const int = (description: string): Record<string, unknown> => ({ type: 'integer', description });
const obj = (properties: Record<string, unknown>, required: string[]): Record<string, unknown> => ({ type: 'object', properties, required, additionalProperties: false });

function tool(
  name: string, description: string, properties: Record<string, unknown>, required: string[], doing: string,
  run: RoleToolHandler['run'],
): RoleToolHandler {
  return { spec: { name, description, input_schema: { type: 'object', properties, required, additionalProperties: false } }, doing: () => doing, run };
}

export function buildCareerTools(): Record<string, RoleToolHandler> {
  const part = (what: string): Record<string, unknown> => obj({ score: { type: 'integer', minimum: 1, maximum: 5 }, why: str(what) }, ['score', 'why']);
  const tools = [
    tool(
      'search_jobs',
      `Search every job source at once with 3 to 8 short phrases. Returns up to ${MAX_ROLES_PER_SEARCH} new roles, best match first. Duplicates, roles judged before and roles closed to the owner's country are left out by the server. ${MAX_SEARCHES_PER_RUN} times a run at most.`,
      { phrases: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 8, description: 'Short, such as "ai automation".' }, max_age_days: int(`Leave out for ${MAX_POST_AGE_DAYS}. More only when the owner asks.`) },
      ['phrases'], 'Searching the job boards', searchJobs,
    ),
    tool(
      'read_job_post', `Read one post in full, by its post_id. For a post the owner named, open its page with web_fetch first and give url, company and title. ${MAX_READS_PER_RUN} posts a run at most.`,
      { post_id: int('Id from search_jobs.'), url: str('Only without post_id.'), company: str('Only with url.'), title: str('Only with url, as the page writes it.'), place: str('Only with url.') },
      [], 'Reading a job post in full', readJobPost,
    ),
    tool(
      'score_job', 'Close a post you read: a score from 1 to 5 on five parts, each with a reason, or a knock_out. The server works out the total and saves or passes on the job.',
      {
        post_id: int('The post you read in this run.'),
        parts: obj({
          resume: part('Must-haves that the approved resume proves, and the ones it does not.'), role: part('How much of the day is the work the owner wants.'),
          pay: part('Against the owner\'s pay. 3 when the post does not say.'), warnings: part('5 means none.'), culture: part('3 when unknown.'),
        }, [...PARTS]),
        gap: str('The main thing missing. "none" when there is none.'),
        why: str('Between 3 and 4: the real reason to save it anyway. With knock_out: what in the post shows it.'),
        knock_out: { type: 'string', enum: Object.keys(KNOCK_OUTS), description: 'Only when the post is closed, impossible from the owner\'s country, or fake.' },
      },
      ['post_id'], 'Scoring the job', scoreJob,
    ),
    tool('read_saved_job', 'Everything about one saved job: the post, the scores, the texts written so far and their emails.', { job_id: int('Id of the job.') }, ['job_id'], 'Reading the saved job', readSavedJob),
    tool('list_resume_lines', 'The approved resume lines with their ids. The only facts you may claim, next to the setup answers.', {}, [], 'Reading your resume lines', () => listResumeLines()),
    tool('open_resume', 'Open the resume file the owner uploaded. Only to read a new one into lines.', {}, [], 'Opening your resume', (_input, ctx) => resumes.openResume(ctx.attach)),
    tool(
      'save_resume_lines', 'Save the lines of a newly uploaded resume, word for word, for the owner to check. Fix nothing and add nothing.',
      {
        header: obj({ name: str('Full name.'), email: str('Email.'), phone: str('Phone.'), place: str('City or country as written.'), links: { type: 'array', items: { type: 'string' } } }, ['name']),
        entries: {
          type: 'array',
          items: obj({
            section: { type: 'string', enum: [...resumes.SECTIONS] }, title: str('Job title, project, degree, or "Skills".'), company: str('Company or school.'), place: str('Place.'),
            dates: str('As written.'), lines: { type: 'array', items: { type: 'string' }, description: 'One item for each bullet. Skills: one item for each line.' },
          }, ['section', 'title', 'lines']),
        },
      },
      ['header', 'entries'], 'Saving your resume lines for you to check', (input) => resumes.saveLines(input),
    ),
    tool(
      'make_resume', `Make the fitted resume of one job as a PDF. Pick ${resumes.MIN_FITTED_LINES} to ${resumes.MAX_FITTED_LINES} approved lines, at least one for every past job. Lines are printed word for word. Needs deep_work.`,
      {
        job_id: int('Id of the saved job.'), headline: str('One line under the name, such as the job title in words the resume proves.'), summary: str('Two or three plain sentences. No number and no tool that is not in the lines.'),
        line_ids: { type: 'array', items: { type: 'integer' } }, skills: { type: 'array', items: { type: 'string' }, description: 'Skills from the approved lines, the ones this job asks for first.' },
      },
      ['job_id', 'headline', 'summary', 'line_ids'], 'Making the fitted resume', makeResume,
    ),
    tool(
      'save_draft', 'Save a letter, form answers, or a message about one job for the owner. Nothing is sent and no form is submitted. The server adds the name at the end and sets the subject of follow-ups and answers.',
      {
        job_id: int('Id of the saved job.'), kind: { type: 'string', enum: ['letter', 'answers', 'email', 'message'], description: 'message is for LinkedIn, when no address is published.' },
        step: { type: 'string', enum: ['first', 'followup', 'reply'], description: 'Only for email and message.' }, subject: str('Only for a first email.'),
        body: str(`Letter up to ${LETTER_WORDS} words. First message and follow-up under ${MESSAGE_WORDS}. Reply under ${REPLY_WORDS}.`),
        answers: { type: 'array', items: obj({ question: str('The question as the form writes it.'), answer: str(`"${YOUR_CALL}" when only the owner can know.`) }, ['question', 'answer']), description: 'Only for kind answers.' },
        notes: str('For the owner only: what to check.'),
      },
      ['job_id', 'kind'], 'Saving a draft for you', saveDraft,
    ),
    tool(
      'save_contact', 'Save the recruiter or hiring manager of a saved job. An opened page must show the name or address, or the owner typed it.',
      { job_id: int('Id of the saved job.'), name: str('The person.'), role: str('Their role.'), email: str('Only a published address. Never guess.'), company_website: str("The company's own site, opened in this run. It helps to find their answers in the mailbox.") },
      ['job_id', 'name', 'role'], 'Saving the contact', saveContact,
    ),
    tool('check_mailbox', 'New emails about your applications, follow-ups that are due, and how many applications you may still prepare. Takes no search words.', {}, [], 'Checking for answers', (_input, ctx) => checkMailbox(ctx)),
    tool(
      'set_job_status', 'Move a job on because an email says so, with their exact words. Use "applied" for a plain confirmation.',
      { job_id: int('Id of the job.'), status: { type: 'string', enum: [...MOVES] }, quote: str('Their exact words from the email.'), next_step: str('What the owner does next, such as the date of the call.') },
      ['job_id', 'status', 'quote'], 'Updating the job', (input) => setJobStatus(input),
    ),
  ];
  return Object.fromEntries(tools.map((t) => [t.spec.name, t]));
}

// --- Before a routine starts: is there anything to do? Costs nothing. ---

export async function skipReason(routineKey: string): Promise<{ text: string; failed: boolean } | null> {
  const skip = (words: string): { text: string; failed: boolean } => ({ text: `${words} Skipped with no call to Claude.`, failed: false });
  if (routineKey === 'search') {
    if (!(await resumes.approvedResume(db))) return skip('Upload your resume and approve its lines first.');
    const owner = await loadOwner(db, careerEmployeeId());
    if (!owner.answers.titles_skills) return skip('Say which job titles it should search for first, on the setup page.');
    if ((await waitingApplications(db)) >= MAX_WAITING_APPLICATIONS) return skip(`${MAX_WAITING_APPLICATIONS} applications wait for you. Send or close some first.`);
    return null;
  }
  if (routineKey !== 'follow') return null;
  const box = await syncMailbox();
  if (!box.ok && box.connected) return { text: `The mailbox could not be read, so no follow-ups were written. ${box.reason}`, failed: true };
  if ((await openMail(db)).length) return null;
  const due = await count(db, `SELECT count(*)::int AS n FROM jobs WHERE ${DUE} AND ${NO_OPEN_MESSAGE}`);
  return due ? null : skip('No follow-ups are due and no company wrote.');
}

// --- What the owner does on the page ---

export async function prepareMessage(rawId: string, body: Record<string, unknown>): Promise<string> {
  const job = await getJob(idOf(rawId), db);
  const questions = optional(body.questions, 'The questions', 6000);
  const note = optional(body.note, 'Your note', 1500);
  if (job.is_sample) throw new HttpError(409, 'This is sample data.');
  if (job.status !== 'saved') throw new HttpError(409, `You already moved this job to "${job.status}".`);
  await resumes.needResume(db).catch(() => {
    throw new HttpError(409, 'Upload your resume and approve its lines first.');
  });
  if (!job.prepared_at && (await waitingApplications(db)) >= MAX_WAITING_APPLICATIONS) {
    throw new HttpError(409, `${MAX_WAITING_APPLICATIONS} applications wait for you already. Send or close some first.`);
  }
  const first = !job.prepared_at;
  return [
    first ? `Prepare my application for ${job.title} at ${job.company} (job id ${job.id}).` : `Work on my application for ${job.title} at ${job.company} (job id ${job.id}).`,
    job.url ? `Post: ${job.url}` : '',
    note ? `My note: ${note}` : '',
    questions ? `The form asks these questions. Answer them with save_draft, kind "answers":\n${questions}` : '',
    first
      ? 'Read it with read_saved_job, check that the post is still open, look up the company, load the application skill, use deep_work, then make the fitted resume and the letter. If the post is closed, tell me and prepare nothing.'
      : 'Read it with read_saved_job, load the application skill, use deep_work, and change only what I ask for.',
  ].filter(Boolean).join('\n');
}

export async function interviewMessage(rawId: string): Promise<string> {
  const job = await getJob(idOf(rawId), db);
  if (job.is_sample) throw new HttpError(409, 'This is sample data.');
  return `Prepare me for the interview for ${job.title} at ${job.company} (job id ${job.id}). Read it with read_saved_job, load the interview skill, look up the company and use deep_work. Give me the likely questions, my best true stories for them, the weak spot they will ask about, and what I should ask them.`;
}

export async function jobAction(rawId: string, body: Record<string, unknown>): Promise<JobRow> {
  const id = idOf(rawId);
  const action = typeof body.action === 'string' ? body.action : '';
  return db.transaction(async (client) => {
    const job = await getJob(id, client, true);
    if (job.is_sample) throw new HttpError(409, 'This is sample data. It cannot be changed.');
    if (action === 'applied') {
      if (job.status !== 'saved') throw new HttpError(409, `This job is on "${job.status}" already.`);
      const sending = await count(client, "SELECT count(*)::int AS n FROM employee_drafts WHERE target_table = 'jobs' AND target_id = $1 AND status = 'returned' AND kind IN ('letter', 'answers')", [id]);
      if (sending) throw new HttpError(409, 'A text for this form is being rewritten. Wait for it, or stop it first.');
      const owner = await loadOwner(client, careerEmployeeId());
      // What the owner used on the form. The name at the end belongs to the letter.
      await client.query(
        `UPDATE employee_drafts SET status = 'sent_by_hand', sent_at = now(), updated_at = now(),
           sent_text = CASE WHEN kind = 'letter' THEN concat_ws(E'\\n\\n', body, NULLIF($2, '')) ELSE body END
         WHERE target_table = 'jobs' AND target_id = $1 AND kind IN ('letter', 'answers') AND status = 'waiting'`,
        [id, owner.name],
      );
      await client.query(
        `UPDATE jobs SET status = 'applied', sent_on = $2::date, due_at = $3, updated_at = now(),
           next_step = 'You applied. A follow-up is written after ${FOLLOW_UP_WORKING_DAYS} working days without an answer.' WHERE id = $1`,
        [id, today(owner.timezone), addWorkingDays(new Date(), FOLLOW_UP_WORKING_DAYS).toISOString()],
      );
      await log(client, `You applied to ${job.company} for ${job.title}.`);
    } else if (action === 'interview' || action === 'offer' || action === 'rejected' || action === 'withdrawn') {
      if (action === job.status) throw new HttpError(409, `This job is on "${action}" already.`);
      const next = action === 'withdrawn' ? (job.sent_on ? 'You withdrew.' : 'Not for you. Closed.') : NEXT[action];
      await client.query('UPDATE jobs SET status = $2, next_step = $3, due_at = NULL, updated_at = now() WHERE id = $1', [id, action, next]);
      await client.query('UPDATE job_mail SET handled = true WHERE job_id = $1', [id]);
      await closeOpenDrafts(id, client, `You moved this job to "${action}".`, action === 'interview' || action === 'offer' ? 'followup' : null);
      if (action === 'interview' || action === 'offer') await closeOpenDrafts(id, client, `You moved this job to "${action}".`, 'form');
    } else if (action === 'note') {
      await client.query('UPDATE jobs SET notes = $2, updated_at = now() WHERE id = $1', [id, optional(body.note, 'The note', 2000)]);
    } else {
      throw new HttpError(400, 'action must be applied, interview, offer, rejected, withdrawn or note.');
    }
    return getJob(id, client);
  });
}

export async function resumeFile(rawId: string): Promise<{ name: string; data: Buffer }> {
  const { rows } = await db.query<{ file_name: string; data: Buffer }>('SELECT file_name, data FROM job_resumes WHERE job_id = $1', [idOf(rawId)]);
  if (!rows[0]) throw new HttpError(404, 'There is no fitted resume for this job yet.');
  return { name: rows[0].file_name, data: rows[0].data };
}

// Everything the career page shows besides the drafts.
export async function pageData(): Promise<Record<string, unknown>> {
  const [jobs, fitted, mail, checked, error, page] = await Promise.all([
    db.query(`SELECT ${JOB_COLUMNS} FROM jobs ORDER BY updated_at DESC LIMIT 200`),
    db.query('SELECT job_id, file_name, headline, summary, lines, created_at FROM job_resumes'),
    db.query('SELECT id, job_id, sender, subject, body, kind, handled, received_at FROM job_mail ORDER BY received_at DESC LIMIT 300'),
    settings.get('career.mail_checked_at'),
    settings.get('career.mail_error'),
    resumes.resumePage(),
  ]);
  return {
    jobs: jobs.rows, resumes: fitted.rows, mail: mail.rows, resume: page,
    mailbox: { connected: gateway.isConfigured(), checked_at: checked, error },
    weights: WEIGHTS, limits: { waiting: MAX_WAITING_APPLICATIONS, follow_ups: MAX_JOB_FOLLOW_UPS },
  };
}

const JOB_COLUMNS = `id, company, title, contact, contact_role, contact_source, email, url, company_url, source, status, pay, place, posted_on, score,
  score_parts, gap, why, resume_file, sent_on, prepared_at, follow_up_count, next_step, due_at, notes, is_sample, created_at, updated_at`;
