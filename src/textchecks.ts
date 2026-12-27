// Plain text rules the server applies to every draft before the owner sees it.
// "Problems" are refused, "flags" are shown on the draft. No call to Claude, no database.

const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi;
const BARE_SITE =
  /(?<![@\w./-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|net|org|io|ai|co|app|dev|biz|info|shop|store|agency|studio|tech|cloud|site|online|xyz|me|us|uk|ca|au|de|eu|example)(?:\/[^\s<>"')\]]*)?(?![\w@])/gi;
const EMAIL = /[a-z0-9._%+'-]+@(?:[a-z0-9-]+\.)+[a-z]{2,}/gi;

export function straighten(text: string): string {
  return text
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201c\u201d\u2033]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

export function findLinks(text: string): string[] {
  const noEmails = text.replace(EMAIL, ' ');
  const found = [...(noEmails.match(LINK) || []), ...(noEmails.replace(LINK, ' ').match(BARE_SITE) || [])];
  return Array.from(new Set(found.map((l) => l.replace(/[.,;:!?]+$/, ''))));
}

export function findEmails(text: string): string[] {
  return Array.from(new Set((text.match(EMAIL) || []).map((e) => e.toLowerCase())));
}

// True only when the whole address stands there, so "an@x.com" is not found inside "jan@x.com".
export function holdsEmail(text: string, email: string): boolean {
  return findEmails(text).includes(email.trim().toLowerCase());
}

export function findBlanks(text: string): string[] {
  const found = [
    ...(text.match(/\[[^\]\n]{1,60}\]/g) || []),
    ...(text.match(/\{\{?[^}\n]{1,60}\}?\}/g) || []),
    ...(text.match(/<(?:name|first ?name|last ?name|company|your [a-z ]+|insert [a-z ]+)>/gi) || []),
    ...(text.match(/_{3,}|\b(?:TODO|TBD|XXX+)\b|\bINSERT [A-Z]+/g) || []),
  ];
  return Array.from(new Set(found));
}

export function findPrices(text: string): string[] {
  return text.match(/(?:[$£€]\s?\d[\d,.]*(?:\s?k\b)?|\b\d[\d,.]*\s?(?:usd|eur|gbp|dollars?|euros?|pounds?|bucks)\b)/gi) || [];
}

export function findNumbers(text: string): string[] {
  return Array.from(new Set((text.match(/\d[\d,.]*\d|\d/g) || []).map((n) => n.replace(/,/g, ''))));
}

export function mentionsFile(text: string): boolean {
  return /\b(?:attached|attachment|attaching|enclosed|see the (?:pdf|file|deck))\b/i.test(text);
}

export function holdsList(text: string): boolean {
  const bullets = text.split('\n').filter((l) => /^\s*(?:[-*•]|\d+[.)])\s+\S/.test(l)).length;
  if (bullets >= 2) return true;
  return /\b(?:our|my) services (?:include|are)\b|\b(?:i|we) (?:offer|provide|do|specialise in|specialize in)\b[^.!?\n]*,[^.!?\n]*,[^.!?\n]*\band\b/i.test(text);
}

const HYPE = [
  'game-changing', 'game changer', 'revolutionary', 'cutting-edge', 'cutting edge', 'state-of-the-art', 'world-class',
  'best-in-class', 'next-level', 'next level', 'supercharge', 'skyrocket', 'unlock', 'unleash', 'transform your business',
  'seamless', 'seamlessly', 'synergy', 'leverage', 'disruptive', 'groundbreaking', 'turbocharge', '10x', 'effortless', 'effortlessly',
];
const STOCK = [
  'i hope this email finds you well', 'i hope this finds you well', 'hope you are doing well', "hope you're doing well",
  'i came across your', 'i stumbled upon', 'i wanted to reach out', 'just reaching out', 'reaching out because', 'just following up',
  'just checking in', 'circling back', 'touching base', 'touch base', 'bumping this', 'bump this', 'quick question',
  'pick your brain', 'low-hanging fruit', 'at your earliest convenience', 'in today\'s fast-paced', 'did you get my last email',
];

export function wordHits(text: string, list: string[]): string[] {
  const lower = ` ${straighten(text).toLowerCase()} `;
  return list.filter((p) => {
    const at = lower.indexOf(p);
    if (at < 0) return false;
    return !/[a-z0-9]/.test(lower[at - 1] || ' ') && !/[a-z0-9]/.test(lower[at + p.length] || ' ');
  });
}

// The owner's "never write" list, one item per line or comma. Short items are matched word for word.
// Longer sentences are instructions, and Claude reads those.
export function neverWriteHits(text: string, neverWrite: string): string[] {
  const items = neverWrite
    .split(/[\n,;]+/)
    .map((i) =>
      straighten(i)
        .toLowerCase()
        .replace(/^(?:[-*•]\s*)?(?:(?:and|or)\s+)?(?:(?:never|don't|do not|no|not)\s+(?:(?:mention|write|say|use|name|the words?)\s+)*)?/, '')
        .replace(/^["']+|["'.]+$/g, '')
        .trim(),
    )
    .filter((i) => i.length >= 2 && i.split(' ').length <= 5);
  return wordHits(text, Array.from(new Set(items)));
}

export function softFlags(text: string, facts: string): string[] {
  const flags: string[] = [];
  const hype = wordHits(text, HYPE);
  if (hype.length) flags.push(`Hype: ${hype.map((h) => `"${h}"`).join(', ')}`);
  const stock = wordHits(text, STOCK);
  if (stock.length) flags.push(`Stock phrase: ${stock.map((h) => `"${h}"`).join(', ')}`);
  if (/\u2014/.test(text)) flags.push('Holds a long dash, which many people read as written by a machine');
  const known = new Set(findNumbers(facts));
  const unknown = findNumbers(text).filter((n) => !known.has(n));
  if (unknown.length) {
    flags.push(`Number not in your facts or on the page: ${unknown.slice(0, 6).join(', ')}`);
  }
  return flags;
}

// The first run of words that stands the same way in the source, or null. Short quotes in quote marks are allowed.
export function copiedRun(text: string, source: string, length = 8): string | null {
  const words = (t: string): string[] => straighten(t).toLowerCase().match(/[\p{L}\p{N}']+/gu) || [];
  const theirs = words(source);
  const runs = new Set<string>();
  for (let i = 0; i + length <= theirs.length; i++) runs.add(theirs.slice(i, i + length).join(' '));
  const mine = words(straighten(text).replace(/"[^"]{1,300}"/g, ' | '));
  for (let i = 0; i + length <= mine.length; i++) {
    const run = mine.slice(i, i + length).join(' ');
    if (runs.has(run)) return run;
  }
  return null;
}

// Word overlap from 0 to 1. Used to refuse a follow-up that says the same thing again.
export function overlap(a: string, b: string): number {
  const words = (t: string): Set<string> => new Set((t.toLowerCase().match(/[\p{L}\p{N}']{4,}/gu) || []));
  const wa = words(a);
  const wb = words(b);
  if (!wa.size || !wb.size) return 0;
  let same = 0;
  for (const w of wa) if (wb.has(w)) same++;
  return same / Math.min(wa.size, wb.size);
}

// --- Reasons to write ---

export function looksLikeJobAd(url: string, words: string): boolean {
  let parsed: URL | null = null;
  try {
    parsed = new URL(url);
  } catch {
    parsed = null;
  }
  if (parsed) {
    const host = parsed.hostname.toLowerCase();
    if (/(?:^|\.)(?:indeed|glassdoor|greenhouse|lever|ashbyhq|workable|ziprecruiter|monster|totaljobs|reed|smartrecruiters|bamboohr|recruitee|personio|teamtailor|jobvite|breezy)\.[a-z.]+$/.test(host)) return true;
    if (/^(?:jobs|careers|apply)\./.test(host)) return true;
    if (/\/(?:jobs?|careers?|vacanc(?:y|ies)|job-openings?|join-us|work-with-us|open-positions)(?:\/|$|[-_?])/i.test(parsed.pathname)) return true;
  }
  return /\b(?:(?:is|are|now|we're|currently) hiring|hiring (?:a|an|for|now)|job (?:ad|post|posting|opening|description|listing)|open (?:role|position)|vacanc(?:y|ies)|apply (?:now|today|here)|join our team|(?:looking|searching) for an? [\w -]{2,40}(?:manager|assistant|developer|engineer|specialist|coordinator|executive|representative|receptionist|agent) to join)\b/i.test(words);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY = 86_400_000;

function utcDay(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function validDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return new Date(utcDay(value)).toISOString().slice(0, 10) === value;
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((utcDay(toIso) - utcDay(fromIso)) / DAY);
}

// Do the date words copied from the page ("3 December 2026", "2 weeks ago") really say this day?
export function dateWordsMatch(words: string, day: string, today: string): boolean {
  const t = straighten(words).toLowerCase();
  const [y, m, d] = day.split('-').map(Number);
  const age = daysBetween(day, today);

  if (t.includes(day)) return true;
  for (const hit of t.matchAll(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4}|\d{2})\b/g)) {
    const [a, b] = [Number(hit[1]), Number(hit[2])];
    const year = Number(hit[3]) < 100 ? 2000 + Number(hit[3]) : Number(hit[3]);
    if (year === y && ((a === m && b === d) || (a === d && b === m))) return true;
  }
  const month = `(${MONTHS.join('|')})[a-z]*\\.?`;
  const named = [
    ...Array.from(t.matchAll(new RegExp(`\\b${month}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?`, 'g')), (h) => [h[1], h[2], h[3]]),
    ...Array.from(t.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${month}(?:,?\\s+(\\d{4}))?`, 'g')), (h) => [h[2], h[1], h[3]]),
  ];
  for (const [mon, dom, year] of named) {
    if (MONTHS.indexOf(mon) + 1 !== m || Number(dom) !== d) continue;
    // A date without a year is only trusted when it can be this recent.
    if (year ? Number(year) === y : age >= 0 && age < 180) return true;
  }
  if (/\b(?:today|just now|\d+ (?:minutes?|mins?|hours?|hrs?) ago|an hour ago)\b/.test(t) && age >= 0 && age <= 1) return true;
  if (/\byesterday\b/.test(t) && age >= 0 && age <= 2) return true;
  const rel = /\b(a|an|one|two|three|four|five|six|\d{1,3})\s*(days?|d|weeks?|wks?|w|months?|mos?)\s+ago\b/.exec(t);
  if (rel) {
    const names = ['zero', 'one', 'two', 'three', 'four', 'five', 'six'];
    const n = /^\d/.test(rel[1]) ? Number(rel[1]) : Math.max(1, names.indexOf(rel[1]));
    if (rel[2].startsWith('d')) return Math.abs(age - n) <= 1;
    if (rel[2].startsWith('w')) return age >= n * 7 - 3 && age <= n * 7 + 7;
    return age >= n * 30 - 8 && age <= n * 30 + 31;
  }
  return false;
}

// --- Who a company is, whatever way it is spelled ---

// Mail providers and platforms where the address says nothing about the company.
const SHARED_HOSTS = [
  'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'yahoo.com', 'ymail.com', 'icloud.com',
  'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'gmx.de', 'gmx.net', 'web.de', 'zoho.com',
  'yandex.com', 'mail.com', 'btinternet.com', 'hotmail.co.uk', 'yahoo.co.uk', 'comcast.net', 'verizon.net', 'att.net',
  'facebook.com', 'instagram.com', 'linkedin.com', 'x.com', 'twitter.com', 'tiktok.com', 'youtube.com', 'yelp.com',
  'google.com', 'trustpilot.com', 'tripadvisor.com', 'etsy.com', 'linktr.ee', 'reddit.com', 'github.io', 'wixsite.com',
  'squarespace.com', 'weebly.com', 'wordpress.com', 'blogspot.com', 'myshopify.com', 'webflow.io', 'carrd.co', 'godaddysites.com',
  'business.site', 'netlify.app', 'vercel.app', 'pages.dev', 'notion.site',
];
const TWO_PART = /\.(?:co|com|org|net|gov|ac|edu|ltd|plc|or|ne|go)\.[a-z]{2}$/;

// "https://www.shop.acme.co.uk/x" and "jo@mail.acme.co.uk" both give "acme.co.uk".
// Null for a shared host, where the domain does not belong to one company.
export function companyDomain(urlOrEmail: string): string | null {
  let host = urlOrEmail.trim().toLowerCase();
  if (host.includes('@') && !host.includes('/')) host = host.slice(host.lastIndexOf('@') + 1);
  else {
    try {
      host = new URL(/^[a-z]+:\/\//.test(host) ? host : `https://${host}`).hostname;
    } catch {
      return null;
    }
  }
  host = host.replace(/\.$/, '');
  if (!/^[a-z0-9.-]+\.[a-z0-9-]{2,}$/.test(host)) return null;
  if (SHARED_HOSTS.some((s) => host === s || host.endsWith(`.${s}`))) return null;
  const parts = host.split('.');
  return parts.slice(TWO_PART.test(host) ? -3 : -2).join('.');
}

const LEGAL_WORDS = new Set([
  'inc', 'incorporated', 'llc', 'llp', 'lp', 'ltd', 'limited', 'plc', 'corp', 'corporation', 'co', 'company', 'gmbh', 'ag',
  'bv', 'nv', 'sa', 'sarl', 'srl', 'pty', 'pte', 'the', 'and',
]);

// "The Acme Dental Co., Ltd." and "ACME-Dental" both give "acme dental".
export function nameKey(name: string): string {
  const words = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['\u2019.]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ');
  const kept = words.filter((w) => !LEGAL_WORDS.has(w));
  return (kept.length ? kept : words).join(' ');
}

// Same letters without spaces, so "North Wind" and "Northwind" are one company.
export function sameName(a: string, b: string): boolean {
  const ka = nameKey(a).replace(/ /g, '');
  const kb = nameKey(b).replace(/ /g, '');
  return Boolean(ka) && ka === kb;
}

// The owner's "never contact" answer. Every line or comma is one item: a name, a site, or an address.
// The check errs on the safe side: "Acme" on the list also blocks "Acme Dental".
export function neverContactHit(list: string, company: string, domain: string | null, email: string | null): string | null {
  const key = nameKey(company);
  for (const raw of list.split(/[\n,;]+/)) {
    const item = raw.replace(/^\s*(?:[-*•]\s*)?(?:and\s+)?/, '').trim();
    if (!item) continue;
    if (email && holdsEmail(item, email)) return item;
    for (const site of [...findLinks(item), ...findEmails(item)]) {
      const d = companyDomain(site);
      if (d && d === domain) return item;
    }
    const itemKey = nameKey(item);
    if (!itemKey || !key) continue;
    if (sameName(item, company)) return item;
    if (key.length >= 3 && ` ${itemKey} `.includes(` ${key} `)) return item;
    if (itemKey.length >= 3 && itemKey.split(' ').length <= 4 && ` ${key} `.includes(` ${itemKey} `)) return item;
  }
  return null;
}
