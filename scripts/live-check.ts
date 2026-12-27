// Manual-only live check against Anthropic's real Claude API with a hard $2.00 cap.
// Started ONLY by hand from GitHub Actions (.github/workflows/live-check.yml) after owner approval.
// Supports three modes via LIVE_CHECK_MODE:
//   - "engine" (default): one multi-step tool chat + one short web search chat (proves prompt caching).
//   - "research": runs Product Researcher's full weekly report, prints cost/steps/cache/verdict/proof,
//     and fetches every saved proof URL to confirm the page answers and holds the saved quote.
//   - "career": lets the Career Manager read a made-up resume and look for jobs once in the real feeds.
//     Prints the scores, the letter and the fitted resume. Nothing is sent and no form is opened.
// Never prints ANTHROPIC_API_KEY or any secret.
import * as career from '../src/career';
import * as clock from '../src/clock';
import config, { redactSecrets } from '../src/config';
import * as db from '../src/db';
import * as engine from '../src/engine';
import { errorMessage } from '../src/http';
import { normalizeQuoteText } from '../src/proof';
import * as resumes from '../src/resume';
import * as settings from '../src/settings';
import { stripHtml } from '../src/sources';
import { ALLOWED_SOURCE_HOSTS } from '../src/sources/fetch';
import type { UsageMap } from '../src/spend';

interface ChatSummaryRow {
  id: number;
  status: string;
  steps: Array<{ label: string }>;
  usage: UsageMap;
  cost: number;
  error: string | null;
  answer: string | null;
}

function summarizeUsage(usage: UsageMap | null | undefined): {
  calls: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  searches: number;
} {
  let calls = 0;
  let input = 0;
  let output = 0;
  let cacheRead = 0;
  let cacheWrite = 0;
  let searches = 0;
  for (const u of Object.values(usage || {})) {
    calls += u.calls || 0;
    input += u.input || 0;
    output += u.output || 0;
    cacheRead += u.cache_read || 0;
    cacheWrite += u.cache_write || 0;
    searches += u.searches || 0;
  }
  return { calls, input, output, cacheRead, cacheWrite, searches };
}

function printChatReport(label: string, row: ChatSummaryRow): void {
  const totals = summarizeUsage(row.usage);
  console.log(`\n=== ${label} ===`);
  console.log('Status:', row.status);
  console.log('Steps:', (row.steps || []).map((s) => s.label).join(' -> '));
  console.log('Calls:', totals.calls, '| Cost: $' + Number(row.cost || 0).toFixed(4));
  console.log('Tokens:', {
    input: totals.input,
    output: totals.output,
    cache_read: totals.cacheRead,
    cache_write: totals.cacheWrite,
    searches: totals.searches,
  });
  if (row.error) console.log('Error:', redactSecrets(row.error));
}

async function runEngineCheck(): Promise<void> {
  const chat1 = await engine.sendChat('researcher', {
    message:
      'Use read_log first, then reply in two short sentences summarizing what your role is and confirming whether the shared log is empty.',
  });
  await engine.waitForIdle();

  const row1 = (
    await db.query<ChatSummaryRow>(
      'SELECT id, status, steps, usage, cost, error, answer FROM employee_chats WHERE id = $1',
      [chat1.chat.id],
    )
  ).rows[0];

  const chat2 = await engine.sendChat('researcher', {
    message:
      'Do one quick web search for "PostgreSQL 17 release notes", read one official page if helpful, and reply in 2 sentences with the link you opened.',
  });
  await engine.waitForIdle();

  const row2 = (
    await db.query<ChatSummaryRow>(
      'SELECT id, status, steps, usage, cost, error, answer FROM employee_chats WHERE id = $1',
      [chat2.chat.id],
    )
  ).rows[0];

  printChatReport('Chat 1 (tool + cache check)', row1);
  printChatReport('Chat 2 (short research)', row2);

  const totalCost = Number(row1.cost || 0) + Number(row2.cost || 0);
  console.log('\nTotal live check cost: $' + totalCost.toFixed(4), '(hard cap: $2.00)');

  if (row1.status !== 'done' || row2.status !== 'done') {
    throw new Error(`Live check did not finish cleanly: chat1=${row1.status}, chat2=${row2.status}`);
  }
  if (summarizeUsage(row1.usage).cacheRead <= 0) {
    throw new Error('Expected cache_read_input_tokens > 0 on the multi-step chat to prove prompt caching works.');
  }
}

