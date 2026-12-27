// Every account a post can go to. The keys are the ones the database allows.
export interface Platform {
  label: string;
  side: 'personal' | 'company';
  // The most characters the platform takes in one post.
  limit: number;
  // Instagram takes no post without a picture, and the gateway sends text only.
  needsPicture?: boolean;
}

export const PLATFORMS: Record<string, Platform> = {
  linkedin_personal: { label: 'LinkedIn (you)', side: 'personal', limit: 3000 },
  linkedin_company: { label: 'LinkedIn (company)', side: 'company', limit: 3000 },
  x_personal: { label: 'X (you)', side: 'personal', limit: 280 },
  x: { label: 'X (company)', side: 'company', limit: 280 },
  instagram_personal: { label: 'Instagram (you)', side: 'personal', limit: 2200, needsPicture: true },
  instagram: { label: 'Instagram (company)', side: 'company', limit: 2200, needsPicture: true },
  threads: { label: 'Threads', side: 'personal', limit: 500 },
  newsletter: { label: 'Newsletter', side: 'company', limit: 15_000 },
  website: { label: 'Website', side: 'company', limit: 15_000 },
};

export const platformLabel = (key: string | null): string => (key && PLATFORMS[key]?.label) || key || 'No platform yet';

// X counts every link as 23 characters, and emoji and most Asian letters as two.
export function postLength(platform: string, text: string): number {
  if (!/^x(?:_|$)/.test(platform)) return Array.from(text).length;
  let links = 0;
  const rest = text.replace(/\bhttps?:\/\/\S+/gi, () => {
    links++;
    return '';
  });
  let size = links * 23;
  for (const ch of rest) {
    const c = ch.codePointAt(0) || 0;
    size += c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247) ? 1 : 2;
  }
  return size;
}
