// Social Media Manager: finds ideas, writes posts in the owner's voice, asks for photos and learns from edits.
// It can only save drafts. An approved post leaves through drafts.ts, or the owner posts it by hand.
import * as claude from './claude';
import * as db from './db';
import * as drafts from './drafts';
import type { DraftPolicy, DraftProblem, DraftRow, Queryable } from './drafts';
import { listEmployees } from './employees';
import * as gateway from './gateway';
import { HttpError } from './http';
import { getLocalWallClock, nextDateStr, parseLocal, scheduledUtcForLocalDate, toLocal } from './localtime';
import { count, loadOwner, optional, ownerWords, str, text } from './owner';
import type { Owner } from './owner';
import { PLATFORMS, platformLabel, postLength } from './platforms';
import { normalizeQuoteText } from './proof';
import * as settings from './settings';
import * as checks from './textchecks';
import type { RoleToolContext, RoleToolHandler } from './tools';

export const MAX_WAITING_POSTS = 8;
export const MAX_OPEN_IDEAS = 6;
export const MAX_OPEN_SHOTS = 5;
export const TREND_LIMITS = { creator: 5, topic: 5, script: 3 } as const;
export const POSTS_FOR_AVERAGES = 8;
export const POST_TIME = '14:00';
export const LATE_MS = 12 * 60 * 60 * 1000;
const PLAN_AHEAD_DAYS = 60;
const TREND_DAYS = 14;
const REVIEW_DAYS = 8;
const DAY = 86_400_000;
const TOPICS = ['work', 'news', 'funny', 'launch'] as const;
const NUMBERS = ['impressions', 'likes', 'comments', 'shares'] as const;
const PLATFORM_KEYS = Object.keys(PLATFORMS);

type TrendKind = keyof typeof TREND_LIMITS;

export interface PostRow {
  id: number;
  title: string;
  body: string | null;
  drafted: string | null;
  owner_body: string | null;
  platform: string | null;
  topic: string | null;
  status: string;
  url: string | null;
  notes: string | null;
  added_by_owner: boolean;
  auto_written_at: Date | null;
  saved_by_chat_id: number | null;
  is_sample: boolean;
}

interface SourceNote {
  label: string;
  note: string;
  url?: string;
  quote?: string;
  log_id?: number;
}

export function socialEmployeeId(): string {
  return listEmployees().find((e) => e.workTable === 'posts')?.id || 'social';
}

function idOf(raw: unknown, what: string): number {
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, `${what} must be a number from the list.`);
  return id;
}

