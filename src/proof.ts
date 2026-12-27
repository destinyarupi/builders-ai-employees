// Per-run proof tracker: records which pages were merely seen in search results
// vs actually opened (via Claude's web_fetch, including inside code execution,
// or via our server's allowlisted APIs) and verifies authors, quotes, and the Build bar.
import { HttpError } from './http';

export interface OpenedPage {
  url: string;
  normalized: string;
  text: string;
  openedAt: string;
  source: string;
}

export interface ProofInput {
  url: string;
  quote: string;
  who: string;
  proves_payment?: boolean;
  note?: string;
}

export interface VerifiedProofItem {
  url: string;
  quote: string;
  who: string;
  opened_at: string;
  proves_payment?: boolean;
  note?: string;
}

export interface FindingBarLimits {
  maxV1Days: number;
  maxMonthlyCost: number;
  usedDefaultTime: boolean;
  usedDefaultCost: boolean;
}

export const DEFAULT_MAX_V1_DAYS = 14;
export const DEFAULT_MAX_MONTHLY_COST = 20;

// Normalizes a URL for exact comparison (no partial or prefix matches).
// Preserves path and query params (sorted by key/value), strips fragments and default ports.
export function normalizeUrl(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  parsed.hash = '';
  parsed.hostname = parsed.hostname.toLowerCase();
  if ((parsed.protocol === 'https:' && parsed.port === '443') || (parsed.protocol === 'http:' && parsed.port === '80')) {
    parsed.port = '';
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, '') || '/';
  parsed.pathname = cleanPath;
  const entries = Array.from(parsed.searchParams.entries()).sort(([ak, av], [bk, bv]) =>
    ak === bk ? av.localeCompare(bv) : ak.localeCompare(bk),
  );
  parsed.search = '';
  for (const [k, v] of entries) {
    parsed.searchParams.append(k, v);
  }
  return parsed.href;
}

// Normalizes text for quote and author matching: ignores only differences in whitespace,
// straight vs curly quote marks, and letter casing.
export function normalizeQuoteText(text: string): string {
  return text
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201c\u201d\u2033]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// Checks whether a verified proof quote shows concrete evidence that people already pay
// (money, pricing, subscriptions, or recurring hours spent) rather than vague speculation.
export function quoteShowsPayment(quote: string): boolean {
  const norm = normalizeQuoteText(quote);
  if (!norm) return false;
  // Reject purely hypothetical wording if there is no concrete currency/spend/time signal.
  const concretePriceOrMoney =
    /(\$|£|€|\busd\b|\beur\b|\bgbp\b)\s*\d|\b\d+(?:\.\d+)?\s*(?:dollars?|bucks|euros?|pounds?)\b|\b\d+\s*\/\s*(?:mo|month|yr|year|seat|user)\b/i;
  const concreteSpendAction =
    /\b(paying|paid|pay\s+(?:for|around|over|about|\$|£|€)|spend|spending|spent|billed|billing|subscription|subscribed|license|licensed|pricing|price\s+(?:is|went|doubled|hiked|increased)|cost\s+us|costs\s+\$|bought|purchased|pro\s+plan|enterprise\s+plan|per\s+seat|per\s+month|a\s+month|every\s+month)\b/i;
  const concreteRecurringHours =
    /\b(\d+|several|few|many|every)\s+(?:hours?|hrs?)\s+(?:a|per|every)\s+(?:day|week|month|morning|evening)\b|\b(hours?\s+(?:every|each)\s+(?:day|week|month)|full[- ]time\s+(?:person|staff|admin))\b/i;

  if (concretePriceOrMoney.test(norm) || concreteSpendAction.test(norm) || concreteRecurringHours.test(norm)) {
    return true;
  }
  return false;
}

function extractDocumentText(doc: unknown): string {
  if (!doc || typeof doc !== 'object') return '';
  const d = doc as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof d.title === 'string' && d.title.trim()) parts.push(d.title.trim());
  if (typeof d.text === 'string' && d.text.trim()) parts.push(d.text.trim());
  if (d.source && typeof d.source === 'object') {
    const src = d.source as Record<string, unknown>;
    if (src.type === 'text' && typeof src.data === 'string') {
      parts.push(src.data);
    } else if (src.type === 'content') {
      if (typeof src.content === 'string') {
        parts.push(src.content);
      } else if (Array.isArray(src.content)) {
        for (const item of src.content) {
          if (item && typeof item === 'object' && typeof (item as { text?: unknown }).text === 'string') {
            parts.push(String((item as { text: string }).text));
          }
        }
      }
    }
  }
  if (typeof d.content === 'string' && d.content.trim()) {
    parts.push(d.content.trim());
  } else if (d.content && typeof d.content === 'object') {
    const nested = extractDocumentText(d.content);
    if (nested) parts.push(nested);
  }
  return parts.join('\n').trim();
}

