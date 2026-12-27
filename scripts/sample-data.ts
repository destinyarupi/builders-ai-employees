// Loads or removes clearly marked, made-up sample data across all four employees.
// All sample rows carry is_sample = true and use example.com / .example addresses only.
// Usage:
//   npm run sample:load
//   npm run sample:clear
import type { PoolClient } from 'pg';
import * as db from '../src/db';
import { errorMessage } from '../src/http';
import { totalOf } from '../src/career';
import type { ScorePart } from '../src/career';
import * as resumes from '../src/resume';
import * as settings from '../src/settings';

function dayOffset(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

function isoOffset(days: number, hour = 10): string {
  const d = new Date(Date.now() + days * 86400000);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString();
}

const SAMPLE_TABLES = [
  'research_ideas',
  'trends',
  'shots',
  'posts',
  'research',
  'outreach',
  'jobs',
  'resumes',
  'passed_on',
  'employee_questions',
  'employee_drafts',
  'employee_log',
  'employee_notes',
  'employee_chats',
  'employee_threads',
];

export async function clearSampleData(): Promise<{ removed: number }> {
  if (!db.pool) throw new Error('DATABASE_URL is not set.');
  await db.migrate();
  let removed = 0;
  await db.transaction(async (client) => {
    // Preserve any sample thread that now holds real chats so ON DELETE CASCADE never removes real work.
    await client.query(
      `UPDATE employee_threads
       SET is_sample = false
       WHERE is_sample = true
         AND EXISTS (
           SELECT 1 FROM employee_chats c
           WHERE c.thread_id = employee_threads.id AND c.is_sample = false
         )`,
    );
    for (const table of SAMPLE_TABLES) {
      const res = await client.query(`DELETE FROM ${table} WHERE is_sample = true`);
      removed += res.rowCount || 0;
    }
  });
  return { removed };
}

const SAMPLE_RESUME: { header: resumes.ResumeHeader; entries: resumes.ResumeEntry[] } = {
  header: { name: 'Alex Morgan', email: 'alex@morgan.example.com', phone: null, place: 'Remote', links: ['morgan.example.com'] },
  entries: [
    {
      section: 'job', title: 'Full Stack Developer', company: 'Juniper Street Studio', place: 'Remote', dates: '2023 to 2026',
      lines: [
        'Built 6 internal tools in TypeScript and Node.js for clinics and shops, each with its own Postgres database.',
        'Moved 4 client apps from hand-made servers to Docker Compose, with a health check and daily backups.',
        'Wrote the integration tests that run on GitHub Actions before every release.',
        'Cut the load time of the busiest report from 9 seconds to under 1 with two Postgres indexes.',
        'Showed clients a working version every Friday and changed it with them on the call.',
      ].map((text) => ({ text })),
    },
    {
      section: 'job', title: 'Support Engineer', company: 'Oakline Hosting', place: 'Remote', dates: '2020 to 2023',
      lines: [
        'Answered about 30 customer tickets a day and wrote the fix into the help pages.',
        'Built a small Python script that sorted new tickets and saved the team an hour each morning.',
        'Took part in the weekend shift that watched 200 servers.',
        'Trained 3 new colleagues.',
      ].map((text) => ({ text })),
    },
    {
      section: 'project', title: 'Open source booking form', company: null, place: null, dates: '2025',
      lines: ['Published a booking form without a framework, written in TypeScript.', 'Answers every issue within two days.', 'Added keyboard control and screen reader labels to every field.'].map((text) => ({ text })),
    },
    { section: 'education', title: 'BSc Computer Science', company: 'Example State University', place: null, dates: '2016 to 2020', lines: [{ text: 'Final project: a timetable planner for 12 schools.' }] },
    { section: 'skills', title: 'Skills', company: null, place: null, dates: null, lines: [{ text: 'TypeScript, Node.js, Postgres, SQL, Docker, GitHub Actions, Python, HTML, CSS' }] },
  ],
};

type SampleParts = Record<ScorePart, { score: number; why: string }>;

interface SampleJob {
  company: string;
  title: string;
  site: string;
  source: string;
  pay: string | null;
  place: string;
  postedDaysAgo: number;
  status: string;
  parts: SampleParts;
  gap: string;
  why?: string;
  next: string;
  contact?: { name: string; role: string; email: string };
  appliedDaysAgo?: number;
  dueInDays?: number;
  prepared?: boolean;
  resume?: { headline: string; summary: string };
  mail?: { subject: string; body: string };
  drafts?: Array<{ kind: string; step?: string; subject?: string; body: string; notes?: string; flags?: string[] }>;
}

const parts = (resume: [number, string], role: [number, string], pay: [number, string], warnings: [number, string], culture: [number, string]): SampleParts => {
  const one = ([score, why]: [number, string]): { score: number; why: string } => ({ score, why });
  return { resume: one(resume), role: one(role), pay: one(pay), warnings: one(warnings), culture: one(culture) };
};

const SAMPLE_JOBS: SampleJob[] = [
  {
    company: 'Cedar Ridge Software', title: 'Full Stack TypeScript Engineer', site: 'https://cedarridge.example.com', source: 'Sample board',
    pay: '$95,000 to $115,000 a year', place: 'Remote, worldwide', postedDaysAgo: 3, status: 'saved', prepared: true,
    parts: parts(
      [4, 'TypeScript, Node.js, Postgres and Docker are all proven. Kubernetes is not.'],
      [5, 'The whole week is internal tools for customers, the work you do now.'],
      [4, 'The lower end is what you ask for.'],
      [5, 'Named team, clear duties, clear steps.'],
      [3, 'Nothing public about how they work.'],
    ),
    gap: 'They would like some Kubernetes. Your lines show Docker Compose only.',
    next: 'Check it, submit the form yourself, then press I applied.',
    resume: {
      headline: 'Full Stack Developer, TypeScript and Postgres',
      summary: 'Builds internal tools that people use every day, from the database to the page. Tests run before every release, and clients see a working version every week.',
    },
    drafts: [
      {
        kind: 'letter',
        body: 'Hello Jordan,\n\nYour post says the hard part is not the code but the ten people who each keep their own spreadsheet. That is the part I like.\n\nAt Juniper Street Studio I built 6 internal tools in TypeScript and Node.js, each on its own Postgres database. Clients saw a working version every Friday, and we changed it together on the call. One report took 9 seconds to load. Two indexes brought it under 1.\n\nYou mention Kubernetes. I have not run it. I package every app with Docker Compose, with a health check and daily backups, and I would learn yours in the first weeks.\n\nI can talk any afternoon this week.',
        notes: 'Be ready for a question about Kubernetes. The name Jordan Patel is from the post.',
      },
      {
        kind: 'answers',
        body: 'Why do you want to work here?\nYou build tools for people who are tired of spreadsheets, and you let them try it early. I have worked that way for three years.\n\nAre you authorized to work in your country without sponsorship?\nYes\n\nWhen could you start?\nYour call',
        flags: ['Only you can answer: "When could you start?"', 'Check this one yourself: "Are you authorized to work in your country without sponsorship?"'],
      },
    ],
    contact: { name: 'Jordan Patel', role: 'Head of Engineering', email: 'jordan@cedarridge.example.com' },
  },
  {
    company: 'Lantern Clinics', title: 'Internal Tools Developer', site: 'https://lantern.example.com', source: 'Sample board',
    pay: null, place: 'Remote, Europe and Africa', postedDaysAgo: 1, status: 'saved',
    parts: parts([4, 'All must-haves but one are proven.'], [4, 'Mostly building, some support.'], [3, 'The post does not say the pay.'], [5, 'None seen.'], [4, 'Four-day week, written in the post.']),
    gap: 'They ask for health care experience. Your clinic tools come close.', next: 'Press Prepare it, or wait for the next morning.',
  },
  {
    company: 'Fernway Logistics', title: 'Backend Developer', site: 'https://fernway.example.com', source: 'Sample board',
    pay: '$50 an hour', place: 'Remote, worldwide', postedDaysAgo: 12, status: 'applied', prepared: true, appliedDaysAgo: 8, dueInDays: 0,
    parts: parts([4, 'Node.js and Postgres are proven, message queues are not.'], [4, 'APIs all day.'], [5, 'Above what you ask.'], [4, 'The team size is not said.'], [3, 'Unknown.']),
    gap: 'Message queues.', next: 'You applied. A follow-up is written after 5 working days without an answer.',
    contact: { name: 'Priya Shah', role: 'Recruiter', email: 'priya@fernway.example.com' },
    drafts: [
      {
        kind: 'email', step: 'followup', subject: 'Backend Developer, my application',
        body: 'Hi Priya,\n\nI applied for the Backend Developer role last week. One thing I left out: the slowest report at my last job went from 9 seconds to under 1 with two Postgres indexes, and your post talks about slow tracking pages.\n\nIs that still the first problem for the new person?',
      },
    ],
  },
  {
    company: 'Blue Harbor Labs', title: 'Product Engineer', site: 'https://blueharbor.example.com', source: 'Sample board',
    pay: '$105,000 a year', place: 'Remote, worldwide', postedDaysAgo: 16, status: 'interview', prepared: true, appliedDaysAgo: 11,
    parts: parts([4, 'Everything but design work is proven.'], [5, 'Small team, whole features.'], [4, 'In your range.'], [5, 'None.'], [4, 'They publish how they work.']),
    gap: 'Design work in Figma.', next: 'Call on Tuesday at 15:00 with Lena Fox.',
    contact: { name: 'Lena Fox', role: 'Founder', email: 'lena@blueharbor.example.com' },
    mail: { subject: 'Your application', body: 'Hi Alex,\n\nThanks for the clear letter. Do you have time for a 30 minute call on Tuesday at 15:00?\n\nLena' },
  },
  {
    company: 'Quarry Metrics', title: 'Dashboard Developer', site: 'https://quarry.example.com', source: 'Sample board',
    pay: '$70,000 a year', place: 'Remote, worldwide', postedDaysAgo: 24, status: 'rejected', prepared: true, appliedDaysAgo: 18,
    parts: parts([4, 'Close match.'], [4, 'Mostly dashboards.'], [3, 'A little low.'], [5, 'None.'], [4, 'Good reviews from staff.']),
    gap: 'none', next: 'They said no.',
  },
];

async function addSampleJobs(client: PoolClient): Promise<number> {
  const saved = await client.query<{ id: number }>(
    `INSERT INTO resumes (file_name, mime, data, status, header, approved_at, is_sample) VALUES ('sample-resume.txt', 'text/plain', $1, 'approved', $2::jsonb, now(), true) RETURNING id`,
    [Buffer.from('Sample resume of a made-up person.'), JSON.stringify(SAMPLE_RESUME.header)],
  );
  const entries: resumes.ResumeEntry[] = [];
  for (const [i, e] of SAMPLE_RESUME.entries.entries()) {
    const lines: Array<{ id: number; text: string }> = [];
    for (const [j, l] of e.lines.entries()) {
      const row = await client.query<{ id: number }>(
        'INSERT INTO resume_lines (resume_id, entry, position, section, title, company, place, dates, body) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id',
        [saved.rows[0].id, i + 1, j + 1, e.section, e.title, e.company, e.place, e.dates, l.text],
      );
      lines.push({ id: row.rows[0].id, text: l.text });
    }
    entries.push({ ...e, lines });
  }
  const resume: resumes.Resume = {
    id: saved.rows[0].id, file_name: 'sample-resume.txt', mime: 'text/plain', status: 'approved', header: SAMPLE_RESUME.header, approved_at: null, is_sample: true, created_at: new Date(), entries,
  };
  const lineIds = entries.filter((e) => e.section === 'job' || e.section === 'project').flatMap((e) => e.lines.map((l) => Number(l.id)));
  let added = 1;
  for (const j of SAMPLE_JOBS) {
    const applied = j.appliedDaysAgo === undefined ? null : isoOffset(-j.appliedDaysAgo, 9);
    const post = `${j.title}\n\nWe are ${j.company}. This is a made-up post, so that you can see how a saved job looks.\n\nPlace: ${j.place}\n${j.pay ? `Pay: ${j.pay}` : 'Pay is not in the post.'}`;
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO jobs (company, title, contact, contact_role, email, url, source, status, pay, place, posted_on, score, score_parts, gap, why, post_text, next_step,
         prepared_at, sent_on, due_at, is_sample)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14, $15, $16, $17, $18, $19::timestamptz::date, $20, true) RETURNING id`,
      [
        j.company, j.title, j.contact?.name || null, j.contact?.role || null, j.contact?.email || null, `${j.site}/careers`, j.source, j.status, j.pay, j.place,
        dayOffset(-j.postedDaysAgo), totalOf(j.parts) / 100, JSON.stringify(j.parts), j.gap, j.why || null, post, j.next,
        j.prepared ? applied || isoOffset(0, 7) : null, applied, j.dueInDays === undefined ? null : isoOffset(j.dueInDays, 7),
      ],
    );
    const id = rows[0].id;
    added += 1;
    if (j.resume) {
      const fitted = resumes.fitResume(resume, { ...j.resume, lineIds, skills: ['TypeScript', 'Node.js', 'Postgres', 'Docker', 'GitHub Actions'] }, '');
      await client.query('INSERT INTO job_resumes (job_id, file_name, data, headline, summary, lines) VALUES ($1, $2, $3, $4, $5, $6::jsonb)', [
        id, 'Alex-Morgan-Cedar-Ridge-Software-resume.pdf', fitted.data, j.resume.headline, j.resume.summary, JSON.stringify(fitted.entries),
      ]);
    }
    if (j.mail) {
      await client.query(
        "INSERT INTO job_mail (job_id, mail_ref, sender, subject, body, kind, handled, received_at) VALUES ($1, $2, $3, $4, $5, 'mail', false, $6)",
        [id, `sample-job-${id}`, j.contact?.email || '', j.mail.subject, j.mail.body, isoOffset(-1, 11)],
      );
    }
    for (const d of j.drafts || []) {
      await client.query(
        `INSERT INTO employee_drafts (employee, kind, step, target_table, target_id, recipient, subject, body, notes, flags, sources, status, is_sample)
         VALUES ('career', $1, $2, 'jobs', $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, 'waiting', true)`,
        [
          d.kind, d.step || null, id, d.kind === 'email' ? j.contact?.email || null : null, d.subject || null, d.body, d.notes || null, JSON.stringify(d.flags || []),
          JSON.stringify([{ url: `${j.site}/careers`, label: j.company, note: 'The job post' }]),
        ],
      );
      added += 1;
    }
  }
  return added;
}

interface SampleCompany {
  company: string;
  contact: string;
  role: string;
  email: string;
  site: string;
  kind: 'complaint' | 'broken' | 'funding' | 'change';
  reason: string;
  quote: string;
  daysAgo: number;
  status: string;
  next?: string;
  hold?: string;
  sentDaysAgo?: number;
  followUps?: number;
  dueInDays?: number;
  repliedDaysAgo?: number;
  callDaysAgo?: number;
  wonDaysAgo?: number;
  stopped?: boolean;
  bounced?: boolean;
  mail?: { kind: string; body: string };
  draft?: {
    step: 'first' | 'followup' | 'reply';
    status: 'waiting' | 'unsure';
    subject: string;
    body: string;
    flags?: string[];
    previous?: { subject: string; body: string; recipient: string; note: string };
    error?: string;
  };
}

// One made-up company for every state an owner can meet on the page.
const SAMPLE_COMPANIES: SampleCompany[] = [
  {
    company: 'Alder Street Bikes', contact: 'Tomas Reyes', role: 'Owner', email: 'tomas@alderstreet.example', site: 'https://alderstreet.example',
    kind: 'complaint', reason: 'Two customers wrote that repair status calls go unanswered for days.', quote: 'Called four times to ask if my bike was ready.', daysAgo: 6, status: 'to_contact',
    draft: {
      step: 'first', status: 'waiting', subject: 'The unanswered repair calls',
      body: 'Hi Tomas,\n\nA customer wrote last week that they called four times to ask if their bike was ready.\n\nI build small status pages that text people when a repair is done. A setup like that costs $400.\n\nShould I sketch one for your shop?',
      flags: ['It names a price: "$400". Is that right?'],
    },
  },
  {
    company: 'Juniper Lane Bakery', contact: 'Priya Nair', role: 'Founder', email: 'priya@juniperlane.example', site: 'https://juniperlane.example',
    kind: 'change', reason: 'They opened a second shop and take wholesale orders by phone.', quote: 'Our second shop on Mill Road is open.', daysAgo: 12, status: 'sent', sentDaysAgo: 5, followUps: 0,
    next: 'First follow-up waits for you',
    draft: {
      step: 'followup', status: 'waiting', subject: 'Re: Wholesale orders for two shops',
      body: 'Hi Priya,\n\nOne idea for the new shop: a single order form that splits the baking list per shop at 6 in the evening.\n\nI can show it with your own menu. Worth a look?',
      previous: {
        subject: 'Re: Wholesale orders for two shops', recipient: 'priya@juniperlane.example', note: 'Shorter, and say what they get.',
        body: 'Hi Priya,\n\nI wanted to come back to my last email about the new shop and the wholesale orders that you take by phone.\n\nI can show it with your own menu. Worth a look?',
      },
    },
  },
  {
    company: 'Brightwater Physio', contact: 'Owen Clarke', role: 'Practice manager', email: 'owen@brightwater.example', site: 'https://brightwater.example',
    kind: 'broken', reason: 'The online intake form shows an error after the last step.', quote: 'Something went wrong. Please try again.', daysAgo: 4, status: 'to_contact',
    next: 'Check if the first email arrived',
    draft: {
      step: 'first', status: 'unsure', subject: 'Your intake form stops at the last step',
      body: 'Hi Owen,\n\nI filled in your intake form with test data and the last step shows an error, so the answers never leave the page.\n\nWant me to send a short clip of it?',
      error: 'The gateway did not answer in time.',
    },
  },
  {
    company: 'Copperline Movers', contact: 'Dana Whitfield', role: 'Operations lead', email: 'dana@copperline.example', site: 'https://copperline.example',
    kind: 'complaint', reason: 'Reviews mention quotes that arrive after the moving day.', quote: 'The quote came two days after we had moved.', daysAgo: 15, status: 'replied', sentDaysAgo: 8, followUps: 1, repliedDaysAgo: 1,
    next: 'Decide: do they want you to stop?', hold: 'Their answer is not clear.',
    mail: { kind: 'unclear', body: 'Not now, we are in the middle of a big move ourselves. Maybe stop by again in spring?' },
  },
  {
    company: 'Fernhill Vets', contact: 'Grace Osei', role: 'Owner', email: 'grace@fernhill.example', site: 'https://fernhill.example',
    kind: 'broken', reason: 'The emergency number on the contact page is out of date.', quote: 'Emergency line: see our old website.', daysAgo: 20, status: 'call', sentDaysAgo: 11, followUps: 1, repliedDaysAgo: 6, callDaysAgo: 2,
    next: 'Prepare the call', mail: { kind: 'reply', body: 'Good catch, thank you. Can we talk on Thursday afternoon?' },
  },
  {
    company: 'Oakmere Interiors', contact: 'Lena Fischer', role: 'Founder', email: 'lena@oakmere.example', site: 'https://oakmere.example',
    kind: 'change', reason: 'They moved their catalog to a new shop system.', quote: 'Welcome to our new shop.', daysAgo: 40, status: 'won', sentDaysAgo: 30, followUps: 0, repliedDaysAgo: 28, callDaysAgo: 24, wonDaysAgo: 3,
    next: 'Work together',
  },
  {
    company: 'Pinecrest Tutors', contact: 'Samir Haddad', role: 'Director', email: 'samir@pinecrest.example', site: 'https://pinecrest.example',
    kind: 'funding', reason: 'They received a grant to open evening classes.', quote: 'The grant lets us open evening classes.', daysAgo: 25, status: 'closed', sentDaysAgo: 14, followUps: 0, repliedDaysAgo: 13, stopped: true,
    next: 'They asked you to stop', mail: { kind: 'stop', body: 'Please take us off your list.' },
  },
];

async function addSampleCompanies(client: PoolClient): Promise<number> {
  let added = 0;
  const at = (daysAgo: number | undefined): string | null => (daysAgo === undefined ? null : isoOffset(-daysAgo, 9));
  for (const c of SAMPLE_COMPANIES) {
    const row = await client.query<{ id: number }>(
      `INSERT INTO outreach (
         company, title, contact, contact_role, email, email_source, url, source, status, reason, reason_kind, reason_on, reason_url, reason_quote,
         next_step, hold, sent_on, last_sent_at, follow_up_count, due_at, replied_at, call_at, won_at, stopped, stopped_at, bounced, is_sample
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'Company website', $8, $9, $10, $11, $6, $12, $13, $14, $15::timestamptz::date, $15, $16, $17, $18, $19, $20, $21,
         CASE WHEN $21 THEN $18::timestamptz END, $22, true)
       RETURNING id`,
      [
        c.company, c.reason, c.contact, c.role, c.email, `${c.site}/about`, c.site, c.status, c.reason, c.kind, dayOffset(-c.daysAgo), c.quote,
        c.next || null, c.hold || null, at(c.sentDaysAgo), c.followUps || 0, c.dueInDays === undefined ? null : dayOffset(c.dueInDays),
        at(c.repliedDaysAgo), at(c.callDaysAgo), at(c.wonDaysAgo), Boolean(c.stopped), Boolean(c.bounced),
      ],
    );
    added += 1;
    const id = row.rows[0].id;
    const sent: Array<[string, number]> = [];
    if (c.sentDaysAgo !== undefined) {
      sent.push(['first', c.sentDaysAgo + (c.followUps ? 4 : 0)]);
      if (c.followUps) sent.push(['followup', c.sentDaysAgo]);
    }
    for (const [step, daysAgo] of sent) {
      const body = `Hi ${c.contact.split(' ')[0]},\n\n${c.reason}\n\nShould I show you one way to fix it?`;
      await client.query(
        `INSERT INTO employee_drafts (employee, kind, step, target_table, target_id, recipient, account, subject, body, sent_text, status, sent_at, is_sample)
         VALUES ('outreach', 'email', $1, 'outreach', $2, $3, 'Default mailbox', $4, $5, $5, 'sent', $6, true)`,
        [step, id, c.email, step === 'first' ? `A note for ${c.company}` : `Re: A note for ${c.company}`, body, at(daysAgo)],
      );
      added += 1;
    }
    if (c.mail) {
      await client.query(
        `INSERT INTO outreach_mail (outreach_id, mail_ref, sender, subject, body, kind, answered, received_at) VALUES ($1, $2, $3, $4, $5, $6, false, $7)`,
        [id, `sample-${id}`, c.email, `Re: A note for ${c.company}`, c.mail.body, c.mail.kind, at(c.repliedDaysAgo ?? 1)],
      );
    }
    if (c.draft) {
      const d = c.draft;
      await client.query(
        `INSERT INTO employee_drafts (employee, kind, step, target_table, target_id, recipient, account, subject, body, flags, previous, version, send_error, status, sources, is_sample)
         VALUES ('outreach', 'email', $1, 'outreach', $2, $3, 'Default mailbox', $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11::jsonb, true)`,
        [
          d.step, id, c.email, d.subject, d.body, JSON.stringify(d.flags || []), d.previous ? JSON.stringify(d.previous) : null, d.previous ? 2 : 1, d.error || null, d.status,
          JSON.stringify([{ url: `${c.site}/about`, label: c.company, note: c.quote }]),
        ],
      );
      added += 1;
    }
  }
  return added;
}

export async function loadSampleData(): Promise<{ added: number }> {
  if (!db.pool) throw new Error('DATABASE_URL is not set.');
  await db.migrate();
  await settings.ensureRoutines();
  await clearSampleData();

  let added = 0;

  await db.transaction(async (client) => {
    // 1. Product Researcher sample finding (build), sample drop, thread, chat, watchlist note, and log
    const resFinding = await client.query<{ id: number }>(
      `INSERT INTO research (
         title, who, problem, how_often, cost_to_them, example, case_against,
         proof, pay_today, rivals, pricing, v1_days, monthly_cost, build_scope, build_stack, build_steps,
         build_by_owner, launch_where, launch_posts, verdict, verdict_why, status, notes, is_sample
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,true)
       RETURNING id`,
      [
        'Shared invoice intake monitor for small bakeries',
        'Independent wholesale bakeries with 5 to 20 staff',
        'Wholesale orders arrive in mixed emails and PDFs every morning and get retyped into accounting sheets by hand.',
        'Every weekday morning before 07:00',
        'Roughly 45 minutes a day plus missed line items on busy weekends',
        'Sample thread: a bakery owner described re-entering 18 cafe standing orders every Friday.',
        'Accounting suites could add simpler email parsing, and some owners resist changing morning habits.',
        JSON.stringify([
          {
            url: 'https://forum.example.com/threads/bakery-order-sheets',
            who: 'sample_baker_ops',
            opened_at: isoOffset(-1, 8),
            quote: 'Sample post 1: we still copy cafe orders from email into spreadsheets before dawn.',
            note: 'Confirms daily manual order entry pain.',
          },
          {
            url: 'https://reviews.example.com/app/wholesale-helper',
            who: 'sample_cafe_owner',
            opened_at: isoOffset(-1, 8),
            proves_payment: true,
            quote: 'Sample review 2: paying $89/month and it still misses PDF attachments.',
            note: 'Confirms willingness to pay and incumbent gap.',
          },
        ]),
        'Owners already pay $49 to $99/month for generic order portals that cafes refuse to log into.',
        'Generic B2B portals require buyers to create logins; spreadsheets break when formats change.',
        'Start at $29/month per bakery with a 14-day trial.',
        10,
        12,
        'Version 1 watches one inbox, extracts order lines into a review queue, and exports one CSV for billing. Leaves out multi-location routing and ERP sync.',
        'Node 22, Postgres 17, one mailbox webhook. Runs under $12/month on a single small server.',
        '- Day 1-3: inbox parser and order review screen\n- Day 4-6: one-click CSV export and discrepancy flags\n- Day 7-10: test with three sample order formats',
        'Talk to two local wholesale bakers to verify their CSV column format.',
        'Small food business forums and bakery trade newsletters.',
        'Post 1: Why cafes ignore supplier portals.\nPost 2: Turning messy morning order emails into one clean sheet.',
        'build',
        'Two opened sample sources, clear willingness to pay, buildable in 10 days under $20/month.',
        'new',
        'Clearly marked sample research report.',
      ],
    );
    added++;

    await client.query(
      `INSERT INTO research (
         title, who, problem, case_against, proof, verdict, verdict_why, status, notes, is_sample
       ) VALUES ($1,$2,$3,$4,$5::jsonb,'drop',$6,'dropped',$7,true)`,
      [
        'Automated receipt scanner for solo freelancers',
        'Solo freelancers tracking monthly expenses',
        'Manual receipt entry before quarterly tax filings.',
        'Every major accounting app already bundles receipt OCR for free, and switching costs are high.',
        JSON.stringify([
          {
            url: 'https://forum.example.com/threads/receipt-ocr-complaints',
            who: 'sample_freelancer',
            opened_at: isoOffset(-2, 8),
            quote: 'Sample post: my accounting app already scans receipts, I just wish it were faster.',
          },
        ]),
        'Dropped: bundled free inside existing accounting suites with weak standalone willingness to pay.',
        'Clearly marked sample dropped idea.',
      ],
    );
    added++;

    const rThread = await client.query<{ id: number }>(
      `INSERT INTO employee_threads (employee, title, kind, is_sample)
       VALUES ('researcher', 'Friday report: Wholesale order monitor', 'routine', true) RETURNING id`,
    );
    await client.query(
      `INSERT INTO employee_chats (thread_id, employee, routine_key, question, answer, status, steps, cost, is_sample, asked_at, finished_at)
       VALUES ($1, 'researcher', 'research', 'Run weekly product research report', $2, 'done', $3::jsonb, 0.14, true, $4, $4)`,
      [
        rThread.rows[0].id,
        `Saved finding #${resFinding.rows[0].id}: Shared invoice intake monitor for small bakeries (verdict: build). Every proof link was opened during this sample run.`,
        JSON.stringify([
          { label: 'Thinking', at: isoOffset(-1, 8) },
          { label: 'Searching the web for "wholesale bakery order spreadsheets"', at: isoOffset(-1, 8) },
          { label: 'Reading forum.example.com/threads/bakery-order-sheets', at: isoOffset(-1, 8) },
          { label: 'Switching to deep work', at: isoOffset(-1, 8) },
        ]),
        isoOffset(-1, 8),
      ],
    );
    // Sample failed chat so owners and screenshots can see error handling + Try again.
    const rFailedThread = await client.query<{ id: number }>(
      `INSERT INTO employee_threads (employee, title, kind, is_sample)
       VALUES ('researcher', 'Compare pricing of B2B order portals', 'chat', true) RETURNING id`,
    );
    await client.query(
      `INSERT INTO employee_chats (thread_id, employee, question, answer, status, steps, cost, error, is_sample, asked_at, finished_at)
       VALUES ($1, 'researcher', 'Compare pricing tiers of three wholesale bakery order portals.', NULL, 'failed', $2::jsonb, 0.04, $3, true, $4, $4)`,
      [
        rFailedThread.rows[0].id,
        JSON.stringify([
          { label: 'Thinking', at: isoOffset(0, 9) },
          { label: 'Searching the web for "wholesale bakery order portal pricing"', at: isoOffset(0, 9) },
        ]),
        'Monthly AI spending limit of $20.00 reached ($20.00 spent this month). Raise it in Settings or wait until next month.',
        isoOffset(0, 9),
      ],
    );
    // Sample running chat preview (uses routine_key so it never blocks a real chat in the chat lane).
    const rRunningThread = await client.query<{ id: number }>(
      `INSERT INTO employee_threads (employee, title, kind, is_sample)
       VALUES ('researcher', 'Check recent reviews for appointment tools', 'chat', true) RETURNING id`,
    );
    await client.query(
      `INSERT INTO employee_chats (thread_id, employee, routine_key, question, answer, status, steps, cost, is_sample, asked_at, started_at)
       VALUES ($1, 'researcher', 'sample_preview', 'Check recent 1 to 3 star reviews for small clinic booking tools.', NULL, 'working', $2::jsonb, 0.02, true, $3, $3)`,
      [
        rRunningThread.rows[0].id,
        JSON.stringify([
          { label: 'Thinking', at: isoOffset(0, 10) },
          { label: 'Searching the web for "small clinic booking app reviews"', at: isoOffset(0, 10) },
          { label: 'Reading 2 pages', at: isoOffset(0, 10) },
        ]),
        isoOffset(0, 10),
      ],
    );
    await client.query(
      `INSERT INTO employee_notes (employee, kind, body, is_sample)
       VALUES ('researcher', 'watch', 'Sample watchlist item: https://reviews.example.com/app/wholesale-helper (watch for pricing changes or new CSV import complaints).', true)`,
    );
    await client.query(
      `INSERT INTO employee_log (employee, kind, body, is_sample, at)
       VALUES ('researcher', 'did', 'Saved 1 sample product finding with 2 opened proof links (verdict: build).', true, $1)`,
      [isoOffset(-1, 8)],
    );
    added += 8;

    // 2. Client Outreach sample company, waiting draft, question, and log
    const oRow = await client.query<{ id: number }>(
      `INSERT INTO outreach (
         company, title, contact, email, url, source, status,
         reason, reason_kind, reason_on, country, timezone, notes, is_sample
       ) VALUES ($1,$2,$3,$4,$5,$6,'to_contact',$7,'broken',$8,'US','America/New_York',$9,true)
       RETURNING id`,
      [
        'Northwind Dental Group',
        'Broken new-patient booking form',
        'Maya Lin',
        'maya@northwind.example.com',
        'https://northwind.example.com/book',
        'Company website',
        'Their /book page returns a 404 when clicking New Patient Appointment.',
        dayOffset(-2),
        'Sample outreach record with a dated reason.',
      ],
    );
    await client.query(
      `INSERT INTO employee_drafts (
         employee, kind, step, target_table, target_id, recipient, account, subject, body, notes, sources, status, is_sample
       ) VALUES ('outreach', 'email', 'first', 'outreach', $1, 'maya@northwind.example.com', 'Default mailbox', $2, $3, $4, $5::jsonb, 'waiting', true)`,
      [
        oRow.rows[0].id,
        'Quick note about your booking button',
        'Hi Maya,\n\nI clicked New Patient Appointment on northwind.example.com/book today and it returned a 404 page.\n\nI build and repair booking forms for small clinics, so I looked at what sits behind the button. The old page moved and the link stayed.\n\nWould a 2-minute clip showing the broken link be useful?',
        'Sample first email under 100 words. Footer and postal address are added on the server at approval time.',
        JSON.stringify([
          { url: 'https://northwind.example.com/book', label: 'northwind.example.com/book', note: 'Confirmed 404 on New Patient Appointment link' },
          { url: 'https://northwind.example.com/team', label: 'northwind.example.com/team', note: 'Published email address for Maya Lin' },
        ]),
      ],
    );
    await client.query(
      `INSERT INTO employee_log (employee, kind, body, is_sample, at)
       VALUES ('outreach', 'did', 'Wrote 4 sample drafts and read the answers of 3 sample companies.', true, $1)`,
      [isoOffset(-1, 9)],
    );
    added += 3 + (await addSampleCompanies(client));

    // 3. Career Manager: a made-up resume, five jobs, one passed role, a question, and log
    added += await addSampleJobs(client);
    await client.query(
      `INSERT INTO passed_on (employee, kind, ref_key, company, title, url, reason, is_sample)
       VALUES ('career', 'job', 'sample-old-role-1', 'Harbor Retail', 'Legacy PHP Maintainer', 'https://harbor.example.com/jobs/1', 'Scored 2.10. The work is upkeep of old PHP code, and that is not what you want to do.', true)`,
    );
    await client.query(
      `INSERT INTO employee_questions (employee, question, status, is_sample)
       VALUES ('career', 'Cedar Ridge asks for your earliest start date on their form. What should I fill in?', 'open', true)`,
    );
    await client.query(
      `INSERT INTO employee_log (employee, kind, body, is_sample, at)
       VALUES ('career', 'did', 'Read 3 sample posts, prepared Cedar Ridge Software (4.3), and passed on 1.', true, $1)`,
      [isoOffset(0, 7)],
    );
    added += 3;

    // 4. Social Media Manager: a post, an idea, a posted one, trends, a shot request, note, and log
    const postText = 'A prompt can ask an AI not to send an email. Then it reads one strange web page and tries anyway.\n\nSo I moved the rule out of the prompt and into the server. No employee has a send tool at all. I approve the exact text, and only that text can leave.\n\nThe prompt got shorter. I sleep better.';
    const pRow = await client.query<{ id: number }>(
      `INSERT INTO posts (title, body, drafted, platform, topic, status, post_at, notes, is_sample)
       VALUES ($1,$2,$2,'linkedin_personal','work','draft',$3,$4,true)
       RETURNING id`,
      ['Why approval rules belong in server code', postText, isoOffset(1, 14), 'Sample draft built from a sample update.'],
    );
    await client.query(
      `INSERT INTO employee_drafts (
         employee, kind, target_table, target_id, account, subject, body, notes, sources, planned_at, status, is_sample
       ) VALUES ('social', 'post', 'posts', $1, 'linkedin_personal', $2, $3, $4, $5::jsonb, $6, 'waiting', true)`,
      [
        pRow.rows[0].id,
        'Why approval rules belong in server code',
        postText,
        'Written from your "What I did" entry. Check if you want to keep the last line.',
        JSON.stringify([{ label: 'Your update', note: 'Moved the approval checks from the prompt into the server' }]),
        isoOffset(1, 14),
      ],
    );
    await client.query(
      `INSERT INTO posts (title, platform, topic, status, notes, is_sample)
       VALUES ('The customer who wanted fewer features', NULL, 'work', 'idea', 'Someone asked to switch off half the tool. Afterwards their team started to use it.', true)`,
    );
    await client.query(
      `INSERT INTO posts (title, body, platform, topic, status, posted_at, impressions, likes, comments, shares, is_sample)
       VALUES ('A form with three questions', $1, 'linkedin_personal', 'work', 'posted', $2, 840, 31, 6, 2, true)`,
      ['I cut a contact form from eleven questions to three.\n\nThe other eight were for us, not for the person who fills it in.', isoOffset(-3, 14)],
    );
    await client.query(
      `INSERT INTO trends (kind, title, name_key, url, numbers, why, how, script, is_sample) VALUES
       ('topic', 'Showing the work that failed', 'showing the work that failed', 'https://example.com/failed-work', NULL, 'People answer with their own mistakes, so the talk goes on for days.', 'Tell what broke in your last project, and the one line that fixed it.', NULL, true),
       ('script', 'Before and after, in one screen', 'before and after in one screen', 'https://example.com/before-after', NULL, 'The change is visible within two seconds, with no intro.', 'Film your screen: the old way first, then the new one.', 'This took me an hour every Monday. (Show the old sheet.) Now it takes one click. (Show the click.) The trick was not the tool. It was asking who reads the report.', true)`,
    );
    await client.query(
      `INSERT INTO shots (title, media, seconds, hold, post_id, notes, status, is_sample)
       VALUES ('10-second screen clip of approval drawer', 'clip', 10, 'sideways', $1, 'Sample clip request showing the draft approval view.', 'wanted', true)`,
      [pRow.rows[0].id],
    );
    await client.query(
      `INSERT INTO employee_notes (employee, kind, body, is_sample)
       VALUES ('social', 'lesson', 'Sample lesson: keep openers short and skip rhetorical questions at the end.', true)`,
    );
    await client.query(
      `INSERT INTO employee_log (employee, kind, body, is_sample, at)
       VALUES ('social', 'did', 'Prepared 1 sample LinkedIn draft and asked for 1 screen clip.', true, $1)`,
      [isoOffset(0, 6)],
    );
    added += 9;
  });

  return { added };
}

async function main(): Promise<void> {
  const cmd = process.argv[2];
  if (cmd === 'load') {
    const out = await loadSampleData();
    console.log(`Loaded ${out.added} sample records across all four employees. Run "npm run sample:clear" to remove them.`);
  } else if (cmd === 'clear') {
    const out = await clearSampleData();
    console.log(`Removed ${out.removed} sample rows. Real records were not touched.`);
  } else {
    console.error('Usage: node dist/scripts/sample-data.js <load|clear>');
    process.exitCode = 1;
  }
  if (db.pool) await db.pool.end();
}

if (require.main === module) {
  main().catch((err: unknown) => {
    console.error('sample-data failed:', errorMessage(err));
    process.exit(1);
  });
}
