// Read models for the Team page and each employee's five tabs
// (Chats, Waiting on you, Routines, Memory, Activity), plus owner notes,
// question answers, and Social Media Manager "What I did" updates.
import * as clock from './clock';
import * as db from './db';
import * as drafts from './drafts';
import type { DraftRow } from './drafts';
import * as engine from './engine';
import { getEmployee, listEmployees } from './employees';
import type { DayCode, EmployeeDefinition } from './employees';
import { HttpError } from './http';
import { parseOwnerResearchLimits } from './proof';
import * as career from './career';
import * as outreach from './outreach';
import * as researcher from './researcher';
import * as settings from './settings';
import * as social from './social';

const DAY_INDEX: Record<DayCode, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

const DAY_LABEL: Record<string, string> = {
  sun: 'Sun',
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
};

interface RoutineRow {
  employee: string;
  routine_key: string;
  enabled: boolean;
  days: string[];
  run_time: string;
  last_run_on: string | null;
  last_run_at: string | null;
  last_status: string | null;
  last_error: string | null;
  last_summary: string | null;
  last_cost: number | null;
  last_chat_id: number | null;
  avg_cost: number | null;
  measured_runs: number;
}

export interface RoutineView {
  key: string;
  name: string;
  about: string;
  enabled: boolean;
  days: string[];
  days_label: string;
  run_time: string;
  next_run_label: string;
  last_run_on: string | null;
  last_run_at: string | null;
  last_status: string | null;
  last_error: string | null;
  last_summary: string | null;
  last_cost: number | null;
  last_chat_id: number | null;
  avg_cost: number | null;
  measured_runs: number;
  expected_cost_label: string;
  coming_later: string | null;
  running: boolean;
}

export interface TeamCard {
  id: string;
  default_title: string;
  display_name: string;
  short_role: string;
  what_it_brings: string;
  what_owner_does: string;
  avatar: string;
  recommended_first: boolean;
  needs_accounts: string;
  started: boolean;
  waiting_count: number;
  last_did: { body: string; at: string; is_sample: boolean } | null;
  next_routine: { name: string; label: string; enabled: boolean } | null;
  failed_routine: { key: string; name: string; error: string; at: string | null } | null;
  month_cost: number;
  routines_enabled: number;
  routines_total: number;
}

export interface TeamOverview {
  setup_done: boolean;
  first_employee: string;
  timezone: string;
  monthly_limit: number;
  month_spend: number;
  waiting_total: number;
  sample_count: number;
  claude_configured: boolean;
  gateway_configured: boolean;
  employees: TeamCard[];
}

function formatDays(days: string[]): string {
  const clean = days.map((d) => DAY_LABEL[d] || d);
  if (clean.length === 5 && ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].every((d) => clean.includes(d))) {
    return 'Weekdays';
  }
  if (clean.length === 7) return 'Every day';
  return clean.join(', ');
}

function expectedCostLabel(avg: number | null, measured: number): string {
  if (measured > 0 && avg !== null && Number.isFinite(avg)) {
    if (avg > 0 && avg < 0.01) return 'under $0.01';
    return `about $${avg.toFixed(2)}`;
  }
  return 'not measured yet';
}

function localDayAndMinutes(tz: string): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const wk = (parts.find((p) => p.type === 'weekday')?.value || 'Mon').slice(0, 3).toLowerCase() as DayCode;
  const hour = Number(parts.find((p) => p.type === 'hour')?.value || '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value || '0');
  return { day: DAY_INDEX[wk] ?? 1, minutes: hour * 60 + minute };
}

function minutesUntilRoutine(days: string[], runTime: string, now: { day: number; minutes: number }): number {
  const [h, m] = runTime.split(':').map(Number);
  const targetMin = (h || 0) * 60 + (m || 0);
  let best = Infinity;
  for (const d of days) {
    const idx = DAY_INDEX[d as DayCode];
    if (idx === undefined) continue;
    let deltaDays = (idx - now.day + 7) % 7;
    if (deltaDays === 0 && targetMin <= now.minutes) deltaDays = 7;
    const total = deltaDays * 1440 + (targetMin - now.minutes);
    if (total < best) best = total;
  }
  return best;
}

