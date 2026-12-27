// Manual-only live check against Anthropic's real Claude API with a hard $2.00 cap.
// Started ONLY by hand from GitHub Actions (.github/workflows/live-check.yml) after owner approval.
// Supports two modes via LIVE_CHECK_MODE:
//   - "engine" (default): one multi-step tool chat + one short web search chat (proves prompt caching).
//   - "research": runs Product Researcher's full weekly report, prints cost/steps/cache/verdict/proof,
//     and fetches every saved proof URL to confirm the page answers and holds the saved quote.
// Never prints ANTHROPIC_API_KEY or any secret.
import * as clock from '../src/clock';
import config, { redactSecrets } from '../src/config';
import * as db from '../src/db';
import * as engine from '../src/engine';
import { errorMessage } from '../src/http';
import { normalizeQuoteText } from '../src/proof';
import * as settings from '../src/settings';
import { stripHtml } from '../src/sources';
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

async function verifyProofUrlLive(url: string, quote: string): Promise<{ status: string; quoteFound: boolean }> {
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
      console.log(`  proof: ${p.url} (by ${p.who}) -> ${check.status} | quote found on live page: ${check.quoteFound}`);
    }
  }

  if (row.status !== 'done') {
    throw new Error(`Research live check did not finish cleanly: status=${row.status}`);
  }
  if (findings.length === 0) {
    throw new Error('Research live check finished without saving any finding (build or drop).');
  }
}

async function main(): Promise<void> {
  if (!config.anthropicApiKey) {
    throw new Error('ANTHROPIC_API_KEY is not set.');
  }
  await db.migrate();
  await settings.ensureRoutines();
  // Enforce a hard $2.00 monthly limit inside Postgres for this live check.
  await settings.saveGeneralSetup({
    timezone: 'UTC',
    monthly_limit: 2,
    owner_profile: 'Live check verification run for Builder AI Employees.',
    mark_done: true,
  });

  const mode = (process.env.LIVE_CHECK_MODE || 'engine').trim().toLowerCase();
  console.log('Live check mode:', mode);

  if (mode === 'research') {
    await runResearchCheck();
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
