// The owner's resume: uploaded once, read by Claude, checked line by line by the owner.
// After that, every claim in an application is held against these approved lines.
import * as db from './db';
import type { Queryable } from './drafts';
import { unknownNumbers, unknownTools } from './claims';
import { HttpError } from './http';
import { EMAIL_ADDRESS, optional, text } from './owner';
import { PdfPage, unwritable } from './pdf';

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
export const MAX_RESUME_LINES = 80;
export const MIN_FITTED_LINES = 12;
export const MAX_FITTED_LINES = 20;
const MAX_TEXT = 60_000;
const MAX_ENTRIES = 30;

export const SECTIONS = ['job', 'project', 'education', 'skills', 'other'] as const;
export type Section = (typeof SECTIONS)[number];

export interface ResumeHeader {
  name: string;
  email: string | null;
  phone: string | null;
  place: string | null;
  links: string[];
}

export interface ResumeEntry {
  section: Section;
  title: string;
  company: string | null;
  place: string | null;
  dates: string | null;
  lines: Array<{ id?: number; text: string }>;
}

export interface Resume {
  id: number;
  file_name: string;
  mime: string;
  status: string;
  header: ResumeHeader;
  approved_at: Date | null;
  is_sample: boolean;
  created_at: Date;
  entries: ResumeEntry[];
}

const COLUMNS = 'id, file_name, mime, status, header, approved_at, is_sample, created_at';

async function withEntries(row: Record<string, unknown> | undefined, client: Queryable): Promise<Resume | null> {
  if (!row) return null;
  const { rows } = await client.query('SELECT * FROM resume_lines WHERE resume_id = $1 ORDER BY entry, position', [row.id]);
  const entries = new Map<number, ResumeEntry>();
  for (const l of rows as Array<ResumeEntry & { id: number; entry: number; body: string }>) {
    const entry = entries.get(l.entry) || { section: l.section, title: l.title, company: l.company, place: l.place, dates: l.dates, lines: [] };
    entry.lines.push({ id: l.id, text: l.body });
    entries.set(l.entry, entry);
  }
  return { ...(row as unknown as Resume), entries: Array.from(entries.values()) };
}

export async function approvedResume(client: Queryable): Promise<Resume | null> {
  const { rows } = await client.query(`SELECT ${COLUMNS} FROM resumes WHERE status = 'approved' AND is_sample = false`);
  return withEntries(rows[0], client);
}

export async function needResume(client: Queryable): Promise<Resume> {
  const resume = await approvedResume(client);
  if (!resume) {
    throw new HttpError(409, 'There is no approved resume yet. The owner uploads it on this page and checks the lines once. Stop here and say so.');
  }
  return resume;
}

// Everything the resume says, as one text. This is what claims are checked against.
export function resumeFacts(resume: Resume): string {
  return [
    resume.header.name,
    ...resume.entries.flatMap((e) => [e.title, e.company, e.place, e.dates, ...e.lines.map((l) => l.text)]),
  ].filter(Boolean).join('\n');
}

// What the page shows: the approved resume, and the next one when it is still being read or checked.
export async function resumePage(): Promise<{ approved: Resume | null; open: Resume | null }> {
  const { rows } = await db.query(`SELECT ${COLUMNS} FROM resumes ORDER BY is_sample, id DESC`);
  const real = rows.some((r) => !r.is_sample);
  const pick = (test: (status: string) => boolean): Record<string, unknown> | undefined =>
    rows.find((r) => r.is_sample === !real && test(String(r.status)));
  return {
    approved: await withEntries(pick((s) => s === 'approved'), db),
    open: await withEntries(pick((s) => s !== 'approved'), db),
  };
}

// --- Upload ---