function buildRoutineViews(
  emp: EmployeeDefinition,
  rows: RoutineRow[],
  tz: string,
  activeRoutineKeys: Set<string> = new Set(),
): RoutineView[] {
  const byKey = new Map(rows.map((r) => [r.routine_key, r]));
  return emp.routines.map((spec) => {
    const row = byKey.get(spec.key);
    const days = row ? row.days : spec.days;
    const runTime = row ? row.run_time : spec.time;
    const avg = row ? row.avg_cost : null;
    const measured = row ? row.measured_runs : 0;
    const comingLater = spec.comingLater || null;
    return {
      key: spec.key,
      name: spec.name,
      about: spec.about,
      enabled: comingLater ? false : Boolean(row?.enabled),
      days,
      days_label: formatDays(days),
      run_time: runTime,
      next_run_label: clock.formatNextRunLabel(days, runTime, tz),
      last_run_on: row ? row.last_run_on : null,
      last_run_at: row ? row.last_run_at : null,
      last_status: row ? row.last_status : null,
      last_error: row ? row.last_error : null,
      last_summary: row ? row.last_summary : null,
      last_cost: row ? row.last_cost : null,
      last_chat_id: row ? row.last_chat_id : null,
      avg_cost: avg,
      measured_runs: measured,
      expected_cost_label: expectedCostLabel(avg, measured),
      coming_later: comingLater,
      running: activeRoutineKeys.has(spec.key),
    };
  });
}

function pickNextRoutine(routines: RoutineView[], tz: string): { name: string; label: string; enabled: boolean } | null {
  const active = routines.filter((r) => r.enabled);
  const pool = active.length ? active : routines;
  if (!pool.length) return null;
  const now = localDayAndMinutes(tz);
  let best = pool[0];
  let bestDelta = minutesUntilRoutine(best.days, best.run_time, now);
  for (const r of pool.slice(1)) {
    const delta = minutesUntilRoutine(r.days, r.run_time, now);
    if (delta < bestDelta) {
      best = r;
      bestDelta = delta;
    }
  }
  return {
    name: best.name,
    label: `${best.days_label} at ${best.run_time}`,
    enabled: active.length > 0,
  };
}