// Only looks again at sites whose official API or terms allow our server to read them.
// Every other proof page was opened by Claude's own web tools, and the engine checked the quote then.
async function verifyProofUrlLive(url: string, quote: string): Promise<{ status: string; quoteFound: boolean | null }> {
  if (!ALLOWED_SOURCE_HOSTS.has(new URL(url).hostname)) return { status: 'not fetched again, this site is not on the list', quoteFound: null };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'BuildersAIEmployeesLiveCheck/1.0' },
    });
    clearTimeout(timer);
    const body = (await res.text()).slice(0, 1_500_000);
    const plain = stripHtml(body);
    const found = normalizeQuoteText(plain).includes(normalizeQuoteText(quote));
    return { status: `HTTP ${res.status}`, quoteFound: found };
  } catch (err) {
    return { status: `ERROR (${redactSecrets(errorMessage(err))})`, quoteFound: false };
  }
}

async function runResearchCheck(): Promise<void> {
  await settings.saveEmployeeSetup(
    'researcher',
    {
      answers: {
        audience: 'Solo founders and small teams who use automations or small web tools.',
        off_limits: 'Health, banking, crypto, gambling, and adult.',
        product_types: 'Small web tools, AI agents, browser extensions, and automation templates.',
        v1_time: 'Two weeks at most.',
        running_cost: '$20 a month at most.',
      },
    },
    true,
  );
  engine.setRoutineFinishHook((outcome) => clock.recordRoutineOutcome(outcome));

  const started = await clock.runNow('researcher', 'research');
  if (started.status !== 'queued' || !started.chat) {
    throw new Error(`Expected research routine to queue, got: ${JSON.stringify(started)}`);
  }
  await engine.waitForIdle();

  const row = (
    await db.query<ChatSummaryRow>(
      'SELECT id, status, steps, usage, cost, error, answer FROM employee_chats WHERE id = $1',
      [started.chat.id],
    )
  ).rows[0];
  printChatReport('Product Researcher live report', row);
  console.log('\nTotal live check cost: $' + Number(row.cost || 0).toFixed(4), '(hard cap: $2.00)');

  const findings = (
    await db.query<{
      id: number;
      title: string;
      verdict: string | null;
      verdict_why: string | null;
      status: string;
      proof: Array<{ url: string; quote: string; who: string; opened_at?: string }>;
    }>('SELECT id, title, verdict, verdict_why, status, proof FROM research WHERE is_sample = false ORDER BY id ASC')
  ).rows;

  console.log(`\nSaved findings (${findings.length}):`);
  for (const f of findings) {
    console.log(`- [#${f.id}] ${f.title} | verdict=${f.verdict} | status=${f.status}`);
    if (f.verdict_why) console.log(`  why: ${f.verdict_why}`);
    const proof = Array.isArray(f.proof) ? f.proof : [];
    for (const p of proof) {
      const check = await verifyProofUrlLive(p.url, p.quote);
      console.log(`  proof: ${p.url} (by ${p.who}) -> ${check.status} | quote found on live page: ${check.quoteFound ?? 'not checked here'}`);
    }
  }

  if (row.status !== 'done') {
    throw new Error(`Research live check did not finish cleanly: status=${row.status}`);
  }
  if (findings.length === 0) {
    throw new Error('Research live check finished without saving any finding (build or drop).');
  }
}

// A person who does not exist.
const MADE_UP_RESUME = `Sam Rivers
sam@rivers.example | rivers.example

Automation Engineer, Cedar Works, 2023 to 2026
- Built 14 workflows in n8n that move orders between the shop, the warehouse and the invoices.
- Wrote Python scripts that clean customer lists before every import.
- Connected Claude through its API to sort incoming support emails by topic.
- Ran every workflow in Docker with daily backups.
- Set up alerts for failed runs, so the team hears about a problem before a customer does.
- Moved old spreadsheets into Postgres and wrote the SQL reports on top.
- Wrote the guide the support team still uses.

Support Analyst, Harbor Hosting, 2020 to 2023
- Closed 25 tickets a day on average.
- Trained two new colleagues.
- Kept the help pages up to date.
- Wrote SQL reports for the team lead.
- Wrote small JavaScript tools that saved the team copy and paste work.
- Called customers back the same day.

Education
BSc Computer Science, Example University, 2019

Skills
Python, SQL, JavaScript, n8n, Docker, Postgres, REST APIs, Claude API`;

async function loadChat(id: unknown): Promise<ChatSummaryRow> {
  const { rows } = await db.query<ChatSummaryRow>(
    'SELECT id, status, steps, usage, cost, error, answer FROM employee_chats WHERE id = $1',
    [id],
  );
  return rows[0];
}

