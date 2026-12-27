// Official public job feeds, all without a key, read-only and on the allowlist.
// What each one asks for is written down in docs/spec.md (checked 2026-12-27). In short:
// keep the link to the board, name the board, do not fetch more than a few times a day.
// The 6-hour cache in fetch.ts makes sure of the last one.
import { errorMessage } from '../http';
import { countriesIn } from '../places';
import type { PlaceFit } from '../places';
import { fetchAllowedSource } from './fetch';
import { stripHtml } from './text';

export interface FoundPost {
  source: string;
  company: string;
  title: string;
  place: string;
  pay: string | null;
  postedOn: string | null;
  // The page the owner opens. For a job board this is the board's own page, as its terms ask.
  url: string;
  // Set when the full text comes from a second call.
  detailUrl: string | null;
  body: string;
}

export interface JobSourceOutcome {
  source: string;
  ok: boolean;
  found: number;
  posts: FoundPost[];
  error?: string;
}

export interface WatchedBoard {
  kind: 'greenhouse' | 'lever' | 'lever-eu' | 'ashby';
  name: string;
}

export const MAX_WATCHED = 25;
const JOB_FEED_BYTES = 8_000_000;
const JOB_FEED_TIMEOUT_MS = 20_000;
const BODY_CHARS = 20_000;
const WATCH_AT_ONCE = 5;

type Json = Record<string, unknown>;

const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

async function getJson(url: string): Promise<unknown> {
  const res = await fetchAllowedSource(url, { maxBytes: JOB_FEED_BYTES, timeoutMs: JOB_FEED_TIMEOUT_MS });
  if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status}`);
  try {
    return JSON.parse(res.body) as unknown;
  } catch {
    throw new Error('the answer was not valid JSON');
  }
}

function listOf(data: unknown, key: string | null): Json[] {
  const found = key === null ? data : obj(data)[key];
  if (!Array.isArray(found)) throw new Error('the answer had an unexpected shape');
  return found.map(obj);
}

function day(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  // Seconds, milliseconds, or a date as text.
  const n = Number(value);
  const ms = Number.isFinite(n) ? (n > 1e11 ? n : n * 1000) : Date.parse(str(value).replace(/^(\d{4}-\d{2}-\d{2}) (\d)/, '$1T$2'));
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString().slice(0, 10) : null;
}

function payRange(min: unknown, max: unknown, currency: unknown, period: unknown): string | null {
  const [a, b] = [Number(min) || 0, Number(max) || 0];
  if (a <= 0 && b <= 0) return null;
  const money = (n: number): string => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const range = a > 0 && b > 0 && a !== b ? `${money(a)} to ${money(b)}` : money(b || a);
  return [range, str(currency), str(period) ? `(${str(period).toLowerCase()})` : ''].filter(Boolean).join(' ').trim();
}

function post(source: string, p: Omit<FoundPost, 'source' | 'detailUrl'> & { detailUrl?: string | null }): FoundPost | null {
  const clean = (t: string, max: number): string => stripHtml(t).replace(/\s+/g, ' ').trim().slice(0, max);
  const company = clean(p.company, 120);
  const title = clean(p.title, 200);
  if (!company || !title || !/^https:\/\/[^\s]+$/i.test(p.url) || p.url.length > 1000) return null;
  return {
    source, company, title, url: p.url, detailUrl: p.detailUrl || null, postedOn: p.postedOn,
    place: clean(p.place, 300), pay: p.pay ? clean(p.pay, 160) : null, body: stripHtml(p.body).slice(0, BODY_CHARS),
  };
}

const kept = (list: Array<FoundPost | null>): FoundPost[] => list.filter((p): p is FoundPost => p !== null);

// --- Job boards ---

async function himalayas(phrases: string[]): Promise<FoundPost[]> {
  const pages = await Promise.all(
    phrases.map((q) => getJson(`https://himalayas.app/jobs/api/search?q=${encodeURIComponent(q)}&sort=recent`)),
  );
  return kept(
    pages.flatMap((page) =>
      listOf(page, 'jobs').map((j) => {
        const where = arr(j.locationRestrictions).map((l) => str(l) || str(obj(l).name)).filter(Boolean);
        return post('Himalayas', {
          company: str(j.companyName), title: str(j.title), place: where.length ? `Remote: ${where.join(', ')}` : 'Remote, worldwide',
          pay: payRange(j.minSalary, j.maxSalary, j.currency, j.salaryPeriod), postedOn: day(j.pubDate),
          url: str(j.applicationLink) || str(j.guid), body: str(j.description) || str(j.excerpt),
        });
      }),
    ),
  );
}