export async function getOverview(): Promise<TeamOverview> {
  await settings.ensureRoutines();
  const snap = await settings.getSnapshot();
  const tz = snap.general.timezone;

  const [
    draftCounts,
    questionCounts,
    researchCount,
    shotCount,
    lastLogs,
    monthCosts,
    routineRows,
    sampleCounts,
    holdCount, resumeCount,
  ] = await Promise.all([
    db.query<{ employee: string; n: number }>(
      "SELECT employee, count(*)::int AS n FROM employee_drafts WHERE status IN ('waiting', 'unsure') GROUP BY employee",
    ),
    db.query<{ employee: string; n: number }>(
      "SELECT employee, count(*)::int AS n FROM employee_questions WHERE status = 'open' GROUP BY employee",
    ),
    db.query<{ n: number }>("SELECT count(*)::int AS n FROM research WHERE status = 'new'"),
    db.query<{ n: number }>("SELECT count(*)::int AS n FROM shots WHERE status = 'wanted'"),
    db.query<{ employee: string; body: string; at: string; is_sample: boolean }>(
      `SELECT DISTINCT ON (employee) employee, body, at, is_sample
       FROM employee_log
       WHERE kind IN ('did', 'note')
       ORDER BY employee, id DESC`,
    ),
    db.query<{ employee: string; cost: number }>(
      `SELECT employee, COALESCE(sum(cost), 0)::double precision AS cost
       FROM employee_chats
       WHERE is_sample = false
         AND asked_at >= date_trunc('month', now() AT TIME ZONE $1) AT TIME ZONE $1
       GROUP BY employee`,
      [tz],
    ),
    db.query<RoutineRow>('SELECT * FROM employee_routines'),
    db.query<{ n: number }>(
      `SELECT (
         (SELECT count(*) FROM employee_threads WHERE is_sample = true) +
         (SELECT count(*) FROM employee_drafts WHERE is_sample = true) +
         (SELECT count(*) FROM research WHERE is_sample = true) +
         (SELECT count(*) FROM outreach WHERE is_sample = true) +
         (SELECT count(*) FROM jobs WHERE is_sample = true) +
         (SELECT count(*) FROM resumes WHERE is_sample = true) +
         (SELECT count(*) FROM posts WHERE is_sample = true) +
         (SELECT count(*) FROM trends WHERE is_sample = true)
       )::int AS n`,
    ),
    // An unclear answer waits for the owner's decision.
    db.query<{ n: number }>('SELECT count(*)::int AS n FROM outreach WHERE hold IS NOT NULL'),
    // Resume lines wait to be checked once.
    db.query<{ n: number }>("SELECT count(*)::int AS n FROM resumes WHERE status = 'review'"),
  ]);

  const draftMap = new Map(draftCounts.rows.map((r) => [r.employee, r.n]));
  const questionMap = new Map(questionCounts.rows.map((r) => [r.employee, r.n]));
  const logMap = new Map(lastLogs.rows.map((r) => [r.employee, { body: r.body, at: r.at, is_sample: r.is_sample }]));
  const costMap = new Map(monthCosts.rows.map((r) => [r.employee, Number(r.cost) || 0]));
  const routinesByEmp = new Map<string, RoutineRow[]>();
  for (const row of routineRows.rows) {
    const arr = routinesByEmp.get(row.employee) || [];
    arr.push(row);
    routinesByEmp.set(row.employee, arr);
  }
  const profileMap = new Map(snap.employees.map((p) => [p.id, p]));

  const newResearch = researchCount.rows[0]?.n || 0;
  const wantedShots = shotCount.rows[0]?.n || 0;

  let waitingTotal = 0;
  let monthSpend = 0;

  const cards: TeamCard[] = listEmployees().map((emp) => {
    const profile = profileMap.get(emp.id);
    const rViews = buildRoutineViews(emp, routinesByEmp.get(emp.id) || [], tz);
    const failed = rViews.find((r) => r.last_status === 'failed') || null;
    let waiting = (draftMap.get(emp.id) || 0) + (questionMap.get(emp.id) || 0);
    if (emp.workTable === 'research') waiting += newResearch;
    if (emp.workTable === 'posts') waiting += wantedShots;
    if (emp.workTable === 'jobs') waiting += resumeCount.rows[0]?.n || 0;
    if (emp.workTable === 'outreach') waiting += holdCount.rows[0]?.n || 0;
    const cost = Math.round((costMap.get(emp.id) || 0) * 10000) / 10000;
    waitingTotal += waiting;
    monthSpend += cost;
    return {
      id: emp.id,
      default_title: emp.defaultTitle,
      display_name: profile?.display_name || emp.defaultTitle,
      short_role: emp.shortRole,
      what_it_brings: emp.whatItBrings,
      what_owner_does: emp.whatOwnerDoes,
      avatar: profile?.avatar || emp.avatar,
      recommended_first: Boolean(emp.recommendedFirst),
      needs_accounts: emp.needsAccounts,
      started: Boolean(profile?.started),
      waiting_count: waiting,
      last_did: logMap.get(emp.id) || null,
      next_routine: pickNextRoutine(rViews, tz),
      failed_routine: failed
        ? {
            key: failed.key,
            name: failed.name,
            error: failed.last_error || 'Last scheduled run failed.',
            at: failed.last_run_at,
          }
        : null,
      month_cost: cost,
      routines_enabled: rViews.filter((r) => r.enabled).length,
      routines_total: rViews.length,
    };
  });

  return {
    setup_done: snap.general.setup_done,
    first_employee: snap.general.first_employee,
    timezone: tz,
    monthly_limit: snap.general.monthly_limit,
    month_spend: Math.round(monthSpend * 10000) / 10000,
    waiting_total: waitingTotal,
    sample_count: sampleCounts.rows[0]?.n || 0,
    claude_configured: snap.claude_configured,
    gateway_configured: snap.gateway_configured,
    employees: cards,
  };
}