export class ProofTracker {
  private readonly seen = new Set<string>();
  private readonly opened = new Map<string, OpenedPage>();

  recordSeen(url: string): void {
    const norm = normalizeUrl(url);
    if (norm) this.seen.add(norm);
  }

  recordOpened(url: string, text: string, source: string, openedAt?: string | null): void {
    const norm = normalizeUrl(url);
    if (!norm) return;
    const cleanText = String(text || '').trim();
    if (!cleanText) return;
    const ts = openedAt && !Number.isNaN(Date.parse(openedAt)) ? openedAt : new Date().toISOString();
    const existing = this.opened.get(norm);
    if (existing) {
      if (!existing.text.includes(cleanText)) {
        existing.text = `${existing.text}\n${cleanText}`;
      }
      existing.openedAt = ts;
      return;
    }
    this.opened.set(norm, {
      url: url.trim(),
      normalized: norm,
      text: cleanText,
      openedAt: ts,
      source,
    });
  }

  wasSeen(url: string): boolean {
    const norm = normalizeUrl(url);
    return norm ? this.seen.has(norm) : false;
  }

  getOpened(url: string): OpenedPage | null {
    const norm = normalizeUrl(url);
    return norm ? (this.opened.get(norm) || null) : null;
  }

  // The opened page that holds these exact words, or null. Search results never count.
  openedPageWith(test: (page: OpenedPage) => boolean): OpenedPage | null {
    for (const page of this.opened.values()) if (test(page)) return page;
    return null;
  }

  openedCount(): number {
    return this.opened.size;
  }

  // Extracts seen and opened pages strictly from Anthropic server tool result blocks.
  // Handles both direct web_fetch/web_search calls and calls executed inside Claude's
  // code execution container (when response_inclusion is 'full', the default).
  // Never trusts assistant prose blocks, and ignores web_fetch_tool_result_error blocks.
  recordFromReplyBlocks(blocks: Array<Record<string, unknown>>): void {
    for (const block of blocks) {
      if (!block || typeof block !== 'object') continue;

      if (block.type === 'web_search_tool_result') {
        const content = block.content;
        if (Array.isArray(content)) {
          for (const item of content) {
            if (item && typeof item === 'object') {
              const rec = item as Record<string, unknown>;
              if (rec.type === 'web_search_result' && typeof rec.url === 'string') {
                this.recordSeen(rec.url);
              }
            }
          }
        }
        continue;
      }

      if (block.type === 'web_fetch_tool_result') {
        const content = block.content;
        if (!content || typeof content !== 'object') continue;
        const rec = content as Record<string, unknown>;
        if (rec.type === 'web_fetch_tool_result_error') continue;
        if (rec.type !== 'web_fetch_result') continue;
        const url = typeof rec.url === 'string' ? rec.url : '';
        if (!url) continue;
        const text = extractDocumentText(rec.content);
        if (!text) continue;
        const retrievedAt = typeof rec.retrieved_at === 'string' ? rec.retrieved_at : null;
        const caller =
          block.caller && typeof block.caller === 'object' && typeof (block.caller as { type?: unknown }).type === 'string'
            ? String((block.caller as { type: string }).type)
            : 'direct';
        this.recordOpened(url, text, `web_fetch:${caller}`, retrievedAt);
      }
    }
  }