async function getPost(id: number, client: Queryable, lock = false): Promise<PostRow> {
  const { rows } = await client.query(`SELECT * FROM posts WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!rows[0]) throw new HttpError(404, `There is no post with id ${id}.`);
  return rows[0] as PostRow;
}

function oneOf<T extends string>(value: unknown, field: string, allowed: readonly T[]): T {
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    throw new HttpError(400, `${field} must be one of: ${allowed.join(', ')}.`);
  }
  return value as T;
}

// Two runs that save at the same moment wait for each other, so no limit is passed by accident.
const lockSaving = (client: Queryable): Promise<unknown> => client.query("SELECT pg_advisory_xact_lock(hashtext('social.save'))");

const waitingPosts = (client: Queryable): Promise<number> =>
  count(client, "SELECT count(*)::int AS n FROM employee_drafts WHERE target_table = 'posts' AND is_sample = false AND status IN ('waiting', 'returned', 'unsure')");
const openIdeas = (client: Queryable): Promise<number> => count(client, "SELECT count(*)::int AS n FROM posts WHERE status = 'idea' AND is_sample = false");
const openShots = (client: Queryable): Promise<number> => count(client, "SELECT count(*)::int AS n FROM shots WHERE status = 'wanted' AND is_sample = false");

const FULL = `${MAX_WAITING_POSTS} posts wait for the owner already. No new ones until some are approved or dropped.`;

// --- When a post goes out ---

const plannedOn = async (client: Queryable, platforms: string[], from: Date, to: Date): Promise<number> =>
  count(
    client,
    `SELECT count(*)::int AS n FROM employee_drafts d JOIN posts p ON p.id = d.target_id
     WHERE d.target_table = 'posts' AND d.is_sample = false AND d.status IN ('waiting', 'approved', 'returned', 'sending', 'unsure')
       AND p.platform = ANY($1) AND d.planned_at >= $2 AND d.planned_at < $3`,
    [platforms, from.toISOString(), to.toISOString()],
  );

function dayRange(day: string, timezone: string): [Date, Date] {
  return [scheduledUtcForLocalDate(day, '00:00', timezone), scheduledUtcForLocalDate(nextDateStr(day), '00:00', timezone)];
}

const tomorrow = (timezone: string): string => nextDateStr(getLocalWallClock(new Date(), timezone).dateStr);

// 14:00 the next day, or the first day after that without a post on the same account.
async function freeSlot(client: Queryable, platform: string, timezone: string): Promise<Date> {
  let day = tomorrow(timezone);
  for (let i = 0; i < PLAN_AHEAD_DAYS; i++) {
    const [from, to] = dayRange(day, timezone);
    if (!(await plannedOn(client, [platform], from, to))) break;
    day = nextDateStr(day);
  }
  return scheduledUtcForLocalDate(day, POST_TIME, timezone);
}

function askedTime(value: unknown, timezone: string): Date | null {
  const raw = optional(value, 'when', 20);
  if (!raw) return null;
  const at = parseLocal(raw, timezone);
  if (!at) throw new HttpError(400, 'when must be a day and time on the owner\'s clock, such as 2026-05-04 14:00.');
  if (at.getTime() < Date.now()) throw new HttpError(400, 'when is in the past.');
  if (at.getTime() > Date.now() + PLAN_AHEAD_DAYS * DAY) throw new HttpError(400, `when is more than ${PLAN_AHEAD_DAYS} days away.`);
  return at;
}

// --- What there is to write about ---

async function readUpdates(ctx: RoleToolContext): Promise<string> {
  const owner = await loadOwner(db, ctx.employeeId);
  const [log, ideas, posts, shots, trends, waiting] = await Promise.all([
    db.query(
      `SELECT l.id, l.kind, l.employee, l.body, l.at,
              (SELECT string_agg(DISTINCT d.target_id::text, ', ') FROM employee_drafts d
               WHERE d.target_table = 'posts' AND d.status <> 'dropped' AND d.sources @> jsonb_build_array(jsonb_build_object('log_id', l.id))) AS used
       FROM employee_log l
       WHERE l.is_sample = false AND ((l.kind = 'owner' AND l.at > now() - interval '30 days') OR (l.kind IN ('did', 'note') AND l.employee <> $1 AND l.at > now() - interval '14 days'))
       ORDER BY l.kind = 'owner' DESC, l.id DESC LIMIT 60`,
      [ctx.employeeId],
    ),
    db.query("SELECT id, title, notes, platform, topic, added_by_owner FROM posts WHERE status = 'idea' AND is_sample = false ORDER BY id"),
    db.query("SELECT id, title, platform, topic, status, left(body, 160) AS starts_with FROM posts WHERE status IN ('draft', 'posted') AND is_sample = false ORDER BY COALESCE(posted_at, created_at) DESC, id DESC LIMIT 12"),
    db.query("SELECT id, title, media FROM shots WHERE status = 'wanted' AND is_sample = false ORDER BY id"),
    db.query('SELECT id, kind, title, url, numbers, why, how, script, status, created_at FROM trends WHERE is_sample = false ORDER BY id DESC LIMIT 60'),
    waitingPosts(db),
  ]);
  const day = (at: unknown): string => getLocalWallClock(new Date(String(at)), owner.timezone).dateStr;
  const recent = trends.rows.filter((t) => t.status === 'new' && Date.now() - new Date(t.created_at).getTime() < TREND_DAYS * DAY);
  const kinds = posts.rows.map((p) => p.topic).filter(Boolean);
  return JSON.stringify({
    owner_clock: toLocal(new Date(), owner.timezone).replace('T', ' '),
    room: {
      posts: Math.max(0, MAX_WAITING_POSTS - waiting),
      ideas: Math.max(0, MAX_OPEN_IDEAS - ideas.rows.length),
      photo_and_clip_requests: Math.max(0, MAX_OPEN_SHOTS - shots.rows.length),
    },
    owner_updates: log.rows.filter((l) => l.kind === 'owner').map((l) => ({ id: l.id, on: day(l.at), text: l.body, used_in_post: l.used })),
    team_log: log.rows.filter((l) => l.kind !== 'owner').map((l) => ({ id: l.id, on: day(l.at), from: l.employee, text: l.body, used_in_post: l.used })),
    open_ideas: ideas.rows.map((i) => ({ ...i, added_by_owner: i.added_by_owner || undefined })),
    last_posts_newest_first: posts.rows,
    last_kind: kinds[0] || null,
    real_work_in_last_posts: kinds.length ? `${kinds.filter((k) => k === 'work' || k === 'launch').length} of ${kinds.length}` : null,
    open_photo_requests: shots.rows,
    trends: recent.map(({ created_at: _at, status: _status, ...t }) => t),
    creators_already_shown: trends.rows.filter((t) => t.kind === 'creator').map((t) => t.title),
    trends_the_owner_refused: trends.rows.filter((t) => t.status === 'no').map((t) => t.title),
  });
}

async function saveIdea(input: Record<string, unknown>, ctx: RoleToolContext): Promise<string> {
  const title = text(input.title, 'title', 120, 3).replace(/\s+/g, ' ');
  const notes = text(input.notes, 'notes', 2000, 10);
  const platform = input.platform ? oneOf(input.platform, 'platform', PLATFORM_KEYS) : null;
  const topic = input.topic ? oneOf(input.topic, 'topic', TOPICS) : null;
  return db.transaction(async (client) => {
    await lockSaving(client);
    if ((await openIdeas(client)) >= MAX_OPEN_IDEAS) throw new HttpError(409, `${MAX_OPEN_IDEAS} ideas are open already. Write one of them first.`);
    const same = await client.query("SELECT title FROM posts WHERE is_sample = false AND created_at > now() - interval '90 days'");
    const twin = (same.rows as Array<{ title: string }>).find((p) => checks.sameName(p.title, title));
    if (twin) throw new HttpError(409, `"${twin.title}" is on the list already.`);
    const { rows } = await client.query(
      'INSERT INTO posts (title, notes, platform, topic, saved_by_chat_id) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [title, notes, platform, topic, ctx.chatId || null],
    );
    return JSON.stringify({ saved: true, post_id: rows[0].id });
  });
}

// --- Writing one post ---

// Every fact names its source. An update must exist, and the words of a page must stand on that page.
async function readSources(input: unknown, ctx: RoleToolContext, old: SourceNote[], timezone: string): Promise<SourceNote[]> {
  if (!Array.isArray(input) || !input.length || input.length > 12) throw new HttpError(400, 'sources needs 1 to 12 items, one for every fact in the post.');
  const out: SourceNote[] = [];
  for (const raw of input) {
    const item = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const from = oneOf(item.from, 'from', ['update', 'owner', 'page'] as const);
    const fact = text(item.fact, 'fact', 400, 3);
    if (from === 'owner') {
      out.push({ label: 'You said it', note: fact });
    } else if (from === 'update') {
      const id = idOf(item.update_id, 'update_id');
      const { rows } = await db.query<{ kind: string; at: Date }>('SELECT kind, at FROM employee_log WHERE id = $1 AND is_sample = false', [id]);
      if (!rows[0]) throw new HttpError(400, `There is no update or log entry ${id}. Take the id from read_updates.`);
      const day = getLocalWallClock(new Date(rows[0].at), timezone).dateStr;
      out.push({ label: rows[0].kind === 'owner' ? `Your update of ${day}` : `Shared log, ${day}`, note: fact, log_id: id });
    } else {
      const url = text(item.url, 'url', 1000, 8);
      const quote = text(item.quote, 'quote', 600, 8);
      if (!/^https:\/\//i.test(url)) throw new HttpError(400, 'url must start with https://');
      const known = old.some((s) => s.url === url && s.quote === quote);
      const page = ctx.proof.getOpened(url);
      if (!known && !page) throw new HttpError(400, `You did not open ${url} in this run. Open it with web_fetch first.`);
      if (!known && page && !normalizeQuoteText(page.text).includes(normalizeQuoteText(quote))) {
        throw new HttpError(400, `These words do not stand on ${url}. Copy them exactly.`);
      }
      out.push({ label: 'Page', note: `${fact} The page says: "${quote}"`, url, quote });
    }
  }
  return out;
}

// Everything this post may claim.
async function factsFor(sources: SourceNote[], owner: Owner, chatId: number | null, client: Queryable): Promise<string> {
  const ids = sources.map((s) => s.log_id).filter(Boolean);
  const [log, notes] = await Promise.all([
    client.query('SELECT body FROM employee_log WHERE id = ANY($1::bigint[])', [ids]),
    client.query("SELECT body FROM employee_notes WHERE employee = $1 AND is_sample = false AND kind = 'answer'", [owner.employeeId]),
  ]);
  return [
    owner.profile,
    ...Object.values(owner.answers),
    ...log.rows.map((r) => r.body as string),
    ...notes.rows.map((r) => r.body as string),
    ...sources.map((s) => s.quote || ''),
    chatId ? await ownerWords(chatId) : '',
  ].join('\n');
}

const TIRED = [
  "let that sink in", 'read that again', "here's the thing", "here's the kicker", 'excited to announce', 'thrilled to announce', 'humbled to', "i'm humbled",
  'nobody is talking about', 'no one is talking about', 'in a world where', "in today's world", 'buckle up', 'hot take', 'the future is here', 'changed everything',
];

function postFlags(platform: string | null, title: string, body: string, facts: string, owner: Owner): string[] {
  const flags = checks.softFlags(`${platform === 'newsletter' || platform === 'website' ? `${title}\n` : ''}${body}`, facts);
  const tired = checks.wordHits(body, TIRED);
  if (tired.length) flags.push(`Worn-out phrase: ${tired.map((t) => `"${t}"`).join(', ')}`);
  if (/\b(?:thoughts|agree|agreed|what do you think|who else|am i wrong)\?\s*(?:#\S+\s*)*$/i.test(body)) flags.push('Ends with an empty question');
  const tags = body.match(/(?<![\w&/])#[\p{L}\p{N}_]+/gu) || [];
  if (tags.length > 3) flags.push(`${tags.length} hashtags. Three are enough`);
  const blanks = checks.findBlanks(body);
  if (blanks.length) flags.push(`Blank to fill in: ${blanks.join(', ')}`);
  const never = checks.neverWriteHits(`${title}\n${body}`, neverList(owner));
  if (never.length) flags.push(`On your never write list: ${never.join(', ')}`);
  return flags;
}

const neverList = (owner: Owner): string => `${owner.neverWrite}\n${owner.answers.off_limits || ''}`;

function tooLong(platform: string | null, body: string): string | null {
  const p = platform ? PLATFORMS[platform] : null;
  if (!p || !platform) return null;
  const size = postLength(platform, body);
  return size > p.limit ? `${size} characters. ${p.label} takes ${p.limit}.` : null;
}

async function savePost(input: Record<string, unknown>, ctx: RoleToolContext): Promise<string> {
  if (!ctx.deep) throw new HttpError(409, 'Call deep_work first. The stronger model writes this.');
  const platform = oneOf(input.platform, 'platform', PLATFORM_KEYS);
  const topic = oneOf(input.topic, 'topic', TOPICS);
  const title = text(input.title, 'title', 120, 3).replace(/\s+/g, ' ');
  const body = text(input.body, 'body', 15_000, 20);
  const notes = optional(input.notes, 'notes', 1500);
  const owner = await loadOwner(db, ctx.employeeId);
  const when = askedTime(input.when, owner.timezone);
  const postId = input.post_id === undefined || input.post_id === null ? null : idOf(input.post_id, 'post_id');

  let old: DraftRow | null = null;
  if (ctx.draftId) {
    old = (await db.query('SELECT * FROM employee_drafts WHERE id = $1', [ctx.draftId])).rows[0] as DraftRow;
    if (!old || old.target_table !== 'posts' || Number(old.target_id) !== postId || old.account !== platform) {
      throw new HttpError(409, 'This run may only rewrite the post that was sent back: same post_id, same platform.');
    }
  }

  const long = tooLong(platform, body);
  if (long) throw new HttpError(400, `Too long: ${long} Cut it.`);
  const blanks = checks.findBlanks(`${title}\n${body}`);
  if (blanks.length) throw new HttpError(400, `Blanks are left in the text: ${blanks.join(', ')}. Fill them with something true or rewrite the line.`);
  const never = checks.neverWriteHits(`${title}\n${body}`, neverList(owner));
  if (never.length) throw new HttpError(400, `The owner never wants to post about: ${never.join(', ')}.`);

  const sources = await readSources(input.sources, ctx, (old?.sources as SourceNote[]) || [], owner.timezone);
  const facts = await factsFor(sources, owner, ctx.chatId, db);
  for (const link of checks.findLinks(body)) {
    const cited = sources.some((s) => s.url && s.url.includes(link));
    if (!facts.includes(link) && !cited && !ctx.proof.getOpened(link)) throw new HttpError(400, `Nobody opened this link and the owner did not give it: ${link}.`);
  }
  for (const s of sources) {
    const page = s.url ? ctx.proof.getOpened(s.url) : null;
    const copied = page && checks.copiedRun(body, page.text);
    if (copied) throw new HttpError(400, `This is copied from the page: "${copied}". Say it in the owner's own words, or put a short quote in quote marks.`);
  }

  return db.transaction(async (client) => {
    await lockSaving(client);
    const earlier = await client.query(
      "SELECT title, body FROM posts WHERE is_sample = false AND platform = $1 AND status IN ('draft', 'posted') AND id IS DISTINCT FROM $2 AND created_at > now() - interval '120 days'",
      [platform, postId],
    );
    const twin = (earlier.rows as Array<{ title: string; body: string | null }>).find((p) => p.body && checks.overlap(p.body, body) > 0.6);
    if (twin) throw new HttpError(409, `This says the same as "${twin.title}" on the same account. Bring something new.`);

    const flags = postFlags(platform, title, body, facts, owner);
    const draft = {
      employee: ctx.employeeId, kind: 'post', step: null, target_table: 'posts', recipient: null, account: platform,
      subject: title, body, notes, sources, flags, thread_ref: null, reply_to_ref: null,
    };
    const result = { saved: true, characters: postLength(platform, body), flags, note: 'It waits for the owner. Nothing was posted.' };

    if (old) {
      const post = await getPost(Number(old.target_id), client, true);
      await client.query('UPDATE posts SET title = $2, body = $3, drafted = $3, owner_body = NULL, owner_edited_at = NULL, topic = $4, updated_at = now() WHERE id = $1', [post.id, title, body, topic]);
      await drafts.saveRewrite(old.id, { ...draft, planned_at: when }, client);
      return JSON.stringify({ ...result, post_id: post.id, draft_id: old.id });
    }

    if ((await waitingPosts(client)) >= MAX_WAITING_POSTS) throw new HttpError(409, FULL);
    // A routine brings one story. It may write it for more than one account, but only once for each.
    const again = await count(
      client,
      `SELECT count(*)::int AS n FROM posts p JOIN employee_chats c ON c.id = p.saved_by_chat_id
       WHERE c.id = $1 AND c.routine_key IS NOT NULL AND p.status = 'draft' AND p.platform = $2`,
      [ctx.chatId, platform],
    );
    if (again) throw new HttpError(409, 'This run already wrote a post for that account. One story a run. Save the rest as ideas.');

    const planned = when || (await freeSlot(client, platform, owner.timezone));
    let id = postId;
    if (id) {
      const post = await getPost(id, client, true);
      if (post.is_sample) throw new HttpError(409, 'That is a sample post.');
      if (post.status !== 'idea') throw new HttpError(409, `Post ${id} is on "${post.status}" already. Leave post_id out for another account. A waiting post only changes when the owner sends it back.`);
      await client.query(
        "UPDATE posts SET title = $2, body = $3, drafted = $3, platform = $4, topic = $5, status = 'draft', post_at = $6, saved_by_chat_id = $7, updated_at = now() WHERE id = $1",
        [id, title, body, platform, topic, planned.toISOString(), ctx.chatId || null],
      );
    } else {
      const { rows } = await client.query(
        "INSERT INTO posts (title, body, drafted, platform, topic, status, post_at, saved_by_chat_id) VALUES ($1, $2, $2, $3, $4, 'draft', $5, $6) RETURNING id",
        [title, body, platform, topic, planned.toISOString(), ctx.chatId || null],
      );
      id = Number(rows[0].id);
    }
    const draftId = await drafts.saveNew({ ...draft, target_id: id, planned_at: planned }, client);
    return JSON.stringify({ ...result, post_id: id, draft_id: draftId, planned_for: toLocal(planned, owner.timezone).replace('T', ' ') });
  });
}

