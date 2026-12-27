// Minute-by-minute routine scheduler using built-in Intl only (zero extra dependencies).
// Guarantees at most one scheduled run per local calendar day (even across restarts,
// concurrent ticks, and DST spring-forward / fall-back transitions), with a 3-hour
// catch-up window that applies only when the routine was already armed before due time,
// deferral when a manual run is active, and zero-cost skips when there is nothing to do.
import fs from 'fs';
import path from 'path';
import * as career from './career';
import * as claude from './claude';
import { redactSecrets } from './config';
import * as db from './db';
import * as drafts from './drafts';
import { getEmployee } from './employees';
import type { DayCode, EmployeeDefinition, RoutineSpec } from './employees';
import * as engine from './engine';
import { HttpError, errorMessage } from './http';
import * as outreach from './outreach';
import * as researcher from './researcher';
import * as settings from './settings';

export const CATCHUP_WINDOW_MS = 3 * 60 * 60 * 1000;
const TICK_INTERVAL_MS = 60_000;
const VALID_DAYS: ReadonlySet<string> = new Set(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
const staffRoutinesDir = path.join(__dirname, '..', '..', 'staff', 'routines');

let timer: NodeJS.Timeout | null = null;

interface LocalWallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dayCode: DayCode;
  dateStr: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

// Strips Markdown syntax and condenses a routine reply into 1 to 2 clean plain sentences.
export function plainSummary(raw: string | null | undefined, maxLen = 240): string | null {
  if (!raw) return null;
  const cleaned = String(raw)
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s*\n+\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!cleaned) return null;
  // Take up to two sentences if the first two fit cleanly within maxLen.
  const sentences = cleaned.match(/[^.!?]+[.!?]+/g);
  if (sentences && sentences.length >= 1) {
    const firstTwo = sentences.slice(0, 2).join(' ').trim();
    if (firstTwo.length <= maxLen) return firstTwo;
    const firstOne = sentences[0].trim();
    if (firstOne.length <= maxLen) return firstOne;
  }
  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.slice(0, maxLen - 3).replace(/ \S*$/, '') + '...';
}

export function getLocalWallClock(utcDate: Date, timeZone: string): LocalWallClock {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(utcDate);

  const num = (type: string): number => Number(parts.find((p) => p.type === type)?.value || '0');
  const year = num('year');
  const month = num('month');
  const day = num('day');
  const hour = num('hour') % 24;
  const minute = num('minute');
  const wk = (parts.find((p) => p.type === 'weekday')?.value || 'Mon').slice(0, 3).toLowerCase() as DayCode;
  return {
    year,
    month,
    day,
    hour,
    minute,
    dayCode: wk,
    dateStr: `${year}-${pad2(month)}-${pad2(day)}`,
  };
}