  // Validates a list of proof citations against the opened pages of THIS run.
  // Checks both the exact quote AND that the author name ("who") appears in the opened page text.
  verifyProofItems(items: ProofInput[]): VerifiedProofItem[] {
    const verified: VerifiedProofItem[] = [];
    for (const item of items) {
      if (!item || typeof item !== 'object') {
        throw new HttpError(400, 'Each proof item must be an object with url, quote, and who.');
      }
      const rawUrl = typeof item.url === 'string' ? item.url.trim() : '';
      const quote = typeof item.quote === 'string' ? item.quote.trim() : '';
      const who = typeof item.who === 'string' ? item.who.trim() : '';
      const provesPayment = item.proves_payment === true;
      const note = typeof item.note === 'string' && item.note.trim() ? item.note.trim().slice(0, 400) : undefined;

      if (!rawUrl || !/^https:\/\//i.test(rawUrl)) {
        throw new HttpError(400, `Proof link "${rawUrl || '(empty)'}" must be a full https:// URL.`);
      }
      const norm = normalizeUrl(rawUrl);
      if (!norm) {
        throw new HttpError(400, `Proof link "${rawUrl}" is not a valid URL.`);
      }

      const page = this.opened.get(norm);
      if (!page) {
        if (this.seen.has(norm)) {
          throw new HttpError(
            400,
            `Proof link "${rawUrl}" was only seen in search results and never opened in this run. Open the page first before citing it.`,
          );
        }
        throw new HttpError(
          400,
          `Proof link "${rawUrl}" was never opened in this run. Open the exact page first; partial URLs, failed fetches, and links from memory or colleagues do not count.`,
        );
      }

      if (!quote || quote.length < 8) {
        throw new HttpError(400, `Proof for "${rawUrl}" must include the exact words that matter (at least 8 characters).`);
      }
      if (quote.length > 1000) {
        throw new HttpError(400, `Proof quote for "${rawUrl}" must be 1000 characters or shorter.`);
      }
      if (!who || who.length < 2 || who.length > 120) {
        throw new HttpError(400, `Proof for "${rawUrl}" must name who said it (a public username or author, 2 to 120 characters).`);
      }

      const normPage = normalizeQuoteText(page.text);
      const normQuote = normalizeQuoteText(quote);
      if (!normQuote || !normPage.includes(normQuote)) {
        throw new HttpError(
          400,
          `The quote for "${rawUrl}" was not found in the text of the opened page. Copy the exact words from the page (only spacing, quote marks, and capitalization may differ).`,
        );
      }

      const normWho = normalizeQuoteText(who);
      if (!normWho || !normPage.includes(normWho)) {
        throw new HttpError(
          400,
          `Author "${who}" was not found in the text of the opened page "${rawUrl}". Use the exact public username or author name shown on that page.`,
        );
      }

      verified.push({
        url: rawUrl,
        quote,
        who,
        opened_at: page.openedAt,
        ...(provesPayment ? { proves_payment: true } : {}),
        ...(note ? { note } : {}),
      });
    }
    return verified;
  }
}

// Parses owner setup answers for v1 time (in days) and running cost (USD/month).
// Returns flags telling the UI when defaults (14 days / $20) were used so the owner sees it clearly.
export function parseOwnerResearchLimits(answers: Record<string, string>): FindingBarLimits {
  let maxV1Days = DEFAULT_MAX_V1_DAYS;
  let usedDefaultTime = true;
  const rawTime = (answers.v1_time || '').trim().toLowerCase();
  if (rawTime) {
    const numMatch = /(\d+(?:\.\d+)?)\s*(day|days|week|weeks|month|months)\b/.exec(rawTime);
    if (numMatch) {
      const n = Number(numMatch[1]);
      const unit = numMatch[2];
      if (Number.isFinite(n) && n > 0) {
        if (unit.startsWith('day')) maxV1Days = Math.round(n);
        else if (unit.startsWith('week')) maxV1Days = Math.round(n * 7);
        else if (unit.startsWith('month')) maxV1Days = Math.round(n * 30);
        usedDefaultTime = false;
      }
    } else if (/^\d+$/.test(rawTime) && Number(rawTime) > 0) {
      maxV1Days = Number(rawTime);
      usedDefaultTime = false;
    } else if (/\bweekend\b/.test(rawTime)) {
      maxV1Days = 2;
      usedDefaultTime = false;
    } else if (/\bone\s+week\b/.test(rawTime)) {
      maxV1Days = 7;
      usedDefaultTime = false;
    } else if (/\btwo\s+weeks\b/.test(rawTime)) {
      maxV1Days = 14;
      usedDefaultTime = false;
    } else if (/\bthree\s+weeks\b/.test(rawTime)) {
      maxV1Days = 21;
      usedDefaultTime = false;
    } else if (/\bone\s+month\b/.test(rawTime)) {
      maxV1Days = 30;
      usedDefaultTime = false;
    }
  }

  let maxMonthlyCost = DEFAULT_MAX_MONTHLY_COST;
  let usedDefaultCost = true;
  const rawCost = (answers.running_cost || '').trim().toLowerCase();
  if (rawCost) {
    const costMatch = /\$\s*(\d+(?:\.\d+)?)|\b(\d+(?:\.\d+)?)\s*(?:usd|dollars?)\b/.exec(rawCost);
    if (costMatch) {
      const n = Number(costMatch[1] ?? costMatch[2]);
      if (Number.isFinite(n) && n >= 0) {
        maxMonthlyCost = Math.round(n * 100) / 100;
        usedDefaultCost = false;
      }
    } else if (/^\d+(?:\.\d+)?$/.test(rawCost)) {
      const n = Number(rawCost);
      if (Number.isFinite(n) && n >= 0) {
        maxMonthlyCost = Math.round(n * 100) / 100;
        usedDefaultCost = false;
      }
    } else if (/\b(free|zero|nothing)\b/.test(rawCost)) {
      maxMonthlyCost = 0;
      usedDefaultCost = false;
    }
  }

  return {
    maxV1Days: Math.max(1, Math.min(365, maxV1Days)),
    maxMonthlyCost: Math.max(0, Math.min(10000, maxMonthlyCost)),
    usedDefaultTime,
    usedDefaultCost,
  };
}

