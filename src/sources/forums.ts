// Public forum sources for Product Researcher (all keyless, read-only, allowlisted):
// 1. Hacker News (Algolia HN Search API: https://hn.algolia.com/api)
// 2. n8n Community Forum (Discourse JSON: https://community.n8n.io/tos)
// 3. OpenAI Developer Community (Discourse JSON: https://openai.com/policies/terms-of-use)
// 4. Stack Exchange Software Recommendations (API v2.3: https://stackexchange.com/legal/api-terms)
import { errorMessage } from '../http';
import { fetchAllowedSource } from './fetch';

export type ForumSourceKey = 'hackernews' | 'n8n' | 'openai' | 'softwarerecs';

export const ALL_FORUM_SOURCES: readonly ForumSourceKey[] = ['hackernews', 'n8n', 'openai', 'softwarerecs'];

export interface SourcePost {
  source: ForumSourceKey;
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
  hackernews: 'Hacker News (Algolia)',
  n8n: 'n8n Community',
  openai: 'OpenAI Developer Community',
  softwarerecs: 'Software Recommendations (Stack Exchange)',
};

function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function searchHackerNews(query: string, limit: number): Promise<SourcePost[]> {
  const url = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(query)}&tags=(story,comment)&hitsPerPage=${limit}`;
  const res = await fetchAllowedSource(url);
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = JSON.parse(res.body) as {
    hits?: Array<{
      objectID?: string;
      story_id?: number;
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
    const title = (hit.title || hit.story_title || 'Hacker News thread').trim();
    posts.push({
      source: 'hackernews',
      title,
      url: `https://news.ycombinator.com/item?id=${id}`,
      author: (hit.author || 'hn_user').trim(),
      createdAt: hit.created_at || '',
      text: `${title}\n${text}`.slice(0, 2500),
    });
  }
  return posts;
}

async function searchDiscourse(
  source: 'n8n' | 'openai',
  host: 'community.n8n.io' | 'community.openai.com',
  query: string,
  limit: number,
): Promise<SourcePost[]> {
  const url = `https://${host}/search.json?q=${encodeURIComponent(query)}`;
  const res = await fetchAllowedSource(url);
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = JSON.parse(res.body) as {
    topics?: Array<{ id?: number; slug?: string; title?: string; created_at?: string }>;
    posts?: Array<{
      id?: number;
      topic_id?: number;
      post_number?: number;
      username?: string;
      blurb?: string;
      cooked?: string;
      created_at?: string;
    }>;
  };
  const topicMap = new Map<number, { slug: string; title: string; createdAt: string }>();
  for (const t of data.topics || []) {
    if (typeof t.id === 'number') {
      topicMap.set(t.id, {
        slug: t.slug || 'topic',
        title: t.title || 'Community topic',
        createdAt: t.created_at || '',
      });
    }
  }
  const posts: SourcePost[] = [];
  for (const p of (data.posts || []).slice(0, limit)) {
    const tid = typeof p.topic_id === 'number' ? p.topic_id : null;
    if (!tid) continue;
    const topic = topicMap.get(tid);
    const text = stripHtml(p.cooked || p.blurb || '');
    if (text.length < 20) continue;
    const slug = topic?.slug || 'topic';
    const postNum = typeof p.post_number === 'number' && p.post_number > 1 ? `/${p.post_number}` : '';
    const title = topic?.title || 'Community post';
    posts.push({
      source,
      title,
      url: `https://${host}/t/${encodeURIComponent(slug)}/${tid}${postNum}`,
      author: (p.username || 'forum_user').trim(),
      createdAt: p.created_at || topic?.createdAt || '',
      text: `${title}\n${text}`.slice(0, 2500),
    });
  }
  return posts;
}

async function searchSoftwareRecs(query: string, limit: number): Promise<SourcePost[]> {
  const url =
    `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=activity` +
    `&q=${encodeURIComponent(query)}&site=softwarerecs&pagesize=${limit}&filter=withbody`;
  const res = await fetchAllowedSource(url);
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = JSON.parse(res.body) as {
    items?: Array<{
      question_id?: number;
      title?: string;
      body?: string;
      link?: string;
      creation_date?: number;
      owner?: { display_name?: string };
    }>;
  };
  const posts: SourcePost[] = [];
  for (const item of data.items || []) {
    const link = item.link || (item.question_id ? `https://softwarerecs.stackexchange.com/questions/${item.question_id}` : '');
    if (!link) continue;
    const title = stripHtml(item.title || 'Software recommendation question');
    const body = stripHtml(item.body || '');
    if (body.length < 20) continue;
    posts.push({
      source: 'softwarerecs',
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
        else if (source === 'n8n') posts = await searchDiscourse('n8n', 'community.n8n.io', query, limitPerSource);
        else if (source === 'openai') posts = await searchDiscourse('openai', 'community.openai.com', query, limitPerSource);
        else if (source === 'softwarerecs') posts = await searchSoftwareRecs(query, limitPerSource);
        return { source, label, ok: true, posts };
      } catch (err) {
        return { source, label, ok: false, posts: [], error: errorMessage(err) };
      }
    }),
  );
}