function prevDateStr(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - 1));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function nextDateStr(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function compareLocalToTarget(lc: LocalWallClock, dateStr: string, targetMins: number): number {
  if (lc.dateStr < dateStr) return -1;
  if (lc.dateStr > dateStr) return 1;
  const mins = lc.hour * 60 + lc.minute;
  if (mins < targetMins) return -1;
  if (mins > targetMins) return 1;
  return 0;
}

// Resolves a local calendar date (YYYY-MM-DD) and wall-clock time (HH:MM) in `timeZone`
// to its exact UTC Date:
// - Normal day: exact UTC instant for that local time.
// - DST fall-back (ambiguous time occurring twice): picks the FIRST occurrence.
// - DST spring-forward (nonexistent time skipped by clock jump): picks the exact first
//   minute at or after the jump where local time crosses the target.
export function scheduledUtcForLocalDate(dateStr: string, runTime: string, timeZone: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = runTime.split(':').map(Number);
  const targetMins = hh * 60 + mm;

  const guessMs = Date.UTC(y, m - 1, d, hh, mm, 0, 0);
  const offsetAt = (ms: number): number => {
    const lc = getLocalWallClock(new Date(ms), timeZone);
    return Date.UTC(lc.year, lc.month - 1, lc.day, lc.hour, lc.minute, 0, 0) - ms;
  };

  let candMs = guessMs - offsetAt(guessMs);
  candMs = guessMs - offsetAt(candMs);

  const atCand = getLocalWallClock(new Date(candMs), timeZone);
  if (atCand.dateStr === dateStr && atCand.hour === hh && atCand.minute === mm) {
    const earlierMs = candMs - 3600_000;
    const atEarlier = getLocalWallClock(new Date(earlierMs), timeZone);
    if (atEarlier.dateStr === dateStr && atEarlier.hour === hh && atEarlier.minute === mm) {
      return new Date(earlierMs);
    }
    return new Date(candMs);
  }

  let lo = Math.floor((candMs - 2 * 3600_000) / 60_000);
  let hi = Math.ceil((candMs + 2 * 3600_000) / 60_000);
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const cmp = compareLocalToTarget(getLocalWallClock(new Date(mid * 60_000), timeZone), dateStr, targetMins);
    if (cmp >= 0) hi = mid;
    else lo = mid + 1;
  }
  return new Date(lo * 60_000);
}

export function nextRunUtc(days: string[], runTime: string, timeZone: string, now: Date = new Date()): Date | null {
  const daySet = new Set(days);
  if (!daySet.size) return null;
  let dateStr = getLocalWallClock(now, timeZone).dateStr;
  for (let i = 0; i <= 8; i++) {
    const sched = scheduledUtcForLocalDate(dateStr, runTime, timeZone);
    const lc = getLocalWallClock(sched, timeZone);
    if (daySet.has(lc.dayCode) && sched.getTime() > now.getTime()) {
      return sched;
    }
    dateStr = nextDateStr(dateStr);
  }
  return null;
}