async function remotive(): Promise<FoundPost[]> {
  return kept(
    listOf(await getJson('https://remotive.com/api/remote-jobs'), 'jobs').map((j) =>
      post('Remotive', {
        company: str(j.company_name), title: str(j.title), place: `Remote: ${str(j.candidate_required_location) || 'not said'}`,
        pay: str(j.salary) || null, postedOn: day(j.publication_date), url: str(j.url), body: str(j.description),
      }),
    ),
  );
}

async function remoteOk(): Promise<FoundPost[]> {
  // The first item is their legal notice, not a job.
  return kept(
    listOf(await getJson('https://remoteok.com/api'), null)
      .filter((j) => j.position && j.company)
      .map((j) =>
        post('Remote OK', {
          company: str(j.company), title: str(j.position), place: `Remote${str(j.location) ? `: ${str(j.location)}` : ''}`,
          pay: payRange(j.salary_min, j.salary_max, 'USD', 'yearly'), postedOn: day(j.epoch || j.date), url: str(j.url),
          body: `${str(j.description)}\n${arr(j.tags).map(str).join(', ')}`,
        }),
      ),
  );
}

async function jobicy(): Promise<FoundPost[]> {
  return kept(
    listOf(await getJson('https://jobicy.com/api/jobs?count=200'), 'jobs').map((j) =>
      post('Jobicy', {
        company: str(j.companyName), title: str(j.jobTitle), place: `Remote: ${str(j.jobGeo) || 'not said'}`,
        pay: payRange(j.salaryMin, j.salaryMax, j.salaryCurrency, j.salaryPeriod), postedOn: day(j.pubDate), url: str(j.url),
        body: str(j.jobDescription) || str(j.jobExcerpt),
      }),
    ),
  );
}

async function arbeitnow(): Promise<FoundPost[]> {
  return kept(
    listOf(await getJson('https://www.arbeitnow.com/api/job-board-api'), 'data').map((j) =>
      post('Arbeitnow', {
        company: str(j.company_name), title: str(j.title), place: `${j.remote === true ? 'Remote, ' : j.remote === false ? 'On site or hybrid, ' : ''}${str(j.location) || 'place not said'}`,
        pay: null, postedOn: day(j.created_at), url: str(j.url), body: `${str(j.description)}\n${arr(j.tags).map(str).join(', ')}`,
      }),
    ),
  );
}

// The first line of a good post reads "Company | Role | Remote (US) | $120k".
export function readHiringComment(id: string, text: string, created: unknown): FoundPost | null {
  const first = text.split('\n').find((l) => l.trim()) || '';
  const parts = first.split(/\s*[|\u2022]\s*/).map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const isPlace = (s: string): boolean =>
    /\b(?:remote|on-?site|hybrid|in[- ]office|worldwide|anywhere)\b/i.test(s) || countriesIn(s).length > 0 || /^[A-Z][\w .'-]+, [A-Z]{2}\b/.test(s);
  const isPay = (s: string): boolean => /[$\u20ac\u00a3]\s?\d|\b\d{2,3}\s?k\b/i.test(s);
  const isKind = (s: string): boolean => /^(?:full|part)[- ]?time$|^(?:contract|intern|internship|freelance)$/i.test(s) || /^https?:\/\//i.test(s);
  const rest = parts.slice(1);
  const title = rest.find((s) => !isPlace(s) && !isPay(s) && !isKind(s)) || rest.find((s) => !isPay(s) && !isKind(s));
  if (!title) return null;
  return post('Hacker News "Who is hiring"', {
    company: parts[0].replace(/\s*\(?https?:\/\/\S+\)?/g, '').replace(/\s*\([^)]*\)$/, '').trim(), title,
    place: rest.filter(isPlace).join(', ') || 'not said', pay: rest.find(isPay) || null, postedOn: day(created),
    url: `https://news.ycombinator.com/item?id=${id}`, body: text,
  });
}

