// Manual-only live check against Anthropic's real Claude API with a hard $2.00 cap.
// Started ONLY by hand from GitHub Actions (.github/workflows/live-check.yml) after owner approval.
// Never prints ANTHROPIC_API_KEY or any secret.
import config, { redactSecrets } from '../src/config';
import * as db from '../src/db';
import * as engine from '../src/engine';
import { errorMessage } from '../src/http';
import * as settings from '../src/settings';
import type { UsageMap } from '../src/spend';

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

  // 1. Short chat that triggers one tool call (read_log) + final answer so step 2 proves prompt caching.
  const chat1 = await engine.sendChat('researcher', {
    message:
      'Use read_log first, then reply in two short sentences summarizing what your role is and confirming whether the shared log is empty.',
  });
  await engine.waitForIdle();

  const row1 = (
    await db.query<{
      id: number;
      status: string;
      steps: Array<{ label: string }>;
      usage: UsageMap;
      cost: number;
      error: string | null;
      answer: string | null;
    }>('SELECT id, status, steps, usage, cost, error, answer FROM employee_chats WHERE id = $1', [chat1.chat.id])
  ).rows[0];

  // 2. Short research chat using web_search to verify web search tool execution and cost tracking.
  const chat2 = await engine.sendChat('researcher', {
    message:
      'Do one quick web search for "PostgreSQL 17 release notes", read one official page if helpful, and reply in 2 sentences with the link you opened.',
  });
  await engine.waitForIdle();

  const row2 = (
    await db.query<{
      id: number;
      status: string;
      steps: Array<{ label: string }>;
      usage: UsageMap;
      cost: number;
      error: string | null;
      answer: string | null;
    }>('SELECT id, status, steps, usage, cost, error, answer FROM employee_chats WHERE id = $1', [chat2.chat.id])
  ).rows[0];

  for (const [label, row] of [
    ['Chat 1 (tool + cache check)', row1],
    ['Chat 2 (short research)', row2],
  ] as const) {
    const usage = row.usage || {};
    let cacheRead = 0;
    let cacheWrite = 0;
    let input = 0;
    let output = 0;
    let searches = 0;
    let calls = 0;
    for (const u of Object.values(usage)) {
      calls += u.calls || 0;
      input += u.input || 0;
      output += u.output || 0;
      cacheRead += u.cache_read || 0;
      cacheWrite += u.cache_write || 0;
      searches += u.searches || 0;
    }
    console.log(`\n=== ${label} ===`);
    console.log('Status:', row.status);
    console.log('Steps:', (row.steps || []).map((s) => s.label).join(' -> '));
    console.log('Calls:', calls, '| Cost: $' + Number(row.cost || 0).toFixed(4));
    console.log('Tokens:', { input, output, cache_read: cacheRead, cache_write: cacheWrite, searches });
    if (row.error) console.log('Error:', redactSecrets(row.error));
  }

  const totalCost = Number(row1.cost || 0) + Number(row2.cost || 0);
  console.log('\nTotal live check cost: $' + totalCost.toFixed(4), '(hard cap: $2.00)');

  if (row1.status !== 'done' || row2.status !== 'done') {
    throw new Error(`Live check did not finish cleanly: chat1=${row1.status}, chat2=${row2.status}`);
  }
  const chat1CacheRead = Object.values(row1.usage || {}).reduce((s, u) => s + (u.cache_read || 0), 0);
  if (chat1CacheRead <= 0) {
    throw new Error('Expected cache_read_input_tokens > 0 on the multi-step chat to prove prompt caching works.');
  }
  if (db.pool) await db.pool.end();
}

main().catch(async (err: unknown) => {
  console.error('live-check failed:', redactSecrets(errorMessage(err)));
  if (db.pool) await db.pool.end().catch(() => {});
  process.exit(1);
});