export function formatNextRunLabel(days: string[], runTime: string, timeZone: string, now: Date = new Date()): string {
  const next = nextRunUtc(days, runTime, timeZone, now);
  if (!next) return 'Not scheduled';
  try {
    return next.toLocaleString('en-US', {
      timeZone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
  } catch {
    return next.toISOString();
  }
}

function readRoutinePrompt(emp: EmployeeDefinition, spec: RoutineSpec): string {
  const file = path.join(staffRoutinesDir, `${spec.key}.md`);
  if (fs.existsSync(file)) {
    const text = fs.readFileSync(file, 'utf8').trim();
    if (text) return text;
  }
  return [
    `# Routine: ${spec.name}`,
    '',
    spec.about,
    '',
    'Finish with a short, plain note to the owner: what you did, what waits for them, and what to check.',
  ].join('\n');
}

export interface SkipReason {
  text: string;
  // True when there was a reason to run and something is in the way, so the page shows an alert.
  failed: boolean;
}

export async function checkSkipReason(employeeId: string, routineKey: string): Promise<SkipReason | null> {
  if (employeeId === 'researcher' && routineKey === 'watch') {
    const count = await researcher.watchlistCount();
    if (count === 0) {
      return { text: 'Watchlist is empty. Skipped with no call to Claude.', failed: false };
    }
  }
  const table = getEmployee(employeeId)?.workTable;
  if (table === 'outreach') return outreach.skipReason(routineKey);
  if (table === 'jobs') return career.skipReason(routineKey);
  return null;
}

async function recordSkipped(employeeId: string, routineKey: string, reason: SkipReason): Promise<void> {
  await db.query(
    `UPDATE employee_routines
     SET last_run_at = now(),
         last_status = CASE WHEN $4 THEN 'failed' ELSE 'skipped' END,
         last_error = CASE WHEN $4 THEN $3 END,
         last_summary = CASE WHEN $4 THEN NULL ELSE $3 END,
         last_cost = 0,
         deferred_due_on = NULL,
         updated_at = now()
     WHERE employee = $1 AND routine_key = $2`,
    [employeeId, routineKey, reason.text, reason.failed],
  );
}

export async function recordRoutineOutcome(outcome: {
  employee: string;
  routineKey: string;
  chatId: number | null;
  status: 'done' | 'failed';
  cost: number;
  summary: string | null;
  error: string | null;
}): Promise<void> {
  const shortSummary = plainSummary(outcome.summary, 240);
  if (outcome.status === 'done') {
    await db.query(
      `UPDATE employee_routines
       SET last_run_at = now(),
           last_status = 'done',
           last_error = NULL,
           last_summary = $3,
           last_cost = $4,
           last_chat_id = $5,
           deferred_due_on = NULL,
           avg_cost = CASE
             WHEN measured_runs = 0 OR avg_cost IS NULL THEN $4
             ELSE ((avg_cost * measured_runs) + $4) / (measured_runs + 1)
           END,
           measured_runs = measured_runs + 1,
           updated_at = now()
       WHERE employee = $1 AND routine_key = $2`,
      [outcome.employee, outcome.routineKey, shortSummary, outcome.cost, outcome.chatId],
    );
    if (shortSummary) {
      await db.query(
        "INSERT INTO employee_log (employee, kind, body, is_sample) VALUES ($1, 'did', $2, false)",
        [outcome.employee, shortSummary],
      );
    }
  } else {
    await db.query(
      `UPDATE employee_routines
       SET last_run_at = now(),
           last_status = 'failed',
           last_error = $3,
           last_summary = NULL,
           last_cost = $4,
           last_chat_id = $5,
           deferred_due_on = NULL,
           updated_at = now()
       WHERE employee = $1 AND routine_key = $2`,
      [outcome.employee, outcome.routineKey, outcome.error || 'Routine failed.', outcome.cost, outcome.chatId],
    );
  }
}

interface RoutineDbRow {
  employee: string;
  routine_key: string;
  enabled: boolean;
  days: string[];
  run_time: string;
  last_run_on: string | null;
  schedule_armed_at: string | null;
  deferred_due_on: string | null;
}

function findDueLocalDate(row: RoutineDbRow, timeZone: string, now: Date): string | null {
  const daySet = new Set(row.days || []);
  if (!daySet.size) return null;
  // Catch-up only applies when the routine was ALREADY armed with this schedule before due time.
  const armedMs = row.schedule_armed_at ? Date.parse(row.schedule_armed_at) : NaN;
  const todayStr = getLocalWallClock(now, timeZone).dateStr;
  for (const dateStr of [todayStr, prevDateStr(todayStr)]) {
    const sched = scheduledUtcForLocalDate(dateStr, row.run_time, timeZone);
    const schedLocal = getLocalWallClock(sched, timeZone);
    if (!daySet.has(schedLocal.dayCode)) continue;
    const deltaMs = now.getTime() - sched.getTime();
    if (deltaMs < 0 || deltaMs > CATCHUP_WINDOW_MS) continue;
    // Never catch up a past slot that happened before the routine was enabled or edited.
    if (Number.isFinite(armedMs) && armedMs > sched.getTime()) continue;
    return dateStr;
  }
  return null;
}

export async function tick(
  now: Date = new Date(),
): Promise<{ started: string[]; skipped: string[]; deferred: string[]; missed: string[] }> {
  const started: string[] = [];
  const skipped: string[] = [];
  const deferred: string[] = [];
  const missed: string[] = [];
  if (!db.pool) return { started, skipped, deferred, missed };

  // Purge expired source_cache rows so old 1.5 MB responses never accumulate.
  await db.query('DELETE FROM source_cache WHERE expires_at <= $1', [now.toISOString()]);
  await drafts.settleStuck(false);
  for (const check of [outreach.hourlyMailCheck, career.hourlyMailCheck]) {
    try {
      await check(now);
    } catch (err) {
      // Broken mail must never stop the other employees' routines.
      console.error('mail check failed:', redactSecrets(errorMessage(err)));
    }
  }

  const snap = await settings.getSnapshot();
  const tz = snap.general.timezone;
  const startedMap = new Map(snap.employees.map((e) => [e.id, e.started]));

  const { rows } = await db.query<RoutineDbRow>(
    `SELECT employee, routine_key, enabled, days, run_time,
            last_run_on::text AS last_run_on,
            schedule_armed_at::text AS schedule_armed_at,
            deferred_due_on::text AS deferred_due_on
     FROM employee_routines
     WHERE enabled = true`,
  );

  for (const row of rows) {
    const emp = getEmployee(row.employee);
    if (!emp) continue;
    if (!startedMap.get(emp.id)) continue;
    const spec = emp.routines.find((r) => r.key === row.routine_key);
    if (!spec || spec.comingLater) continue;

    // Check if an earlier deferred scheduled run has now aged past the 3-hour catch-up window.
    if (row.deferred_due_on && (!row.last_run_on || row.last_run_on < row.deferred_due_on)) {
      const defSched = scheduledUtcForLocalDate(row.deferred_due_on, row.run_time, tz);
      if (now.getTime() - defSched.getTime() > CATCHUP_WINDOW_MS) {
        await db.query(
          `UPDATE employee_routines
           SET last_run_at = $3,
               last_status = 'failed',
               last_error = 'Scheduled run could not start within 3 hours because a manual run was still active.',
               last_summary = NULL,
               deferred_due_on = NULL,
               updated_at = now()
           WHERE employee = $1 AND routine_key = $2 AND deferred_due_on = $4::date`,
          [emp.id, spec.key, now.toISOString(), row.deferred_due_on],
        );
        missed.push(`${emp.id}:${spec.key}`);
        continue;
      }
    }

    const dueDate = findDueLocalDate(row, tz, now);
    if (!dueDate) continue;
    if (row.last_run_on && row.last_run_on >= dueDate) continue;

    // Pre-check zero-cost skip before touching Claude or claiming a job.
    const skipReason = await checkSkipReason(emp.id, spec.key);
    if (skipReason) {
      const claimSkip = await db.query(
        `UPDATE employee_routines
         SET last_run_on = $3::date,
             last_run_at = $4,
             last_status = CASE WHEN $6 THEN 'failed' ELSE 'skipped' END,
             last_error = CASE WHEN $6 THEN $5 END,
             last_summary = CASE WHEN $6 THEN NULL ELSE $5 END,
             last_cost = 0,
             deferred_due_on = NULL,
             updated_at = now()
         WHERE employee = $1
           AND routine_key = $2
           AND enabled = true
           AND (last_run_on IS NULL OR last_run_on < $3::date)
         RETURNING employee`,
        [emp.id, spec.key, dueDate, now.toISOString(), skipReason.text, skipReason.failed],
      );
      if (claimSkip.rows.length) (skipReason.failed ? missed : skipped).push(`${emp.id}:${spec.key}`);
      continue;
    }

    if (!claude.isConfigured()) {
      const claimNoKey = await db.query(
        `UPDATE employee_routines
         SET last_run_on = $3::date,
             last_run_at = $4,
             last_status = 'failed',
             last_error = 'Claude API key is not set. Add ANTHROPIC_API_KEY=... to .env and restart the server.',
             last_summary = NULL,
             deferred_due_on = NULL,
             updated_at = now()
         WHERE employee = $1
           AND routine_key = $2
           AND enabled = true
           AND (last_run_on IS NULL OR last_run_on < $3::date)
         RETURNING employee`,
        [emp.id, spec.key, dueDate, now.toISOString()],
      );
      if (claimNoKey.rows.length) missed.push(`${emp.id}:${spec.key}`);
      continue;
    }

    // Atomically lock the routine row, check if a manual run is active, and either defer or claim+enqueue in one transaction.
    const prompt = readRoutinePrompt(emp, spec);
    const outcome = await db.transaction(async (client): Promise<'started' | 'deferred' | 'noop'> => {
      const lockRes = await client.query<RoutineDbRow>(
        `SELECT employee, routine_key, enabled, last_run_on::text AS last_run_on
         FROM employee_routines
         WHERE employee = $1 AND routine_key = $2
         FOR UPDATE`,
        [emp.id, spec.key],
      );
      const locked = lockRes.rows[0];
      if (!locked || !locked.enabled) return 'noop';
      if (locked.last_run_on && locked.last_run_on >= dueDate) return 'noop';

      const activeRes = await client.query<{ id: number }>(
        `SELECT id FROM employee_chats
         WHERE employee = $1 AND routine_key = $2 AND is_sample = false AND status IN ('queued', 'working')
         LIMIT 1`,
        [emp.id, spec.key],
      );
      if (activeRes.rows.length > 0) {
        // Defer without claiming last_run_on so the scheduled run starts once the manual run finishes inside 3h.
        await client.query(
          `UPDATE employee_routines
           SET deferred_due_on = $3::date,
               last_summary = 'Scheduled run is waiting for the active manual run to finish.',
               updated_at = now()
           WHERE employee = $1 AND routine_key = $2`,
          [emp.id, spec.key, dueDate],
        );
        return 'deferred';
      }

      await client.query(
        `UPDATE employee_routines
         SET last_run_on = $3::date, deferred_due_on = NULL, updated_at = now()
         WHERE employee = $1 AND routine_key = $2`,
        [emp.id, spec.key, dueDate],
      );
      const threadRes = await client.query<{ id: number }>(
        "INSERT INTO employee_threads (employee, title, kind, is_sample) VALUES ($1, $2, 'routine', false) RETURNING id",
        [emp.id, `${spec.name} (${dueDate})`],
      );
      await client.query(
        `INSERT INTO employee_chats (thread_id, employee, routine_key, question, status, is_manual, is_sample)
         VALUES ($1, $2, $3, $4, 'queued', false, false)`,
        [threadRes.rows[0].id, emp.id, spec.key, prompt],
      );
      return 'started';
    });

    if (outcome === 'started') {
      await engine.drain(emp.id);
      started.push(`${emp.id}:${spec.key}`);
    } else if (outcome === 'deferred') {
      deferred.push(`${emp.id}:${spec.key}`);
    }
  }

  return { started, skipped, deferred, missed };
}

export async function runNow(
  employeeId: string,
  routineKey: string,
): Promise<{ status: 'queued' | 'skipped'; reason?: string; chat?: Record<string, unknown> }> {
  const emp = getEmployee(employeeId);
  if (!emp) throw new HttpError(404, 'Employee not found.');
  const spec = emp.routines.find((r) => r.key === routineKey);
  if (!spec) throw new HttpError(404, 'Routine not found.');
  if (spec.comingLater) throw new HttpError(400, spec.comingLater);

  await settings.ensureRoutines(emp.id);

  const skipReason = await checkSkipReason(emp.id, spec.key);
  if (skipReason) {
    await recordSkipped(emp.id, spec.key, skipReason);
    return { status: 'skipped', reason: skipReason.text };
  }

  if (!claude.isConfigured()) {
    throw new HttpError(
      503,
      'Claude API key is not set. Add ANTHROPIC_API_KEY=... to .env and restart the server to run routines.',
    );
  }

  const prompt = readRoutinePrompt(emp, spec);
  const chat = await engine.enqueueJob(emp.id, {
    routineKey: spec.key,
    prompt,
    threadTitle: `${spec.name} (manual run)`,
    isManual: true,
  });
  return { status: 'queued', chat };
}

export async function updateRoutine(
  employeeId: string,
  routineKey: string,
  body: Record<string, unknown>,
  nowForTest?: Date,
): Promise<Record<string, unknown>> {
  const emp = getEmployee(employeeId);
  if (!emp) throw new HttpError(404, 'Employee not found.');
  const spec = emp.routines.find((r) => r.key === routineKey);
  if (!spec) throw new HttpError(404, 'Routine not found.');
  if (spec.comingLater) throw new HttpError(400, spec.comingLater);

  await settings.ensureRoutines(emp.id);
  const snap = await settings.getSnapshot();
  const profile = snap.employees.find((e) => e.id === emp.id);
  const currentRes = await db.query<{ enabled: boolean }>(
    'SELECT enabled FROM employee_routines WHERE employee = $1 AND routine_key = $2',
    [emp.id, spec.key],
  );
  const wasEnabled = Boolean(currentRes.rows[0]?.enabled);

  const sets: string[] = ['updated_at = now()'];
  const params: unknown[] = [emp.id, spec.key];
  let scheduleChanged = false;
  let nextEnabled = wasEnabled;

  if (body.enabled !== undefined) {
    if (typeof body.enabled !== 'boolean') {
      throw new HttpError(400, 'enabled must be true or false.');
    }
    if (body.enabled) {
      if (!profile?.started) {
        throw new HttpError(409, `Press Start for ${profile?.display_name || emp.defaultTitle} before switching on routines.`);
      }
      if (!claude.isConfigured()) {
        throw new HttpError(
          503,
          'Claude API key is not set. Add ANTHROPIC_API_KEY=... to .env and restart the server before switching on routines.',
        );
      }
    }
    nextEnabled = body.enabled;
    params.push(body.enabled);
    sets.push(`enabled = $${params.length}`);
  }

  if (body.days !== undefined) {
    if (!Array.isArray(body.days) || body.days.length === 0) {
      throw new HttpError(400, 'Pick at least one day of the week.');
    }
    const cleanDays = Array.from(
      new Set(
        body.days.map((d) => {
          if (typeof d !== 'string' || !VALID_DAYS.has(d.toLowerCase())) {
            throw new HttpError(400, `Invalid day "${String(d)}". Use sun, mon, tue, wed, thu, fri, or sat.`);
          }
          return d.toLowerCase();
        }),
      ),
    );
    scheduleChanged = true;
    params.push(cleanDays);
    sets.push(`days = $${params.length}`);
  }

  if (body.run_time !== undefined) {
    if (typeof body.run_time !== 'string' || !/^([01]\d|2[0-3]):([0-5]\d)$/.test(body.run_time.trim())) {
      throw new HttpError(400, 'run_time must be in 24-hour HH:MM format (for example 08:00).');
    }
    scheduleChanged = true;
    params.push(body.run_time.trim());
    sets.push(`run_time = $${params.length}`);
  }

  // Record when this exact enabled schedule was armed so enabling or changing time
  // within 3 hours after today's scheduled slot never triggers an immediate catch-up run.
  const armedIso = (nowForTest || new Date()).toISOString();
  if (!nextEnabled) {
    sets.push('schedule_armed_at = NULL', 'deferred_due_on = NULL');
  } else if (!wasEnabled || scheduleChanged) {
    params.push(armedIso);
    sets.push(`schedule_armed_at = $${params.length}::timestamptz`, 'deferred_due_on = NULL');
  }

  const { rows } = await db.query(
    `UPDATE employee_routines SET ${sets.join(', ')} WHERE employee = $1 AND routine_key = $2 RETURNING *`,
    params,
  );
  return rows[0];
}

export function start(): void {
  engine.setRoutineFinishHook((outcome) => recordRoutineOutcome(outcome));
  if (timer) return;
  timer = setInterval(() => {
    void tick().catch((err: unknown) => {
      console.error('clock tick failed:', redactSecrets(errorMessage(err)));
    });
  }, TICK_INTERVAL_MS);
  timer.unref?.();
}

export function stop(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