export async function getEmployeeDetail(employeeId: string): Promise<Record<string, unknown>> {
  const emp = getEmployee(employeeId);
  if (!emp) throw new HttpError(404, 'Employee not found.');
  await settings.ensureRoutines(emp.id);
  const snap = await settings.getSnapshot();
  const profile = snap.employees.find((p) => p.id === emp.id);
  const tz = snap.general.timezone;

  const [threads, chats, draftRows, questions, routines, notes, logs, monthCostRow, activeRoutines] = await Promise.all([
    db.query(
      `SELECT t.*,
              latest.status AS latest_status,
              COALESCE(counts.n, 0)::int AS chat_count
       FROM employee_threads t
       LEFT JOIN LATERAL (
         SELECT status
         FROM employee_chats
         WHERE thread_id = t.id
         ORDER BY id DESC
         LIMIT 1
       ) latest ON true
       LEFT JOIN LATERAL (
         SELECT count(*) AS n
         FROM employee_chats
         WHERE thread_id = t.id
       ) counts ON true
       WHERE t.employee = $1
       ORDER BY t.updated_at DESC
       LIMIT 30`,
      [emp.id],
    ),
    db.query('SELECT * FROM employee_chats WHERE employee = $1 ORDER BY asked_at DESC LIMIT 50', [emp.id]),
    db.query<DraftRow>(
      "SELECT * FROM employee_drafts WHERE employee = $1 ORDER BY (status IN ('waiting', 'approved', 'unsure', 'sending', 'returned')) DESC, updated_at DESC LIMIT 60",
      [emp.id],
    ),
    db.query('SELECT * FROM employee_questions WHERE employee = $1 ORDER BY status ASC, asked_at DESC LIMIT 30', [emp.id]),
    db.query<RoutineRow>('SELECT * FROM employee_routines WHERE employee = $1', [emp.id]),
    db.query('SELECT * FROM employee_notes WHERE employee = $1 ORDER BY kind ASC, id DESC', [emp.id]),
    db.query('SELECT * FROM employee_log WHERE employee = $1 OR told = $1 ORDER BY id DESC LIMIT 60', [emp.id]),
    db.query<{ cost: number }>(
      `SELECT COALESCE(sum(cost), 0)::double precision AS cost
       FROM employee_chats
       WHERE employee = $1
         AND is_sample = false
         AND asked_at >= date_trunc('month', now() AT TIME ZONE $2) AT TIME ZONE $2`,
      [emp.id, tz],
    ),
    db.query<{ routine_key: string }>(
      "SELECT routine_key FROM employee_chats WHERE employee = $1 AND routine_key IS NOT NULL AND is_sample = false AND status IN ('queued', 'working')",
      [emp.id],
    ),
  ]);

  const draftViews: unknown[] = [];
  for (const row of draftRows.rows) draftViews.push(await drafts.forPage(row));

  const activeRoutineKeys = new Set(activeRoutines.rows.map((r) => r.routine_key));

  let workItems: unknown[] = [];
  let extraItems: unknown[] = [];
  let outreachPage: Record<string, unknown> | null = null;
  let careerPage: Record<string, unknown> | null = null;
  let socialPage: Record<string, unknown> | null = null;
  if (emp.workTable === 'research') {
    const resRows = (await db.query<Record<string, unknown>>('SELECT * FROM research ORDER BY updated_at DESC LIMIT 40')).rows;
    workItems = resRows.map((r) => ({ ...r, build_brief: researcher.formatBuildBrief(r) }));
    extraItems = await researcher.listOwnerIdeas();
  } else if (emp.workTable === 'outreach') {
    outreachPage = await outreach.pageData();
    workItems = outreachPage.companies as unknown[];
    extraItems = (await db.query("SELECT * FROM passed_on WHERE employee = $1 ORDER BY created_at DESC LIMIT 40", [emp.id])).rows;
  } else if (emp.workTable === 'jobs') {
    careerPage = await career.pageData();
    workItems = careerPage.jobs as unknown[];
    extraItems = (await db.query("SELECT * FROM passed_on WHERE employee = $1 ORDER BY created_at DESC LIMIT 40", [emp.id])).rows;
  } else if (emp.workTable === 'posts') {
    socialPage = await social.pageData();
    workItems = socialPage.posts as unknown[];
    extraItems = socialPage.shots as unknown[];
  }

  return {
    id: emp.id,
    default_title: emp.defaultTitle,
    display_name: profile?.display_name || emp.defaultTitle,
    short_role: emp.shortRole,
    what_it_brings: emp.whatItBrings,
    what_owner_does: emp.whatOwnerDoes,
    avatar: profile?.avatar || emp.avatar,
    has_custom_avatar: Boolean(profile?.has_custom_avatar),
    needs_accounts: emp.needsAccounts,
    started: Boolean(profile?.started),
    supports_owner_updates: Boolean(emp.supportsOwnerUpdates),
    work_table: emp.workTable || null,
    claude_configured: snap.claude_configured,
    gateway_configured: snap.gateway_configured,
    month_cost: Math.round((Number(monthCostRow.rows[0]?.cost) || 0) * 10000) / 10000,
    monthly_limit: snap.general.monthly_limit,
    setup_questions: emp.setupQuestions,
    setup_note: emp.setupNote || null,
    gateway_problem: snap.gateway_problem,
    setup_answers: profile?.answers || {},
    ...(emp.workTable === 'research'
      ? (() => {
          const parsed = parseOwnerResearchLimits(profile?.answers || {});
          return {
            research_limits: {
              max_v1_days: parsed.maxV1Days,
              max_monthly_cost: parsed.maxMonthlyCost,
              used_default_time: parsed.usedDefaultTime,
              used_default_cost: parsed.usedDefaultCost,
            },
          };
        })()
      : {}),
    note_limits: emp.noteLimits,
    threads: threads.rows,
    chats: chats.rows.map((c) => ({
      ...c,
      live_status: engine.currentStatus(Number(c.id)),
    })),
    drafts: draftViews,
    questions: questions.rows,
    routines: buildRoutineViews(emp, routines.rows, tz, activeRoutineKeys),
    notes: notes.rows,
    activity: logs.rows,
    work_items: workItems,
    extra_items: extraItems,
    ...(outreachPage ? { outreach: { ...outreachPage, companies: undefined } } : {}),
    ...(careerPage ? { career: { ...careerPage, jobs: undefined } } : {}),
    ...(socialPage ? { social: { ...socialPage, posts: undefined, shots: undefined } } : {}),
  };
}