async function saveShot(input: Record<string, unknown>): Promise<string> {
  const title = text(input.title, 'title', 120, 3).replace(/\s+/g, ' ');
  const show = text(input.what_to_show, 'what_to_show', 800, 10);
  const media = oneOf(input.media, 'media', ['photo', 'clip'] as const);
  const hold = oneOf(input.hold, 'hold', ['upright', 'sideways'] as const);
  const seconds = media === 'clip' ? Number(input.seconds) : null;
  if (seconds !== null && (!Number.isInteger(seconds) || seconds < 3 || seconds > 60)) throw new HttpError(400, 'A clip needs seconds, a whole number from 3 to 60.');
  const postId = input.post_id === undefined || input.post_id === null ? null : idOf(input.post_id, 'post_id');
  return db.transaction(async (client) => {
    await lockSaving(client);
    if ((await openShots(client)) >= MAX_OPEN_SHOTS) throw new HttpError(409, `${MAX_OPEN_SHOTS} photo and clip requests are open. Ask for no more now.`);
    if (postId && (await getPost(postId, client)).is_sample) throw new HttpError(409, 'That is a sample post.');
    const { rows } = await client.query(
      'INSERT INTO shots (title, media, seconds, hold, post_id, notes) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
      [title, media, seconds, hold, postId, show],
    );
    return JSON.stringify({ saved: true, shot_id: rows[0].id });
  });
}

