// Sorts an incoming email without asking Claude: a stop, a bounce, an out of office,
// a real reply, or "not clear". Only plain rules, so an email can never talk its way out.
//
// Two mistakes are not equal. Writing to someone who asked to stop is the worst one,
// so anything that looks like a stop but is not certain becomes "unclear": nothing is
// sent to that company until the owner decides.

export type MailKind = 'reply' | 'stop' | 'unclear' | 'out_of_office' | 'bounce' | 'other';

export interface MailToSort {
  from: string;
  subject: string;
  text: string;
  automatic: boolean;
}

// The line every outreach email ends with. It is removed before reading an answer,
// because many mail apps quote our own email without marking it.
export const STOP_LINE = 'Not useful? Reply "stop" and I will not write again.';

function plain(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201c\u201d\u2033]/g, '"')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, '');
}

// Keeps only what this person wrote now: no quoted older mail and no signature.
export function newWords(raw: string): string {
  const out: string[] = [];
  const lines = plain(raw).split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const pair = `${line} ${(lines[i + 1] || '').trim()}`;
    if (line === '--') break;
    if (/^-{2,}\s*(original message|forwarded message)/i.test(line)) break;
    if (/^_{8,}$/.test(line)) break;
    if (/^on\b.{4,200}\bwrote:/i.test(line) || (/^on\b/i.test(line) && /^on\b.{4,250}\bwrote:/i.test(pair))) break;
    if (/^from:\s.+/i.test(line) && /^(sent|date|to|subject):/i.test((lines[i + 1] || '').trim())) break;
    if (line.startsWith('>')) continue;
    if (line.includes(STOP_LINE)) continue;
    out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function clauses(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[.!?;:\n]+|,\s|\s-\s|\b(?:and|but|so|then)\b/)
    .map((c) => c.replace(/^[^a-z']+|[^a-z']+$/g, '').replace(/\s+/g, ' '))
    .filter(Boolean);
}

// A request, said by this person, about these emails. Checked at the start of a clause.
const POLITE =
  "(?:(?:hi|hello|hey|thanks|thank you|no thanks|no thank you|no|ok|okay|sorry|please|pls|kindly|just|again|now|immediately)\\s+)*" +
  "(?:(?:can|could|would|will) you (?:please )?|i(?:'d| would) like (?:you )?to |i (?:want|need|ask|asked|told) (?:you )?to |you (?:must|should|need to) |i(?:'d| would) prefer (?:that |if )?you )?(?:please |kindly |just )?";