export async function addNote(employeeId: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const emp = getEmployee(employeeId);
  if (!emp) throw new HttpError(404, 'Employee not found.');
  const kind = typeof body.kind === 'string' ? body.kind.trim() : '';
  const limit = emp.noteLimits[kind];
  if (!limit) {
    throw new HttpError(400, `Note kind must be one of: ${Object.keys(emp.noteLimits).join(', ')}`);
  }
  const text = typeof body.body === 'string' ? body.body.trim() : '';
  if (!text) throw new HttpError(400, 'Note text cannot be empty.');
  if (text.length > limit.maxChars) {
    throw new HttpError(400, `That note is ${text.length} characters; the limit for ${kind} is ${limit.maxChars}.`);
  }
  if (kind === 'voice') {
    const { rows } = await db.query(
      `INSERT INTO employee_notes (employee, kind, body, is_sample)
       VALUES ($1, 'voice', $2, false)
       ON CONFLICT (employee) WHERE kind = 'voice' AND is_sample = false
       DO UPDATE SET body = EXCLUDED.body, at = now()
       RETURNING *`,
      [emp.id, text],
    );
    return rows[0];
  }
  const countRes = await db.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM employee_notes WHERE employee = $1 AND kind = $2 AND is_sample = false',
    [emp.id, kind],
  );
  if ((countRes.rows[0]?.n || 0) >= limit.maxCount) {
    throw new HttpError(409, `There is room for ${limit.maxCount} ${kind} notes. Edit or delete one first.`);
  }
  const { rows } = await db.query(
    'INSERT INTO employee_notes (employee, kind, body, is_sample) VALUES ($1, $2, $3, false) RETURNING *',
    [emp.id, kind, text],
  );
  return rows[0];
}

export async function updateNote(employeeId: string, noteId: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const emp = getEmployee(employeeId);
  if (!emp) throw new HttpError(404, 'Employee not found.');
  const existing = await db.query<{ id: number; kind: string; question_id: number | null }>(
    'SELECT id, kind, question_id FROM employee_notes WHERE id = $1 AND employee = $2',
    [Number(noteId), emp.id],
  );
  const row = existing.rows[0];
  if (!row) throw new HttpError(404, 'Note not found.');
  const limit = emp.noteLimits[row.kind];
  const baseMax = limit ? limit.maxChars : 2000;
  // Answer notes linked to a question store the full question plus the full answer.
  const maxChars = row.kind === 'answer' && row.question_id !== null ? baseMax + 1100 : baseMax;
  const text = typeof body.body === 'string' ? body.body.trim() : '';
  if (!text) throw new HttpError(400, 'Note text cannot be empty.');
  if (text.length > maxChars) {
    throw new HttpError(400, `That note is ${text.length} characters; the limit is ${maxChars}.`);
  }
  const { rows } = await db.query(
    'UPDATE employee_notes SET body = $1, at = now() WHERE id = $2 AND employee = $3 RETURNING *',
    [text, Number(noteId), emp.id],
  );
  return rows[0];
}

export async function deleteNote(employeeId: string, noteId: string): Promise<void> {
  const emp = getEmployee(employeeId);
  if (!emp) throw new HttpError(404, 'Employee not found.');
  const res = await db.query('DELETE FROM employee_notes WHERE id = $1 AND employee = $2', [Number(noteId), emp.id]);
  if (!res.rowCount) throw new HttpError(404, 'Note not found.');
}

