// Loads or removes clearly marked, made-up sample data across all four employees.
// All sample rows carry is_sample = true and use example.com / .example addresses only.
// Usage:
//   npm run sample:load
//   npm run sample:clear
import * as db from '../src/db';
import { errorMessage } from '../src/http';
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
  'shots',
  'posts',
  'research',
  'outreach',
  'jobs',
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
         employee, kind, target_table, target_id, recipient, account, subject, body, notes, sources, status, is_sample
       ) VALUES ('outreach', 'email', 'outreach', $1, 'maya@northwind.example.com', 'Default mailbox', $2, $3, $4, $5::jsonb, 'waiting', true)`,
      [
        oRow.rows[0].id,
        'Quick note about your booking button',
        'Hi Maya,\n\nI clicked New Patient Appointment on northwind.example.com/book today and it returned a 404 page.\n\nWe fixed a similar broken booking handoff for a small clinic last quarter so requests land straight in their schedule.\n\nWould a 2-minute clip showing the broken link be useful?',
        'Sample first email under 100 words. Footer and postal address are added on the server at approval time.',
        JSON.stringify([
          { url: 'https://northwind.example.com/book', label: 'northwind.example.com/book', note: 'Confirmed 404 on New Patient Appointment link' },
          { url: 'https://northwind.example.com/team', label: 'northwind.example.com/team', note: 'Published email address for Maya Lin' },
        ]),
      ],
    );
    await client.query(
      `INSERT INTO employee_log (employee, kind, body, is_sample, at)
       VALUES ('outreach', 'did', 'Drafted 1 sample first email to Northwind Dental Group (waiting for your approval).', true, $1)`,
      [isoOffset(-1, 9)],
    );
    added += 3;

    // 3. Career Manager sample job, passed-on role, waiting letter draft, question, and log
    const jRow = await client.query<{ id: number }>(
      `INSERT INTO jobs (
         company, title, contact, email, url, source, status, pay, place, posted_on, score, score_parts, gap, notes, is_sample
       ) VALUES ($1,$2,$3,$4,$5,$6,'saved',$7,$8,$9,4.3,$10::jsonb,$11,$12,true)
       RETURNING id`,
      [
        'Cedar Ridge Software',
        'Full Stack TypeScript Engineer',
        'Jordan Patel',
        'hiring@cedarridge.example.com',
        'https://cedarridge.example.com/careers/ts-engineer',
        'Company career page',
        '$125,000 to $145,000 / year',
        'Remote (Worldwide)',
        dayOffset(-3),
        JSON.stringify({ resume: 4, role: 5, pay: 4, flags: 5, culture: 3 }),
        'Post mentions Kubernetes as a nice-to-have; strong match on Node, TypeScript, and Postgres.',
        'Sample job scored 4.3 out of 5.',
      ],
    );
    await client.query(
      `INSERT INTO employee_drafts (
         employee, kind, target_table, target_id, recipient, subject, body, notes, sources, status, is_sample
       ) VALUES ('career', 'letter', 'jobs', $1, 'Jordan Patel', $2, $3, $4, $5::jsonb, 'waiting', true)`,
      [
        jRow.rows[0].id,
        'Cover letter: Full Stack TypeScript Engineer at Cedar Ridge Software',
        'Hello Jordan,\n\nI saw your opening for a Full Stack TypeScript Engineer working on Postgres-backed internal tools. I build self-hosted Node and TypeScript services without heavy frameworks and keep schemas clean with numbered migrations and automated integration tests.\n\nI have not run production Kubernetes clusters, though I package services cleanly with Docker Compose and CI checks. Happy to share a small code sample if helpful.',
        'Sample cover letter under 250 words with honest gap stated.',
        JSON.stringify([
          { url: 'https://cedarridge.example.com/careers/ts-engineer', label: 'Job posting', note: 'Stack requirements and salary range' },
        ]),
      ],
    );
    await client.query(
      `INSERT INTO passed_on (employee, kind, ref_key, company, title, url, reason, is_sample)
       VALUES ('career', 'job', 'sample-old-role-1', 'Harbor Retail', 'Legacy PHP Maintainer', 'https://harbor.example.com/jobs/1', 'Score 2.1: outside target stack and no remote eligibility.', true)`,
    );
    await client.query(
      `INSERT INTO employee_questions (employee, question, status, is_sample)
       VALUES ('career', 'Cedar Ridge asks for your earliest start date on their form. What should I fill in?', 'open', true)`,
    );
    await client.query(
      `INSERT INTO employee_log (employee, kind, body, is_sample, at)
       VALUES ('career', 'did', 'Scored 2 sample roles, saved Cedar Ridge Software (4.3/5), and passed on 1.', true, $1)`,
      [isoOffset(0, 7)],
    );
    added += 5;

    // 4. Social Media Manager sample post, draft, shot request, note, and log
    const pRow = await client.query<{ id: number }>(
      `INSERT INTO posts (title, body, drafted, platform, topic, status, post_at, notes, is_sample)
       VALUES ($1,$2,$2,'linkedin_personal','work','draft',$3,$4,true)
       RETURNING id`,
      [
        'Why approval rules belong in server code',
        'A prompt can ask an AI not to send an email, until one weird webpage talks it into trying.\n\nWe moved every approval check into server code instead: no send tool exists for any employee, and approving hashes the exact draft text before sending.\n\nSimple guardrails beat long prompts.',
        isoOffset(1, 14),
        'Sample draft built from real architecture work. No invented numbers.',
      ],
    );
    await client.query(
      `INSERT INTO employee_drafts (
         employee, kind, target_table, target_id, account, subject, body, notes, sources, status, is_sample
       ) VALUES ('social', 'post', 'posts', $1, 'LinkedIn (Personal)', $2, $3, $4, $5::jsonb, 'waiting', true)`,
      [
        pRow.rows[0].id,
        'Why approval rules belong in server code',
        'A prompt can ask an AI not to send an email, until one weird webpage talks it into trying.\n\nWe moved every approval check into server code instead: no send tool exists for any employee, and approving hashes the exact draft text before sending.\n\nSimple guardrails beat long prompts.',
        'Drafted from your "What I did" log entry.',
        JSON.stringify([
          { label: 'Shared log', note: 'Owner update on moving approval checks into server code' },
        ]),
      ],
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
       VALUES ('social', 'did', 'Prepared 1 sample LinkedIn draft and 1 screen clip request.', true, $1)`,
      [isoOffset(0, 6)],
    );
    added += 5;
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