async function hiringThread(phrases: string[]): Promise<FoundPost[]> {
  const stories = listOf(
    await getJson('https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=10'),
    'hits',
  );
  const thread = stories.find((s) => /who is hiring\?/i.test(str(s.title)));
  if (!thread) throw new Error('this month\'s thread was not found');
  const id = str(thread.objectID);
  const pages = await Promise.all(
    phrases.map((q) => getJson(`https://hn.algolia.com/api/v1/search?tags=comment,story_${encodeURIComponent(id)}&query=${encodeURIComponent(q)}&hitsPerPage=50`)),
  );
  return kept(
    pages.flatMap((page) =>
      listOf(page, 'hits')
        // Answers to a post are not posts.
        .filter((h) => str(h.parent_id) === id)
        // Hacker News opens a new paragraph with <p> and never closes it.
        .map((h) => readHiringComment(str(h.objectID), stripHtml(str(h.comment_text).replace(/<p>/gi, '<br>')), h.created_at)),
    ),
  );
}

// --- Job pages of companies the owner likes ---

// Finds the links to Greenhouse, Lever and Ashby job pages in what the owner wrote.
export function watchedBoards(text: string): WatchedBoard[] {
  const found = new Map<string, WatchedBoard>();
  const add = (kind: WatchedBoard['kind'], name: string): void => {
    found.set(`${kind}/${name.toLowerCase()}`, { kind, name });
  };
  for (const m of text.matchAll(/(?:boards|job-boards|boards-api)(?:\.eu)?\.greenhouse\.io\/(?:v1\/boards\/)?(?:embed\/job_board\?for=)?([\w-]+)/gi)) add('greenhouse', m[1]);
  for (const m of text.matchAll(/jobs(\.eu)?\.lever\.co\/([\w.-]+)/gi)) add(m[1] ? 'lever-eu' : 'lever', m[2].replace(/\.+$/, ''));
  for (const m of text.matchAll(/jobs\.ashbyhq\.com\/([\w.%-]+)/gi)) add('ashby', m[1].replace(/\.+$/, ''));
  return Array.from(found.values()).slice(0, MAX_WATCHED);
}

function readable(name: string): string {
  let plain = name;
  try {
    plain = decodeURIComponent(name);
  } catch {
    // Keep it as it is.
  }
  return plain.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

async function watched(board: WatchedBoard): Promise<FoundPost[]> {
  const company = readable(board.name);
  if (board.kind === 'greenhouse') {
    const root = `https://boards-api.greenhouse.io/v1/boards/${board.name}/jobs`;
    return kept(
      listOf(await getJson(root), 'jobs').map((j) =>
        post(`${company} (Greenhouse)`, {
          company: str(j.company_name) || company, title: str(j.title), place: str(obj(j.location).name), pay: null,
          postedOn: day(j.first_published || j.updated_at), url: str(j.absolute_url), detailUrl: `${root}/${str(j.id)}?pay_transparency=true`, body: '',
        }),
      ),
    );
  }
  if (board.kind === 'ashby') {
    const data = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${board.name}?includeCompensation=true`);
    return kept(
      listOf(data, 'jobs')
        .filter((j) => j.isListed !== false)
        .map((j) =>
          post(`${company} (Ashby)`, {
            company, title: str(j.title),
            place: [j.isRemote === true ? 'Remote' : str(j.workplaceType), str(j.location), ...arr(j.secondaryLocations).map((l) => str(obj(l).location))].filter(Boolean).join(', '),
            pay: str(obj(j.compensation).compensationTierSummary) || null, postedOn: day(j.publishedAt), url: str(j.jobUrl),
            body: str(j.descriptionHtml) || str(j.descriptionPlain),
          }),
        ),
    );
  }
  const host = board.kind === 'lever-eu' ? 'api.eu.lever.co' : 'api.lever.co';
  return kept(
    listOf(await getJson(`https://${host}/v0/postings/${board.name}?mode=json`), null).map((j) => {
      const cat = obj(j.categories);
      const pay = obj(j.salaryRange);
      const places = arr(cat.allLocations).map(str).filter(Boolean);
      return post(`${company} (Lever)`, {
        company, title: str(j.text), place: [str(j.workplaceType), ...(places.length ? places : [str(cat.location)]), str(j.country)].filter(Boolean).join(', '),
        pay: payRange(pay.min, pay.max, pay.currency, pay.interval), postedOn: day(j.createdAt), url: str(j.hostedUrl),
        body: [str(j.description) || str(j.descriptionPlain), ...arr(j.lists).map((l) => `${str(obj(l).text)}\n${str(obj(l).content)}`), str(j.additional) || str(j.additionalPlain)].join('\n'),
      });
    }),
  );
}