const CLEAR_STOP: RegExp[] = [
  new RegExp(`^${POLITE}(?:unsubscribe|unsubscribed)(?: (?:me|us|this (?:e-?mail|address)))?(?: (?:please|now|thanks|thank you|from .*))?$`),
  new RegExp(`^${POLITE}stop$`),
  new RegExp(`^${POLITE}stop (?:please|now|this|it|thanks|thank you)$`),
  new RegExp(
    `^${POLITE}stop (?:all )?(?:e-?mailing|contacting|writing(?: to)?|messaging|spamming|bothering|pestering|sending)(?: (?:me|us|this|these|any|more|your)\\b.*)?$`,
  ),
  new RegExp(
    `^${POLITE}(?:remove|delete) (?:me|us|(?:my|our) (?:e-?mail|address|name|details|data)|this (?:e-?mail|address))\\b.*$`,
  ),
  new RegExp(`^${POLITE}take (?:me|us|(?:my|our) (?:e-?mail|address|name)) (?:off|out of|from)\\b.*$`),
  new RegExp(`^${POLITE}opt(?:ing)? (?:me |us )?out\\b.*$`),
  new RegExp(
    `^${POLITE}(?:do not|don't|never) (?:(?:e-?mail|contact|write(?: to)?|message)(?: (?:me|us|again|anymore|any more|this address)\\b.*)?|send (?:me |us )?(?:any|anything|more|these|your)\\b.*)$`,
  ),
  new RegExp(`^${POLITE}(?:no more|no further) (?:e-?mails?|messages?|contact|mails?)\\b.*$`),
  new RegExp(`^${POLITE}leave (?:me|us) alone\\b.*$`),
  new RegExp(`^${POLITE}(?:cease|cease and desist)\\b.*$`),
  /^(?:we|i) (?:do not|don't) (?:want|wish) (?:to (?:be (?:contacted|e-?mailed)|receive|get|hear)|any (?:more|further)|your (?:e-?mails?|messages?))\b.*$/,
];

// Said in the same breath as a stop, these make it a question for the owner.
const SECOND_THOUGHT = /\b(?:actually|wait|kidding|joking|tell me more|call me|phone me|ring me|instead|changed my mind)\b/;

// Words that make a message worth a second look when no clear request was found.
const LOOKS_LIKE_STOP =
  /\b(?:unsubscrib\w*|stop|opt(?:ed|ing)?[- ]?out|spam\w*|remove (?:me|us|my|our)|take (?:me|us|my|our) off|do not (?:contact|e-?mail|write)|don't (?:contact|e-?mail|write)|never (?:contact|e-?mail|write)|gdpr|can-?spam|harass\w*|report(?:ing|ed)? you|legal action|my lawyer|cease|no more e-?mails?|quit (?:e-?mailing|writing))\b/;

// Everyday sentences that hold such a word and mean something else.
const HARMLESS: RegExp[] = [
  /\b(?:can't|cannot|can not|couldn't|could not|won't|didn't|did not|never) stop \w+ing\b/g,
  /\b(?:don't|do not|never|please don't) stop\b(?! (?:by|in)\b.*unsub)/g,
  /\bstop(?:ped|ping)? (?:by|in|over|at)\b/g,
  /\b(?:one|next|first|last|full|bus|train|pit|non)[- ]stop\b/g,
  /\bnon-?stop\b/g,
  /\bstop(?:s|ped)? (?:working|loading|responding|syncing|the (?:leak|bleeding|problem|line|clock))\b/g,
  /\b(?:our|their|the|my|your) spam (?:folder|filter|box)\b/g,
  /\bin(?:to)? (?:my |the |our )?spam\b/g,
  /\b(?:how (?:do|can|could) (?:i|we)|help (?:me|us)(?: to)?|we(?: would|'d) (?:like|love|want) to|i(?: would|'d) (?:like|love) to|we want to|trying to|need to) stop \w+ing\b/g,
  /\b(?:don't|do not|please don't) (?:take|remove) (?:me|us)\b[^.!?\n]*/g,
  /\b(?:don't|do not) unsubscribe (?:me|us)\b/g,
  /\bunsubscribe (?:button|link|page|flow|form|rate|rates)\b/g,
  /\bgdpr (?:compliant|compliance|ready|page|form)\b/g,
];

const AWAY =
  /\b(?:out of (?:the )?office|automatic reply|auto-?reply|automated (?:reply|response)|autoresponder|on (?:annual |parental |maternity |paternity |sick |medical )?leave|on (?:vacation|holiday)|away from (?:my desk|the office|my e-?mail)|currently away|(?:limited|no) access to (?:my )?e-?mail|office is closed)\b/i;
const BOUNCE_SENDER = /^(?:mailer-daemon|postmaster|mail-daemon|bounces?|no-?reply-bounce)(?:[+.\-][^@]*)?@/i;
const BOUNCE_SUBJECT =
  /\b(?:undeliver(?:able|ed)|delivery (?:status notification|has failed|failure|failed)|returned (?:mail|to sender)|mail delivery (?:failed|failure|subsystem)|failure notice|message not delivered|address not found|couldn't be delivered)\b/i;
const STILL_TRYING =
  /\b(?:delay(?:ed)?|will (?:keep|continue) (?:trying|to try)|will retry|still trying|temporar(?:y|ily)|no action is required|warning message only)\b/i;

export function sortMail(mail: MailToSort): MailKind {
  const subject = plain(mail.subject).trim();
  const text = plain(mail.text);

  if (BOUNCE_SENDER.test(mail.from) || (mail.automatic && BOUNCE_SUBJECT.test(subject))) {
    const permanent = /\b5\.\d{1,3}\.\d{1,3}\b|\b55\d\b/.test(text);
    if (!permanent && (STILL_TRYING.test(subject) || STILL_TRYING.test(text))) return 'other';
    return BOUNCE_SUBJECT.test(subject) || BOUNCE_SUBJECT.test(text) || permanent ? 'bounce' : 'other';
  }

  const words = newWords(mail.text);
  const lower = words.toLowerCase();

  const awaySubject = AWAY.test(subject);
  if (mail.automatic || awaySubject) {
    // A machine wrote this. Its footer may say "unsubscribe", which is not a request to us.
    return AWAY.test(subject) || AWAY.test(words) ? 'out_of_office' : 'other';
  }

  if (/^\W*(?:unsubscribe|stop|remove me|opt out)\W*$/i.test(subject) && !lower) return 'stop';
  if (clauses(words).some((c) => CLEAR_STOP.some((re) => re.test(c)))) {
    return SECOND_THOUGHT.test(lower) ? 'unclear' : 'stop';
  }

  let rest = lower;
  for (const re of HARMLESS) rest = rest.replace(re, ' ');
  if (LOOKS_LIKE_STOP.test(rest) || /^\W*(?:unsubscribe|stop|remove me|opt out)\W*$/i.test(subject)) return 'unclear';

  // A person can type "I am out of office until Monday" by hand. With a question or a yes
  // in it, that is a real answer. Without one, it is only a notice.
  if (AWAY.test(words)) {
    const talks = /\?|\b(?:yes|sure|interested|sounds good|let's|call me|happy to|send (?:it|me|over)|tell me)\b/i.test(words);
    return talks ? 'reply' : 'out_of_office';
  }
  if (!words) return 'unclear';
  return 'reply';
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// Finds the date someone says they are back, within the next 120 days. Null when it is not said.
export function returnDate(text: string, now: Date): Date | null {
  const t = plain(text).toLowerCase();
  const day = 86_400_000;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const good = (ms: number): Date | null => (ms > today && ms <= today + 120 * day ? new Date(ms) : null);
  const lead = '(?:until|till|back(?: in the office)?(?: on)?|return(?:ing)?(?: on| to the office on)?|through)\\s+(?:\\w+day,?\\s+)?(?:the\\s+)?';

  const iso = new RegExp(`${lead}(\\d{4})-(\\d{2})-(\\d{2})`).exec(t);
  if (iso) return good(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])));

  const month = `(${MONTHS.join('|')})[a-z]*\\.?`;
  const md = new RegExp(`${lead}${month}\\s+(\\d{1,2})(?:st|nd|rd|th)?`).exec(t);
  const dm = new RegExp(`${lead}(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${month}`).exec(t);
  const m = md ? MONTHS.indexOf(md[1]) : dm ? MONTHS.indexOf(dm[2]) : -1;
  const d = md ? Number(md[2]) : dm ? Number(dm[1]) : 0;
  if (m < 0 || d < 1 || d > 31) return null;
  let ms = Date.UTC(now.getUTCFullYear(), m, d);
  if (ms <= today) ms = Date.UTC(now.getUTCFullYear() + 1, m, d);
  return good(ms);
}