// --- Trends ---

const trendsThisWeek = (client: Queryable, kind: TrendKind): Promise<number> =>
  count(client, "SELECT count(*)::int AS n FROM trends WHERE kind = $1 AND is_sample = false AND created_at > now() - interval '6 days'", [kind]);

async function saveTrend(input: Record<string, unknown>, ctx: RoleToolContext): Promise<string> {
  const kind = oneOf(input.kind, 'kind', Object.keys(TREND_LIMITS) as TrendKind[]);
  const title = text(input.title, 'title', 120, 2).replace(/\s+/g, ' ');
  const url = text(input.url, 'url', 1000, 8);
  const why = text(input.why_it_worked, 'why_it_worked', 600, 10);
  const how = text(input.how_to_use_it, 'how_to_use_it', 800, 10);
  const script = kind === 'script' ? text(input.script, 'script', 1500, 40) : null;
  const numbers = optional(input.numbers, 'numbers', 200);
  if (!/^https:\/\//i.test(url)) throw new HttpError(400, 'url must start with https://');
  const page = ctx.proof.getOpened(url);
  if (!page) throw new HttpError(400, `You did not open ${url} in this run. Open it with web_fetch first, or leave this one out.`);
  if (kind === 'creator' && !normalizeQuoteText(page.text).includes(normalizeQuoteText(title))) {
    throw new HttpError(400, `The name "${title}" does not stand on that page. Use the name the page shows.`);
  }
  const onPage = new Set(checks.findNumbers(page.text));
  const invented = checks.findNumbers(numbers || '').filter((n) => !onPage.has(n));
  if (invented.length) throw new HttpError(400, `These numbers do not stand on the page: ${invented.join(', ')}. Leave numbers out when the page shows none.`);
  const copied = checks.copiedRun(`${how}\n${script || ''}`, page.text);
  if (copied) throw new HttpError(400, `This is copied from the page: "${copied}". Take the idea, never the words or the story.`);
  const key = checks.nameKey(title);
  const owner = await loadOwner(db, ctx.employeeId);
  const never = checks.neverWriteHits(`${title}\n${how}\n${script || ''}`, neverList(owner));
  if (never.length) throw new HttpError(400, `Off limits for the owner: ${never.join(', ')}.`);

  return db.transaction(async (client) => {
    await lockSaving(client);
    const left = TREND_LIMITS[kind] - (await trendsThisWeek(client, kind));
    if (left <= 0) throw new HttpError(409, `This week already has ${TREND_LIMITS[kind]} of kind "${kind}".`);
    const seen = await client.query("SELECT 1 FROM trends WHERE is_sample = false AND kind = $1 AND name_key = $2 AND ($1 = 'creator' OR created_at > now() - interval '28 days')", [kind, key]);
    if (seen.rowCount) throw new HttpError(409, kind === 'creator' ? `${title} was shown before. Never the same creator twice.` : `"${title}" was shown in the last four weeks.`);
    const { rows } = await client.query(
      'INSERT INTO trends (kind, title, name_key, url, numbers, why, how, script) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id',
      [kind, title, key, url, numbers, why, how, script],
    );
    return JSON.stringify({ saved: true, trend_id: rows[0].id, room_left_for_this_kind: left - 1 });
  });
}

// --- The Friday look back ---

const cut = (value: string | null): string => (value || '').slice(0, 3000);

async function monthNumbers(client: Queryable): Promise<{ posts: Array<Record<string, unknown>>; counted: number; averages: Record<string, number> | null }> {
  const { rows } = await client.query(
    `SELECT id, title, platform, topic, posted_at, impressions, likes, comments, shares FROM posts
     WHERE status = 'posted' AND is_sample = false AND posted_at > now() - interval '30 days' ORDER BY posted_at DESC`,
  );
  const posts = rows as Array<Record<string, unknown>>;
  const withNumbers = posts.filter((p) => NUMBERS.some((n) => p[n] !== null));
  // The server counts, so nobody has to do sums. Too few posts prove nothing.
  let averages: Record<string, number> | null = null;
  if (withNumbers.length >= POSTS_FOR_AVERAGES) {
    averages = {};
    for (const n of NUMBERS) {
      const known = withNumbers.filter((p) => p[n] !== null).map((p) => Number(p[n]));
      if (known.length >= POSTS_FOR_AVERAGES) averages[n] = Math.round((known.reduce((a, b) => a + b, 0) / known.length) * 10) / 10;
    }
  }
  return { posts, counted: withNumbers.length, averages };
}

const EDITED = `owner_edited_at > now() - interval '${REVIEW_DAYS} days' AND owner_body IS NOT NULL AND is_sample = false`;

async function compareEdits(): Promise<string> {
  const [edits, back, month] = await Promise.all([
    db.query(`SELECT id, title, platform, status, drafted, owner_body FROM posts WHERE ${EDITED} ORDER BY owner_edited_at DESC LIMIT 12`),
    db.query(
      `SELECT subject, previous->>'note' AS note FROM employee_drafts
       WHERE target_table = 'posts' AND is_sample = false AND previous->>'note' IS NOT NULL AND updated_at > now() - interval '${REVIEW_DAYS} days' ORDER BY updated_at DESC LIMIT 12`,
    ),
    monthNumbers(db),
  ]);
  return JSON.stringify({
    changed_by_the_owner: edits.rows.map((e) => ({ post_id: e.id, title: e.title, platform: e.platform, you_wrote: cut(e.drafted), final_text: cut(e.owner_body) })),
    sent_back_with_a_note: back.rows,
    posted_in_the_last_30_days: month.posts,
    posts_with_numbers: month.counted,
    averages: month.averages || `None. Only ${month.counted} posts have numbers and it takes ${POSTS_FOR_AVERAGES}. Name no average and no trend.`,
  });
}

const int = (description: string): Record<string, unknown> => ({ type: 'integer', description });
const pick = (values: readonly string[], description: string): Record<string, unknown> => ({ type: 'string', enum: [...values], description });

function tool(
  name: string, description: string, properties: Record<string, unknown>, required: string[], doing: string,
  run: RoleToolHandler['run'],
): RoleToolHandler {
  return { spec: { name, description, input_schema: { type: 'object', properties, required, additionalProperties: false } }, doing: () => doing, run };
}

export function buildSocialTools(): Record<string, RoleToolHandler> {
  const topic = pick(TOPICS, 'work: something the owner really did. news: news, a tool or an opinion. funny: a small real moment. launch: a product or feature that is out.');
  const tools = [
    tool('read_updates', 'What the owner did, the shared log, open ideas, the last posts and their kinds, trends, and how much room is left. Start every run with it.', {}, [], 'Reading what you did lately', (_input, ctx) => readUpdates(ctx)),
    tool(
      'save_idea', `Save an idea without a text for later. ${MAX_OPEN_IDEAS} open ideas at most.`,
      { title: str('The idea in a few words.'), notes: str('What happened, why it is worth a post, and where it comes from.'), platform: pick(PLATFORM_KEYS, 'Leave out when it fits more than one.'), topic },
      ['title', 'notes'], 'Saving an idea', saveIdea,
    ),
    tool(
      'save_post', 'Save one finished post for one account. It waits for the owner. Call it once for each account. Needs deep_work.',
      {
        post_id: int('The idea this text belongs to, or the post that was sent back. Leave out for a new story.'),
        platform: pick(PLATFORM_KEYS, 'The account it is for.'), topic, title: str('A short name for the list. It is only printed on a newsletter or website text.'),
        body: str('The exact text, ready to post.'),
        sources: {
          type: 'array', description: 'Where every fact in the text comes from.',
          items: {
            type: 'object', additionalProperties: false, required: ['fact', 'from'],
            properties: {
              fact: str('The fact, in one sentence.'), from: pick(['update', 'owner', 'page'], 'update: an entry of read_updates. owner: setup answers, memory or this chat. page: a page you opened in this run.'),
              update_id: int('With update: its id.'), url: str('With page.'), quote: str('With page: the exact words that show it.'),
            },
          },
        },
        when: str('Day and time on the owner\'s clock, such as 2026-05-04 14:00. Leave out for the next free day at 14:00.'),
        notes: str('For the owner only: what to check, and what you are not sure about.'),
      },
      ['platform', 'topic', 'title', 'body', 'sources'], 'Saving a post for you', savePost,
    ),
    tool(
      'save_shot', `Ask the owner for one real photo or clip. ${MAX_OPEN_SHOTS} open requests at most.`,
      {
        title: str('What it is, in a few words.'), what_to_show: str('What is in the picture, from where, and what must stay out of it.'), media: pick(['photo', 'clip'], 'Photo or clip.'),
        hold: pick(['upright', 'sideways'], 'How to hold the phone.'), seconds: int('Only for a clip: 5 to 15 is usual.'), post_id: int('The post it belongs to.'),
      },
      ['title', 'what_to_show', 'media', 'hold'], 'Asking you for a photo or clip', (input) => saveShot(input),
    ),
    tool(
      'save_trend', `Save one thing that works right now. Each week at most ${TREND_LIMITS.creator} creators, ${TREND_LIMITS.topic} topics and ${TREND_LIMITS.script} scripts. The page must be opened in this run.`,
      {
        kind: pick(Object.keys(TREND_LIMITS), 'creator: a person worth learning from. topic: what people talk about. script: a ready short script for the owner.'),
        title: str('The name of the creator as the page shows it, or the topic.'), url: str('The page you opened.'), numbers: str('Likes, views or comments exactly as the page shows them. Leave out when it shows none.'),
        why_it_worked: str('One or two sentences.'), how_to_use_it: str('What the owner could do with it, from their own work. Never the words or the story of the creator.'), script: str('Only for kind script: the text to say or show.'),
      },
      ['kind', 'title', 'url', 'why_it_worked', 'how_to_use_it'], 'Saving a trend', saveTrend,
    ),
    tool('compare_edits', 'Your drafts next to the final texts of the last days, notes on posts that came back, and the numbers of the last 30 days.', {}, [], 'Comparing drafts with your final texts', () => compareEdits()),
  ];
  return Object.fromEntries(tools.map((t) => [t.spec.name, t]));
}

// --- The rules of approval for posts ---

export const socialPolicy: DraftPolicy = {
  async compose(draft) {
    const printsTitle = draft.account === 'newsletter' || draft.account === 'website';
    return { text: printsTitle && !gateway.canPublish(draft.account) ? `${draft.subject}\n\n${draft.body}` : draft.body, account: draft.account };
  },

  async lock(draft, client) {
    if (draft.target_id) await client.query('SELECT id FROM posts WHERE id = $1 FOR UPDATE', [draft.target_id]);
  },

  async problem(draft, client): Promise<DraftProblem | null> {
    const { rows } = await client.query('SELECT * FROM posts WHERE id = $1', [draft.target_id]);
    const post = rows[0] as PostRow | undefined;
    if (!post) return { text: 'The post behind this draft is gone.', closed: true };
    if (post.status !== 'draft') return { text: `This post is closed (${post.status}).`, closed: true };
    const long = tooLong(draft.account, draft.body);
    if (long) return { text: `Too long: ${long}` };
    if (gateway.canPublish(draft.account) && draft.planned_at && Date.now() - new Date(draft.planned_at).getTime() > LATE_MS) {
      return { text: 'The planned time has passed. Press Edit and pick a new one.' };
    }
    return null;
  },

  async lookAgain() {
    return null;
  },

  async flags(draft, client) {
    const post = await getPost(Number(draft.target_id), client);
    const owner = await loadOwner(client, draft.employee);
    const facts = await factsFor(draft.sources as SourceNote[], owner, post.saved_by_chat_id, client);
    return postFlags(draft.account, draft.subject || '', draft.body, facts, owner);
  },

  async onSent(draft, client, ids) {
    await client.query(
      "UPDATE posts SET status = 'posted', body = $2, posted_at = now(), url = COALESCE($3, url), updated_at = now() WHERE id = $1",
      [draft.target_id, draft.body, ids.url || null],
    );
    await client.query("UPDATE shots SET status = 'skipped', updated_at = now() WHERE post_id = $1 AND status = 'wanted'", [draft.target_id]);
    await client.query("INSERT INTO employee_log (employee, kind, body, is_sample) VALUES ($1, 'did', $2, false)", [draft.employee, `Posted "${draft.subject}" on ${platformLabel(draft.account)}.`]);
  },

  async onDropped(draft, client) {
    await client.query("UPDATE posts SET status = 'skipped', updated_at = now() WHERE id = $1", [draft.target_id]);
    await client.query("UPDATE shots SET status = 'skipped', updated_at = now() WHERE post_id = $1 AND status = 'wanted'", [draft.target_id]);
  },

  async onEdited(draft, client) {
    const post = await getPost(Number(draft.target_id), client);
    if (draft.planned_at && new Date(draft.planned_at).getTime() > Date.now() + 366 * DAY) throw new HttpError(400, 'The planned time is more than a year away.');
    const changed = draft.body !== post.body;
    await client.query(
      `UPDATE posts SET title = $2, body = $3, post_at = $4, updated_at = now(),
         owner_body = CASE WHEN $5 THEN $3 ELSE owner_body END, owner_edited_at = CASE WHEN $5 THEN now() ELSE owner_edited_at END WHERE id = $1`,
      [post.id, draft.subject, draft.body, draft.planned_at, changed],
    );
  },

  revisePrompt(draft, note) {
    return [
      `Rewrite post ${draft.target_id}. The owner sent it back with this note:`, '', note, '',
      `Platform: ${draft.account}. Title: ${draft.subject}`, 'The old text:', '', draft.body, '',
      `Its sources: ${JSON.stringify(draft.sources)}`, '',
      `Load the post skill, use deep_work, change what the note asks for, and call save_post once with post_id ${draft.target_id} and the same platform. Give the sources again. If the note says something that holds for every post, save it as a lesson with remember.`,
    ].join('\n');
  },
};

drafts.registerPolicy('posts', socialPolicy);

// --- Before a routine starts: is there anything to do? Costs nothing. ---

export async function skipReason(routineKey: string): Promise<{ text: string; failed: boolean } | null> {
  const skip = (words: string): { text: string; failed: boolean } => ({ text: `${words} Skipped with no call to Claude.`, failed: false });
  const id = socialEmployeeId();
  const owner = await loadOwner(db, id);
  if (routineKey === 'trends') {
    const subjects = await count(db, "SELECT count(*)::int AS n FROM employee_notes WHERE employee = $1 AND kind = 'subject' AND is_sample = false", [id]);
    if (!owner.answers.topics && !subjects) return skip('Say what people should know you for first, on the setup page.');
    const kinds = Object.keys(TREND_LIMITS) as TrendKind[];
    const counts = await Promise.all(kinds.map((k) => trendsThisWeek(db, k)));
    return kinds.every((k, i) => counts[i] >= TREND_LIMITS[k]) ? skip('This week has all its trends.') : null;
  }
  if (routineKey === 'personal' || routineKey === 'company') {
    if (routineKey === 'company' && !owner.answers.accounts) return skip('Say which company account it writes for first, on the setup page.');
    if ((await waitingPosts(db)) >= MAX_WAITING_POSTS) return skip(`${MAX_WAITING_POSTS} posts wait for you. Approve or drop some first.`);
    const [from, to] = dayRange(tomorrow(owner.timezone), owner.timezone);
    const side = PLATFORM_KEYS.filter((k) => PLATFORMS[k].side === routineKey);
    return (await plannedOn(db, side, from, to)) ? skip(`A ${routineKey} post is planned for tomorrow already.`) : null;
  }
  if (routineKey !== 'review') return null;
  const something = await count(
    db,
    `SELECT count(*)::int AS n FROM posts WHERE (${EDITED}) OR (status = 'posted' AND is_sample = false AND posted_at > now() - interval '30 days')`,
  );
  return something ? null : skip('Nothing was posted or changed yet.');
}

// --- What the owner does on the page ---

type SendChat = (employeeId: string, body: Record<string, unknown>) => Promise<unknown>;

export async function addIdea(body: Record<string, unknown>): Promise<PostRow> {
  const idea = text(body.idea, 'The idea', 2000, 3);
  const platform = body.platform ? oneOf(body.platform, 'platform', PLATFORM_KEYS) : null;
  const first = idea.split('\n')[0].replace(/\s+/g, ' ').trim();
  return db.transaction(async (client) => {
    await lockSaving(client);
    if ((await openIdeas(client)) >= MAX_OPEN_IDEAS) throw new HttpError(409, `${MAX_OPEN_IDEAS} ideas are open already. Remove one first.`);
    const { rows } = await client.query('INSERT INTO posts (title, notes, platform, added_by_owner) VALUES ($1, $2, $3, true) RETURNING *', [
      first.length > 100 ? `${first.slice(0, 97)}...` : first, idea, platform,
    ]);
    return rows[0] as PostRow;
  });
}

function writePrompt(post: PostRow): string {
  return [
    `Write ${post.added_by_owner ? 'my' : 'the'} idea "${post.title}" (post_id ${post.id}) as a post${post.platform ? ` for ${post.platform}` : ''}.`,
    post.added_by_owner && post.notes && post.notes !== post.title ? `My notes:\n${post.notes}` : '',
    'Start with read_updates, load the post skill, use deep_work, and save it with save_post and this post_id. If a fact is missing that only I know, ask me and save nothing.',
  ].filter(Boolean).join('\n');
}

async function roomToWrite(client: Queryable): Promise<void> {
  if ((await waitingPosts(client)) >= MAX_WAITING_POSTS) throw new HttpError(409, `${MAX_WAITING_POSTS} posts wait for you already. Approve or drop some first.`);
}

export async function writeIdeaMessage(rawId: string): Promise<string> {
  const post = await getPost(idOf(rawId, 'The idea'), db);
  if (post.is_sample) throw new HttpError(409, 'This is sample data.');
  if (post.status !== 'idea') throw new HttpError(409, 'This idea was written or removed already.');
  await roomToWrite(db);
  await db.query('UPDATE posts SET auto_written_at = COALESCE(auto_written_at, now()) WHERE id = $1', [post.id]);
  return writePrompt(post);
}

// "Write it" on a trend: the trend becomes an idea on the list, and the idea is written.
export async function writeTrendMessage(rawId: string): Promise<string> {
  const id = idOf(rawId, 'The trend');
  const post = await db.transaction(async (client) => {
    await roomToWrite(client);
    const trend = (await client.query('SELECT * FROM trends WHERE id = $1 FOR UPDATE', [id])).rows[0];
    if (!trend) throw new HttpError(404, 'Trend not found.');
    if (trend.is_sample) throw new HttpError(409, 'This is sample data.');
    if (trend.status !== 'new') throw new HttpError(409, 'You already decided on this one.');
    const notes = [`From trend ${trend.id}: ${trend.url}`, `Why it worked: ${trend.why}`, `How to use it: ${trend.how}`, trend.script ? `Script: ${trend.script}` : ''].filter(Boolean).join('\n');
    const { rows } = await client.query('INSERT INTO posts (title, notes) VALUES ($1, $2) RETURNING *', [trend.title, notes]);
    await client.query("UPDATE trends SET status = 'used', post_id = $2 WHERE id = $1", [id, rows[0].id]);
    return rows[0] as PostRow;
  });
  return writePrompt(post);
}

export async function refuseTrend(rawId: string): Promise<void> {
  const { rowCount } = await db.query("UPDATE trends SET status = 'no' WHERE id = $1 AND status = 'new' AND is_sample = false", [idOf(rawId, 'The trend')]);
  if (!rowCount) throw new HttpError(409, 'You already decided on this one, or it is sample data.');
}

export async function shotAction(rawId: string, body: Record<string, unknown>): Promise<void> {
  const status = oneOf(body.status, 'status', ['done', 'skipped'] as const);
  const { rowCount } = await db.query("UPDATE shots SET status = $2, updated_at = now() WHERE id = $1 AND status = 'wanted' AND is_sample = false", [idOf(rawId, 'The request'), status]);
  if (!rowCount) throw new HttpError(409, 'This request is closed already, or it is sample data.');
}

function amount(value: unknown, field: string): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw new HttpError(400, `${field} must be a whole number.`);
  return n;
}