export async function uploadResume(body: Record<string, unknown>): Promise<number> {
  let data: Buffer;
  let mime = 'text/plain';
  let name = 'Pasted text';
  if (body.data !== undefined) {
    name = text(body.file_name, 'The file name', 200).replace(/[\u0000-\u001f/\\]/g, ' ').trim() || 'resume.pdf';
    if (typeof body.data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.data)) throw new HttpError(400, 'The file did not arrive in one piece. Try again.');
    data = Buffer.from(body.data, 'base64');
    if (data.length > MAX_RESUME_BYTES) throw new HttpError(413, `The file is larger than ${MAX_RESUME_BYTES / 1024 / 1024} MB.`);
    if (data.subarray(0, 5).toString('latin1') !== '%PDF-') {
      throw new HttpError(400, 'That is not a PDF. In Word or Google Docs, save it as PDF first, or paste the text.');
    }
    mime = 'application/pdf';
  } else {
    data = Buffer.from(text(body.text, 'The resume text', MAX_TEXT, 200), 'utf8');
  }
  return db.transaction(async (client) => {
    // A newer upload takes the place of one that was never approved. The approved one stays in use until then.
    await client.query("DELETE FROM resumes WHERE status IN ('new', 'review') AND is_sample = false");
    const { rows } = await client.query('INSERT INTO resumes (file_name, mime, data) VALUES ($1, $2, $3) RETURNING id', [name, mime, data]);
    return Number(rows[0].id);
  });
}

export function readMessage(id: number): string {
  return `Read my resume (resume id ${id}). Open it with open_resume, copy every line as it is with save_resume_lines, and tell me in two sentences what to check. Do not search for jobs yet.`;
}

export async function openResumeId(): Promise<number> {
  const { rows } = await db.query("SELECT id FROM resumes WHERE status IN ('new', 'review') AND is_sample = false");
  if (!rows[0]) throw new HttpError(409, 'There is no new resume to read. Upload one first.');
  return Number(rows[0].id);
}

export async function openResume(attach?: (block: Record<string, unknown>) => void): Promise<string> {
  const { rows } = await db.query<{ id: number; file_name: string; mime: string; data: Buffer }>(
    "SELECT id, file_name, mime, data FROM resumes WHERE is_sample = false ORDER BY (status <> 'approved') DESC, id DESC LIMIT 1",
  );
  const row = rows[0];
  if (!row) throw new HttpError(404, 'The owner has not uploaded a resume yet.');
  if (row.mime === 'text/plain') return `Resume ${row.id}, pasted by the owner:\n\n${row.data.toString('utf8')}`;
  if (!attach) throw new HttpError(500, 'The file cannot be shown here.');
  attach({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: row.data.toString('base64') }, title: row.file_name });
  return `Resume ${row.id} (${row.file_name}) is attached. Copy its lines exactly as they are.`;
}

// --- Lines ---

function readHeader(value: unknown): ResumeHeader {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'header is required, with at least the name.');
  const h = value as Record<string, unknown>;
  const email = optional(h.email, 'The email', 320);
  if (email && !EMAIL_ADDRESS.test(email)) throw new HttpError(400, 'The email on the resume is not a valid address.');
  const links = h.links === undefined || h.links === null ? [] : h.links;
  if (!Array.isArray(links) || links.length > 6) throw new HttpError(400, 'links must be a list of up to 6.');
  return {
    name: text(h.name, 'The name', 120, 2),
    email,
    phone: optional(h.phone, 'The phone number', 60),
    place: optional(h.place, 'The place', 120),
    links: links.map((l) => text(l, 'A link', 200)),
  };
}

function readEntries(value: unknown): ResumeEntry[] {
  if (!Array.isArray(value) || !value.length) throw new HttpError(400, 'entries must be a list with at least one job or school.');
  if (value.length > MAX_ENTRIES) throw new HttpError(400, `Up to ${MAX_ENTRIES} entries.`);
  const entries = value.map((raw): ResumeEntry => {
    const e = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    if (!SECTIONS.includes(e.section as Section)) throw new HttpError(400, `section must be one of: ${SECTIONS.join(', ')}.`);
    if (!Array.isArray(e.lines)) throw new HttpError(400, 'Every entry needs a list of lines.');
    const lines = e.lines
      .map((l) => (typeof l === 'string' ? l : l && typeof l === 'object' ? (l as { text?: unknown }).text : ''))
      .filter((l) => typeof l === 'string' && l.trim())
      .map((l) => ({ text: text(l, 'A resume line', 600, 2).replace(/\s*\n\s*/g, ' ').replace(/^[\u2022*\u25cf-]\s+/, '') }));
    return {
      section: e.section as Section,
      title: text(e.title, 'The title of an entry', 160, 2),
      company: optional(e.company, 'The company', 160),
      place: optional(e.place, 'The place', 120),
      dates: optional(e.dates, 'The dates', 80),
      lines,
    };
  }).filter((e) => e.lines.length);
  const total = entries.reduce((n, e) => n + e.lines.length, 0);
  if (!total) throw new HttpError(400, 'No lines are left. Keep at least one.');
  if (total > MAX_RESUME_LINES) throw new HttpError(400, `${total} lines. ${MAX_RESUME_LINES} is the limit.`);
  return entries;
}