async function runCareerCheck(): Promise<void> {
  const id = career.careerEmployeeId();
  await settings.saveEmployeeSetup(
    id,
    {
      answers: {
        titles_skills: 'AI automation engineer, automation engineer, solutions engineer, integration engineer. n8n, Python, SQL, Claude API.',
        work_mode: 'Remote only. I live in Canada.',
        work_authorization: 'I may work in Canada without a visa. I do not need sponsorship there.',
        form_location: 'Toronto, Canada. I would not relocate.',
        target_pay: '$90,000 a year, $7,500 a month, $50 an hour.',
        minimum_pay: '$60,000 a year.',
        start_notice: 'Two weeks after an offer.',
        hours_coverage: '40 hours a week, US Eastern working hours.',
      },
    },
    true,
  );
  engine.setRoutineFinishHook((outcome) => clock.recordRoutineOutcome(outcome));

  const resumeId = await resumes.uploadResume({ text: MADE_UP_RESUME });
  const reading = await engine.sendChat(id, { message: resumes.readMessage(resumeId) });
  await engine.waitForIdle();
  const read = await loadChat(reading.chat.id);
  printChatReport('Career Manager reads the resume', read);
  const { open } = await resumes.resumePage();
  if (read.status !== 'done' || !open || !open.entries.length) throw new Error(`The resume was not read: status=${read.status}`);
  console.log('Lines read:', open.entries.reduce((n, e) => n + e.lines.length, 0), 'in', open.entries.length, 'entries');
  await resumes.approveLines({ id: open.id, header: open.header, entries: open.entries });

  const started = await clock.runNow(id, 'search');
  if (started.status !== 'queued' || !started.chat) throw new Error(`Expected the search to queue, got: ${JSON.stringify(started)}`);
  await engine.waitForIdle();
  const row = await loadChat(started.chat.id);
  printChatReport('Career Manager looks for jobs', row);
  console.log('\nTotal live check cost: $' + (Number(read.cost || 0) + Number(row.cost || 0)).toFixed(4), '(hard cap: $2.00)');
  console.log('\nNote to the owner:\n' + (row.answer || 'none'));

  const jobs = (await db.query('SELECT * FROM jobs WHERE is_sample = false ORDER BY id')).rows;
  const passed = (await db.query("SELECT * FROM passed_on WHERE kind = 'job' AND is_sample = false ORDER BY id")).rows;
  const plain = (r: Record<string, unknown>): string =>
    JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k, v]) => v !== null && k !== 'post_text' && !/_at$|_ref$|is_sample/.test(k))));
  console.log(`\nJobs saved (${jobs.length}):`);
  for (const j of jobs) console.log('- ' + plain(j));
  console.log(`\nPassed on (${passed.length}):`);
  for (const p of passed) console.log('- ' + plain(p));

  for (const j of jobs.filter((x) => x.prepared_at)) {
    const file = await career.resumeFile(String(j.id));
    const fitted = (await db.query('SELECT headline, summary, lines FROM job_resumes WHERE job_id = $1', [j.id])).rows[0];
    console.log(`\nFitted resume for job ${j.id}: ${file.name}, ${file.data.length} bytes, a PDF: ${file.data.subarray(0, 5).toString('latin1') === '%PDF-'}`);
    console.log(`Headline: ${fitted.headline}\nSummary: ${fitted.summary}\nLines: ${JSON.stringify(fitted.lines)}`);
  }
  const drafts = (await db.query("SELECT * FROM employee_drafts WHERE target_table = 'jobs' AND is_sample = false ORDER BY id")).rows;
  for (const d of drafts) console.log('\nDraft: ' + plain(d));

  if (row.status !== 'done') throw new Error(`The job search did not finish cleanly: status=${row.status}`);
  if (jobs.length + passed.length === 0) throw new Error('The job search finished without judging a single post.');
}

async function main(): Promise<void> {
  if (!config.anthropicApiKey) {
    throw new Error('ANTHROPIC_API_KEY is not set.');
  }
  await db.migrate();
  await settings.ensureRoutines();
  const mode = (process.env.LIVE_CHECK_MODE || 'engine').trim().toLowerCase();
  // Enforce a hard $2.00 monthly limit inside Postgres for this live check.
  await settings.saveGeneralSetup({
    timezone: 'UTC',
    monthly_limit: 2,
    ...(mode === 'career'
      ? { owner_name: 'Sam Rivers', owner_profile: 'Automation engineer in Toronto. The proof is in the resume.' }
      : { owner_profile: 'Live check verification run for Builder AI Employees.' }),
    mark_done: true,
  });

  console.log('Live check mode:', mode);

  if (mode === 'research') {
    await runResearchCheck();
  } else if (mode === 'career') {
    await runCareerCheck();
  } else {
    await runEngineCheck();
  }

  if (db.pool) await db.pool.end();
}

main().catch(async (err: unknown) => {
  console.error('live-check failed:', redactSecrets(errorMessage(err)));
  if (db.pool) await db.pool.end().catch(() => {});
  process.exit(1);
});