export async function postAction(rawId: string, body: Record<string, unknown>): Promise<PostRow> {
  const id = idOf(rawId, 'The post');
  const action = oneOf(body.action, 'action', ['remove', 'numbers'] as const);
  return db.transaction(async (client) => {
    const post = await getPost(id, client, true);
    if (post.is_sample) throw new HttpError(409, 'This is sample data. It cannot be changed.');
    if (action === 'remove') {
      if (post.status !== 'idea') throw new HttpError(409, 'Only an idea can be removed here.');
      await client.query("UPDATE posts SET status = 'skipped', updated_at = now() WHERE id = $1", [id]);
    } else {
      if (post.status !== 'posted') throw new HttpError(409, 'Numbers belong to a post that is out.');
      const url = optional(body.url, 'The link', 1000);
      if (url && !/^https:\/\/\S+$/i.test(url)) throw new HttpError(400, 'The link must start with https://');
      await client.query(
        'UPDATE posts SET impressions = $2, likes = $3, comments = $4, shares = $5, url = $6, updated_at = now() WHERE id = $1',
        [id, ...NUMBERS.map((n) => amount(body[n], n)), url],
      );
    }
    return getPost(id, client);
  });
}

export function voiceMessage(body: Record<string, unknown>): string {
  const samples = text(body.samples, 'The samples', 15_000, 200);
  return `Here are texts I wrote myself. Load the voice skill, work out how I write, and save it with remember, kind "voice". The samples are only there for the style. Take no facts from them.\n\n${samples}`;
}