export function enforceBuildVerdictBar(
  proof: VerifiedProofItem[],
  fields: {
    pay_today: string;
    v1_days: number;
    monthly_cost: number;
  },
  limits: Pick<FindingBarLimits, 'maxV1Days' | 'maxMonthlyCost'>,
): void {
  const uniquePages = new Set(proof.map((p) => normalizeUrl(p.url)).filter(Boolean));
  if (uniquePages.size < 2) {
    throw new HttpError(
      400,
      'A "build" verdict needs proof from at least two different opened pages. Open another independent page or save this idea as a "drop".',
    );
  }

  const uniquePeople = new Set(proof.map((p) => normalizeQuoteText(p.who)).filter(Boolean));
  if (uniquePeople.size < 2) {
    throw new HttpError(
      400,
      'A "build" verdict needs at least two different people describing the problem. Find a second independent person or save this idea as a "drop".',
    );
  }

  if (!fields.pay_today || fields.pay_today.trim().length < 10) {
    throw new HttpError(
      400,
      'A "build" verdict needs a clear summary of what people already pay (in money or hours) in pay_today.',
    );
  }

  const payingProofItems = proof.filter((p) => p.proves_payment === true);
  if (payingProofItems.length === 0) {
    throw new HttpError(
      400,
      'A "build" verdict needs at least one checked proof quote marked proves_payment: true that shows people already pay in money or hours.',
    );
  }
  if (!payingProofItems.some((p) => quoteShowsPayment(p.quote))) {
    throw new HttpError(
      400,
      'The proof quote marked proves_payment does not show people already paying in money or recurring hours. Cite a checked quote with real current spend, pricing, or recurring time cost.',
    );
  }

  if (!Number.isFinite(fields.v1_days) || fields.v1_days < 1) {
    throw new HttpError(400, 'A "build" verdict must specify v1_days (estimated days to build version 1).');
  }
  if (fields.v1_days > limits.maxV1Days) {
    throw new HttpError(
      400,
      `Version 1 takes ${fields.v1_days} days, which exceeds the owner's limit of ${limits.maxV1Days} days. Narrow version 1 or save this idea as a "drop".`,
    );
  }

  if (!Number.isFinite(fields.monthly_cost) || fields.monthly_cost < 0) {
    throw new HttpError(400, 'A "build" verdict must specify monthly_cost (estimated USD/month before the first customer).');
  }
  if (fields.monthly_cost > limits.maxMonthlyCost) {
    throw new HttpError(
      400,
      `Estimated running cost of $${fields.monthly_cost.toFixed(2)}/month exceeds the owner's limit of $${limits.maxMonthlyCost.toFixed(2)}/month before the first customer. Lower the stack cost or save this idea as a "drop".`,
    );
  }
}
