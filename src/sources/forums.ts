// Official public API sources for Product Researcher (both keyless, read-only, allowlisted):
// 1. Hacker News (Algolia HN Search API: https://hn.algolia.com/api)
// 2. Stack Exchange Software Recommendations (API v2.3: https://stackexchange.com/legal/api-terms)
//    Requires visible source attribution, author name, direct link, CC BY-SA notice, and backoff respect.
// Everything else (Reddit, app reviews, other forums) goes through Claude's web_search and web_fetch.
import { errorMessage } from '../http';
import { fetchAllowedSource } from './fetch';
import { stripHtml } from './text';

export type ForumSourceKey = 'hackernews' | 'softwarerecs';

export const ALL_FORUM_SOURCES: readonly ForumSourceKey[] = ['hackernews', 'softwarerecs'];

export interface SourcePost {
  source: ForumSourceKey;
  attribution: string;
  title: string;
  url: string;
  author: string;
  createdAt: string;
  text: string;
}

export interface ForumSourceOutcome {
  source: ForumSourceKey;
  label: string;
  ok: boolean;
  posts: SourcePost[];
  error?: string;
}

const SOURCE_LABELS: Record<ForumSourceKey, string> = {
  hackernews: 'Hacker News (Algolia HN Search API)',
  softwarerecs: 'Software Recommendations (Stack Exchange, CC BY-SA)',
};

let stackExchangeBackoffUntil = 0;

async function searchHackerNews(query: string, limit: number): Promise<SourcePost[]> {
  const url = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(query)}&tags=(story,comment)&hitsPerPage=${limit}`;
  const res = await fetchAllowedSource(url);
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = JSON.parse(res.body) as {
    hits?: Array<{
      objectID?: string;
      title?: string | null;
      story_title?: string | null;
      story_text?: string | null;
      comment_text?: string | null;
      author?: string;
      created_at?: string;
    }>;
  };
  const posts: SourcePost[] = [];
  for (const hit of data.hits || []) {
    const id = hit.objectID ? String(hit.objectID) : '';
    if (!id) continue;
    const rawText = hit.comment_text || hit.story_text || '';
    const text = stripHtml(rawText);
    if (text.length < 25) continue;
    const title = stripHtml(hit.title || hit.story_title || 'Hacker News thread');
    posts.push({
      source: 'hackernews',
      attribution: 'Hacker News',
      title,
      url: `https://news.ycombinator.com/item?id=${id}`,
      author: (hit.author || 'hn_user').trim(),
      createdAt: hit.created_at || '',
      text: `${title}\n${text}`.slice(0, 2500),
    });
  }
  return posts;
}

async function searchSoftwareRecs(query: string, limit: number): Promise<SourcePost[]> {
  if (Date.now() < stackExchangeBackoffUntil) {
    throw new Error('Respecting Stack Exchange API backoff window; try again later.');
  }
  const url =
    `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=activity` +
    `&q=${encodeURIComponent(query)}&site=softwarerecs&pagesize=${limit}&filter=withbody`;
  const res = await fetchAllowedSource(url);
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = JSON.parse(res.body) as {
    backoff?: number;
    items?: Array<{
      question_id?: number;
      title?: string;
      body?: string;
      link?: string;
      creation_date?: number;
      owner?: { display_name?: string };
    }>;
  };
  if (typeof data.backoff === 'number' && data.backoff > 0) {
    stackExchangeBackoffUntil = Date.now() + Math.min(data.backoff, 300) * 1000;
  }
  const posts: SourcePost[] = [];
  for (const item of data.items || []) {
    const link = item.link || (item.question_id ? `https://softwarerecs.stackexchange.com/questions/${item.question_id}` : '');
    if (!link) continue;
    const title = stripHtml(item.title || 'Software recommendation question');
    const body = stripHtml(item.body || '');
    if (body.length < 20) continue;
    posts.push({
      source: 'softwarerecs',
      attribution: 'Software Recommendations (Stack Exchange, CC BY-SA)',
      title,
      url: link,
      author: stripHtml(item.owner?.display_name || 'se_user'),
      createdAt: item.creation_date ? new Date(item.creation_date * 1000).toISOString() : '',
      text: `${title}\n${body}`.slice(0, 2500),
    });
  }
  return posts;
}

export async function searchForums(
  query: string,
  sources: ForumSourceKey[] = [...ALL_FORUM_SOURCES],
  limitPerSource = 6,
): Promise<ForumSourceOutcome[]> {
  const unique = Array.from(new Set(sources)).filter((s): s is ForumSourceKey =>
    (ALL_FORUM_SOURCES as readonly string[]).includes(s),
  );
  const chosen = unique.length ? unique : [...ALL_FORUM_SOURCES];

  return Promise.all(
    chosen.map(async (source): Promise<ForumSourceOutcome> => {
      const label = SOURCE_LABELS[source];
      try {
        let posts: SourcePost[] = [];
        if (source === 'hackernews') posts = await searchHackerNews(query, limitPerSource);
        else if (source === 'softwarerecs') posts = await searchSoftwareRecs(query, limitPerSource);
        return { source, label, ok: true, posts };
      } catch (err) {
        return { source, label, ok: false, posts: [], error: errorMessage(err) };
      }
    }),
  );
}