// An idea the owner saved without a text is written up by itself, once. One at a time.
export async function writeSavedIdeas(sendChat: SendChat): Promise<number | null> {
  if (!claude.isConfigured()) return null;
  const id = socialEmployeeId();
  const waits = "status = 'idea' AND added_by_owner = true AND auto_written_at IS NULL AND is_sample = false";
  if (!(await count(db, `SELECT count(*)::int AS n FROM posts WHERE ${waits}`))) return null;
  const snap = await settings.getSnapshot();
  if (!snap.employees.find((e) => e.id === id)?.started || (await waitingPosts(db)) >= MAX_WAITING_POSTS) return null;
  const { rows } = await db.query<PostRow>(
    `UPDATE posts SET auto_written_at = now() WHERE auto_written_at IS NULL AND id = (SELECT id FROM posts WHERE ${waits} ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`,
  );
  if (!rows[0]) return null;
  try {
    await sendChat(id, { message: writePrompt(rows[0]) });
  } catch (err) {
    await db.query('UPDATE posts SET auto_written_at = NULL WHERE id = $1', [rows[0].id]);
    throw err;
  }
  return rows[0].id;
}

// Everything the page of the Social Media Manager shows besides the drafts.
export async function pageData(): Promise<Record<string, unknown>> {
  const id = socialEmployeeId();
  const [posts, shots, trends, month, voice, owner] = await Promise.all([
    db.query(
      `SELECT id, title, body, platform, topic, status, post_at, posted_at, url, impressions, likes, comments, shares, notes, added_by_owner, auto_written_at, is_sample, created_at, updated_at
       FROM posts ORDER BY COALESCE(posted_at, updated_at) DESC LIMIT 200`,
    ),
    db.query('SELECT * FROM shots ORDER BY updated_at DESC LIMIT 60'),
    db.query(`SELECT id, kind, title, url, numbers, why, how, script, is_sample, created_at FROM trends WHERE status = 'new' AND created_at > now() - interval '${TREND_DAYS} days' ORDER BY created_at DESC, id`),
    monthNumbers(db),
    count(db, "SELECT count(*)::int AS n FROM employee_notes WHERE employee = $1 AND kind = 'voice'", [id]),
    loadOwner(db, id),
  ]);
  return {
    posts: posts.rows,
    shots: shots.rows,
    trends: trends.rows,
    month: { counted: month.counted, needed: POSTS_FOR_AVERAGES, averages: month.averages },
    has_voice: voice > 0,
    timezone: owner.timezone,
    platforms: Object.fromEntries(PLATFORM_KEYS.map((k) => [k, { label: PLATFORMS[k].label, limit: PLATFORMS[k].limit, by_gateway: gateway.canPublish(k) }])),
    limits: { waiting: MAX_WAITING_POSTS, ideas: MAX_OPEN_IDEAS, shots: MAX_OPEN_SHOTS },
  };
}
