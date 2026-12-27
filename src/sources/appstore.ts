// Apple App Store 1 to 3 star customer reviews via Apple's public iTunes Search API
// and Customer Reviews RSS JSON feed (itunes.apple.com). Keyless, read-only text only.
import { fetchAllowedSource } from './fetch';

export interface AppReviewItem {
  appId: string;
  appName: string;
  rating: number;
  author: string;
  title: string;
  body: string;
  url: string;
  updatedAt: string;
}

export interface AppReviewsResult {
  appId: string;
  appName: string;
  country: string;
  reviews: AppReviewItem[];
}

function asLabel(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const lbl = (node as { label?: unknown }).label;
  return typeof lbl === 'string' ? lbl.trim() : '';
}

export async function findAppStoreApps(
  query: string,
  country = 'us',
  limit = 5,
): Promise<Array<{ appId: string; appName: string; price: string; storeUrl: string }>> {
  const cc = /^[a-z]{2}$/i.test(country) ? country.toLowerCase() : 'us';
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&country=${cc}&entity=software&limit=${limit}`;
  const res = await fetchAllowedSource(url);
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`App Store search returned HTTP ${res.status}`);
  }
  const data = JSON.parse(res.body) as {
    results?: Array<{
      trackId?: number;
      trackName?: string;
      formattedPrice?: string;
      trackViewUrl?: string;
    }>;
  };
  return (data.results || [])
    .filter((r) => typeof r.trackId === 'number' && typeof r.trackName === 'string')
    .map((r) => ({
      appId: String(r.trackId),
      appName: String(r.trackName),
      price: String(r.formattedPrice || 'Unknown'),
      storeUrl: String(r.trackViewUrl || `https://apps.apple.com/${cc}/app/id${r.trackId}`),
    }));
}

export async function readLowStarAppReviews(options: {
  appId?: string;
  query?: string;
  country?: string;
  maxStars?: number;
  limit?: number;
}): Promise<AppReviewsResult> {
  const cc = options.country && /^[a-z]{2}$/i.test(options.country) ? options.country.toLowerCase() : 'us';
  const maxStars = Math.min(3, Math.max(1, options.maxStars ?? 3));
  const limit = Math.min(25, Math.max(1, options.limit ?? 12));

  let appId = (options.appId || '').trim();
  let appName = appId ? `App ${appId}` : '';

  if (!appId) {
    const q = (options.query || '').trim();
    if (!q) throw new Error('Provide either app_id or query to read App Store reviews.');
    const matches = await findAppStoreApps(q, cc, 3);
    if (!matches.length) {
      return { appId: '', appName: q, country: cc, reviews: [] };
    }
    appId = matches[0].appId;
    appName = matches[0].appName;
  }

  if (!/^\d{4,15}$/.test(appId)) {
    throw new Error('app_id must be a numeric Apple App Store ID.');
  }

  const feedUrl = `https://itunes.apple.com/${cc}/rss/customerreviews/id=${appId}/sortBy=mostRecent/json`;
  const res = await fetchAllowedSource(feedUrl);
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`App Store reviews feed returned HTTP ${res.status}`);
  }
  const data = JSON.parse(res.body) as {
    feed?: {
      title?: { label?: string };
      entry?: Array<{
        author?: { name?: { label?: string } };
        'im:rating'?: { label?: string };
        title?: { label?: string };
        content?: { label?: string };
        updated?: { label?: string };
        id?: { label?: string };
        link?: { attributes?: { href?: string } } | Array<{ attributes?: { href?: string } }>;
      }>;
    };
  };

  const entries = Array.isArray(data.feed?.entry) ? data.feed.entry : [];
  const reviews: AppReviewItem[] = [];

  for (const entry of entries) {
    const rating = Number(asLabel(entry['im:rating']));
    if (!Number.isFinite(rating) || rating < 1 || rating > maxStars) continue;
    const title = asLabel(entry.title);
    const body = asLabel(entry.content);
    if (!body && !title) continue;
    const author = asLabel(entry.author?.name) || 'app_store_reviewer';
    let reviewUrl = '';
    if (Array.isArray(entry.link)) {
      reviewUrl = entry.link[0]?.attributes?.href || '';
    } else if (entry.link && typeof entry.link === 'object') {
      reviewUrl = entry.link.attributes?.href || '';
    }
    if (!reviewUrl || !/^https:\/\//i.test(reviewUrl)) {
      reviewUrl = `https://itunes.apple.com/${cc}/rss/customerreviews/id=${appId}/sortBy=mostRecent/json`;
    }
    reviews.push({
      appId,
      appName,
      rating,
      author,
      title,
      body: body.slice(0, 1800),
      url: reviewUrl,
      updatedAt: asLabel(entry.updated),
    });
    if (reviews.length >= limit) break;
  }

  return { appId, appName, country: cc, reviews };
}