export async function getThread(employeeId: string, threadId: string): Promise<Record<string, unknown>> {
  const emp = getEmployee(employeeId);
  if (!emp) throw new HttpError(404, 'Employee not found.');
  const tid = Number(threadId);
  if (!Number.isSafeInteger(tid) || tid < 1) throw new HttpError(404, 'Thread not found.');
  const threadRes = await db.query('SELECT * FROM employee_threads WHERE id = $1 AND employee = $2', [tid, emp.id]);
  const thread = threadRes.rows[0];
  if (!thread) throw new HttpError(404, 'Thread not found.');
  const chatsRes = await db.query(
    'SELECT * FROM employee_chats WHERE thread_id = $1 AND employee = $2 ORDER BY id ASC',
    [tid, emp.id],
  );
  return {
    thread,
    chats: chatsRes.rows.map((c) => ({
      ...c,
      live_status: engine.currentStatus(Number(c.id)),
    })),
  };
}

export async function answerQuestion(employeeId: string, questionId: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const emp = getEmployee(employeeId);
  if (!emp) throw new HttpError(404, 'Employee not found.');
  const qid = Number(questionId);
  if (!Number.isSafeInteger(qid) || qid < 1) throw new HttpError(404, 'Question not found.');

  const answerLimit = emp.noteLimits.answer || { maxChars: 2600, maxCount: 60, label: 'Your answers' };
  const answer = typeof body.answer === 'string' ? body.answer.trim() : '';
  if (!answer || answer.length > answerLimit.maxChars) {
    throw new HttpError(400, `Answer must be 1 to ${answerLimit.maxChars} characters.`);
  }

  return db.transaction(async (client) => {
    const qRes = await client.query<{ id: number; question: string; is_sample: boolean }>(
      'SELECT id, question, is_sample FROM employee_questions WHERE id = $1 AND employee = $2 FOR UPDATE',
      [qid, emp.id],
    );
    const existingQ = qRes.rows[0];
    if (!existingQ) throw new HttpError(404, 'Question not found.');

    const existingNoteRes = await client.query<{ id: number }>(
      'SELECT id FROM employee_notes WHERE employee = $1 AND question_id = $2',
      [emp.id, qid],
    );
    const existingNote = existingNoteRes.rows[0];

    // Enforce the employee's answer note limit before saving so nothing is dropped silently.
    if (!existingNote && !existingQ.is_sample) {
      const countRes = await client.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM employee_notes WHERE employee = $1 AND kind = 'answer' AND is_sample = false",
        [emp.id],
      );
      if ((countRes.rows[0]?.n || 0) >= answerLimit.maxCount) {
        throw new HttpError(
          409,
          `Memory is full (${answerLimit.maxCount} answer notes). Delete an old answer in Memory before answering a new question.`,
        );
      }
    }

    const { rows } = await client.query<{ id: number; question: string; answer: string; status: string; is_sample: boolean }>(
      `UPDATE employee_questions
       SET answer = $1, status = 'answered', answered_at = now()
       WHERE id = $2 AND employee = $3
       RETURNING *`,
      [answer, qid, emp.id],
    );
    const updated = rows[0];

    // Keep the full question and full answer without silently slicing the owner's answer.
    // Match the question's is_sample flag, and update the existing note on re-answer.
    const noteBody = `${updated.question}\n${answer}`;
    if (existingNote) {
      await client.query(
        'UPDATE employee_notes SET body = $1, is_sample = $2, at = now() WHERE id = $3',
        [noteBody, updated.is_sample, existingNote.id],
      );
    } else {
      await client.query(
        "INSERT INTO employee_notes (employee, kind, body, is_sample, question_id) VALUES ($1, 'answer', $2, $3, $4)",
        [emp.id, noteBody, updated.is_sample, updated.id],
      );
    }
    return updated;
  });
}

export async function addOwnerUpdate(employeeId: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const emp = getEmployee(employeeId);
  if (!emp) throw new HttpError(404, 'Employee not found.');
  if (!emp.supportsOwnerUpdates) {
    throw new HttpError(400, 'This employee does not accept "What I did" updates.');
  }
  const text = typeof body.body === 'string' ? body.body.trim() : '';
  if (!text || text.length > 2000) {
    throw new HttpError(400, 'Update text must be 1 to 2000 characters.');
  }
  const { rows } = await db.query(
    "INSERT INTO employee_log (employee, kind, body, is_sample) VALUES ($1, 'owner', $2, false) RETURNING *",
    [emp.id, text],
  );
  return rows[0];
}