// The full text of a post whose list did not hold it. Also proves that it is still open.
export async function fetchDetail(url: string): Promise<{ body: string; pay: string | null }> {
  const j = obj(await getJson(url));
  // Greenhouse sends its HTML escaped once more.
  const body = stripHtml(stripHtml(str(j.content))).slice(0, BODY_CHARS);
  if (!body) throw new Error('the post had no text');
  const range = obj(arr(j.pay_input_ranges)[0]);
  return { body, pay: payRange(Number(range.min_cents) / 100, Number(range.max_cents) / 100, range.currency_type, '') };
}

// --- One search over everything ---

async function outcome(source: string, run: () => Promise<FoundPost[]>): Promise<JobSourceOutcome> {
  try {
    const posts = await run();
    return { source, ok: true, found: posts.length, posts };
  } catch (err) {
    return { source, ok: false, found: 0, posts: [], error: errorMessage(err) };
  }
}

export async function searchJobFeeds(phrases: string[], boards: WatchedBoard[]): Promise<JobSourceOutcome[]> {
  const feeds = await Promise.all([
    outcome('Himalayas', () => himalayas(phrases)),
    outcome('Remotive', remotive),
    outcome('Remote OK', remoteOk),
    outcome('Jobicy', jobicy),
    outcome('Arbeitnow', arbeitnow),
    outcome('Hacker News "Who is hiring"', () => hiringThread(phrases)),
  ]);
  for (let i = 0; i < boards.length; i += WATCH_AT_ONCE) {
    feeds.push(...(await Promise.all(boards.slice(i, i + WATCH_AT_ONCE).map((b) => outcome(`${readable(b.name)} (${b.kind})`, () => watched(b))))));
  }
  return feeds;
}

const SPONSORS = /\b(?:visa sponsor\w*|sponsor(?:s|ing)? (?:a |your )?(?:work )?visas?|sponsorship (?:is )?(?:available|offered|provided|possible)|relocation (?:support|package|assistance|help))\b/i;
const NO_SPONSOR = /\b(?:no|not|cannot|can't|unable to|won't|without|don't)\b[^.\n]{0,40}\bsponsor/i;

export function offersVisa(text: string): boolean {
  return SPONSORS.test(text) && !NO_SPONSOR.test(text);
}

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}+#.]+/gu) || [];

// How well a post fits the search words. 0 means: leave it out.
export function rankPost(p: FoundPost, phrases: string[], fit: PlaceFit, today: string): number {
  const title = ` ${wordsOf(p.title).join(' ')} `;
  const body = ` ${wordsOf(p.body).join(' ')} `;
  let best = 0;
  for (const phrase of phrases) {
    const words = wordsOf(phrase);
    if (!words.length) continue;
    const joined = ` ${words.join(' ')} `;
    const inTitle = words.filter((w) => title.includes(` ${w} `)).length;
    let score = 0;
    if (title.includes(joined)) score = 12;
    else if (inTitle === words.length) score = 10;
    else if (body.includes(joined)) score = 4 + inTitle * 2;
    else if (inTitle && words.every((w) => title.includes(` ${w} `) || body.includes(` ${w} `))) score = 3 + inTitle;
    best = Math.max(best, score);
  }
  if (!best) return 0;
  const age = p.postedOn ? Math.max(0, (Date.parse(today) - Date.parse(p.postedOn)) / 86_400_000) : 10;
  return best + (fit === 'yes' ? 2 : 0) + (p.pay ? 0.5 : 0) - Math.min(age, 60) / 14;
}