async function store(id: number, header: ResumeHeader, entries: ResumeEntry[], client: Queryable): Promise<void> {
  await client.query('DELETE FROM resume_lines WHERE resume_id = $1', [id]);
  for (const [i, e] of entries.entries()) {
    for (const [j, l] of e.lines.entries()) {
      await client.query(
        `INSERT INTO resume_lines (resume_id, entry, position, section, title, company, place, dates, body)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, i + 1, j + 1, e.section, e.title, e.company, e.place, e.dates, l.text],
      );
    }
  }
  await client.query('UPDATE resumes SET header = $2::jsonb WHERE id = $1', [id, JSON.stringify(header)]);
}

// Claude's reading of the file. It waits for the owner and counts for nothing until then.
export async function saveLines(input: Record<string, unknown>): Promise<string> {
  const header = readHeader(input.header);
  const entries = readEntries(input.entries);
  return db.transaction(async (client) => {
    const { rows } = await client.query("SELECT id, mime, data FROM resumes WHERE status IN ('new', 'review') AND is_sample = false FOR UPDATE");
    const row = rows[0] as { id: number; mime: string; data: Buffer } | undefined;
    if (!row) throw new HttpError(409, 'No new resume waits to be read. The approved lines can only be changed by the owner.');
    if (row.mime === 'text/plain') {
      const source = row.data.toString('utf8');
      const facts = entries.flatMap((e) => [e.dates, ...e.lines.map((l) => l.text)]).filter(Boolean).join('\n');
      const invented = [...unknownNumbers(facts, source), ...unknownTools(facts, source)];
      if (invented.length) throw new HttpError(400, `These are not in the resume: ${invented.slice(0, 10).join(', ')}. Copy the lines, do not improve them.`);
    }
    await store(row.id, header, entries, client);
    await client.query("UPDATE resumes SET status = 'review' WHERE id = $1", [row.id]);
    return JSON.stringify({ saved: true, lines: entries.reduce((n, e) => n + e.lines.length, 0), note: 'The owner checks the lines on the page now. Nothing can be claimed from them before that.' });
  });
}

// The owner checked the lines, changed some maybe, and says they are true.
export async function approveLines(body: Record<string, unknown>): Promise<Resume | null> {
  const id = Number(body.id);
  const header = readHeader(body.header);
  const entries = readEntries(body.entries);
  await db.transaction(async (client) => {
    const { rows } = await client.query('SELECT id, status, is_sample FROM resumes WHERE id = $1 FOR UPDATE', [Number.isSafeInteger(id) ? id : 0]);
    const row = rows[0] as { id: number; status: string; is_sample: boolean } | undefined;
    if (!row) throw new HttpError(409, 'This resume was replaced in the meantime. Load the page again.');
    if (row.is_sample) throw new HttpError(409, 'This is sample data. Upload your own resume first.');
    if (row.status === 'new') throw new HttpError(409, 'This resume is still being read.');
    await store(row.id, header, entries, client);
    // Only one resume counts. The old one goes, with its file.
    await client.query("DELETE FROM resumes WHERE status = 'approved' AND is_sample = false AND id <> $1", [row.id]);
    await client.query("UPDATE resumes SET status = 'approved', approved_at = now() WHERE id = $1", [row.id]);
  });
  return approvedResume(db);
}

export async function removeResume(): Promise<void> {
  await db.query('DELETE FROM resumes WHERE is_sample = false');
}

// --- The fitted resume ---

export interface FittedInput {
  headline: string;
  summary: string;
  lineIds: number[];
  skills: string[];
}

export interface FittedResume {
  data: Buffer;
  pages: number;
  entries: ResumeEntry[];
}

const PICKED: Section[] = ['job', 'project', 'other'];

export function pickLines(resume: Resume, ids: number[]): ResumeEntry[] {
  const open = resume.entries.filter((e) => PICKED.includes(e.section));
  const all = new Set(open.flatMap((e) => e.lines.map((l) => Number(l.id))));
  const wanted = new Set(ids);
  const strange = Array.from(wanted).filter((i) => !all.has(i));
  if (strange.length) throw new HttpError(400, `These line ids are not approved job, project or other lines: ${strange.join(', ')}. Use list_resume_lines.`);
  const least = Math.min(MIN_FITTED_LINES, all.size);
  if (wanted.size < least || wanted.size > MAX_FITTED_LINES) {
    throw new HttpError(400, `Pick ${least === MAX_FITTED_LINES ? least : `${least} to ${Math.min(MAX_FITTED_LINES, all.size)}`} lines. You picked ${wanted.size}.`);
  }
  const missing = open.filter((e) => e.section === 'job' && !e.lines.some((l) => wanted.has(Number(l.id))));
  if (missing.length) {
    throw new HttpError(400, `Every past job keeps at least one line, so there is no hole in the history. Missing: ${missing.map((e) => `${e.title}${e.company ? ` at ${e.company}` : ''}`).join('; ')}.`);
  }
  return resume.entries
    .map((e) => (PICKED.includes(e.section) ? { ...e, lines: e.lines.filter((l) => wanted.has(Number(l.id))) } : e))
    .filter((e) => e.lines.length);
}

function pickSkills(resume: Resume, skills: string[]): string[] {
  const facts = resume.entries.flatMap((e) => e.lines.map((l) => l.text)).join('\n').toLowerCase();
  const missing = skills.filter((s) => !facts.includes(s.toLowerCase()));
  if (missing.length) throw new HttpError(400, `These skills are not in the approved lines, word for word: ${missing.join(', ')}. Leave them out.`);
  return skills;
}

// Same lines, same words, another order and choice. Only the headline and the summary are new text,
// and those may not hold a number or a tool the approved lines do not have.
export function fitResume(resume: Resume, input: FittedInput, extraFacts: string): FittedResume {
  const facts = `${resumeFacts(resume)}\n${extraFacts}`;
  const invented = [
    ...unknownNumbers(`${input.headline}\n${input.summary}`, facts),
    ...unknownTools(input.headline, facts, true),
    ...unknownTools(input.summary, facts),
  ];
  if (invented.length) {
    throw new HttpError(400, `The headline or summary claims something that is not in the approved lines: ${Array.from(new Set(invented)).join(', ')}. Say only what is there.`);
  }
  const entries = pickLines(resume, input.lineIds);
  const skills = pickSkills(resume, input.skills);
  const h = resume.header;

  const all = [h.name, h.email, h.phone, h.place, ...h.links, input.headline, input.summary, ...skills,
    ...entries.flatMap((e) => [e.title, e.company, e.place, e.dates, ...e.lines.map((l) => l.text)])].filter(Boolean).join('\n');
  const letters = unwritable(all);
  if (letters.length) {
    throw new HttpError(400, `The PDF cannot show these characters: ${letters.slice(0, 12).join(' ')}. It writes Latin letters only. The owner can change those lines on the resume card.`);
  }

  const page = new PdfPage();
  page.text(h.name, { size: 19, bold: true, center: true });
  page.text(input.headline, { size: 11, center: true, after: 2 });
  page.text([h.email, h.phone, h.place, ...h.links].filter(Boolean).join('  |  '), { size: 9, gray: true, center: true, after: 4 });
  page.heading('Summary');
  page.text(input.summary, { after: 2 });
  if (skills.length) {
    page.heading('Skills');
    page.text(skills.join(', '), { after: 2 });
  }
  const NAMES: Record<Section, string> = { job: 'Experience', project: 'Projects', education: 'Education', skills: 'Skills', other: 'More' };
  for (const section of ['job', 'project', 'education', 'other', 'skills'] as Section[]) {
    // The full skills lines are only printed when no shorter list was picked.
    if (section === 'skills' && skills.length) continue;
    const group = entries.filter((e) => e.section === section);
    if (!group.length) continue;
    page.heading(NAMES[section]);
    for (const e of group) {
      const place = [e.company, e.place].filter(Boolean).join(', ');
      page.text(e.title, { bold: true, right: e.dates || '', keep: 30 });
      if (place) page.text(place, { size: 9.5, gray: true, after: 1 });
      for (const l of e.lines) page.text(l.text, { bullet: section !== 'education' && section !== 'skills', after: 1 });
      page.text('', { after: 4 });
    }
  }
  if (page.pageCount > 2) throw new HttpError(400, `That makes ${page.pageCount} pages. Two is the limit. Pick fewer or shorter lines.`);
  return { data: page.toBuffer(`${h.name}, resume`, h.name), pages: page.pageCount, entries };
}
