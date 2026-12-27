// Workspace setup answers, per-employee customization (name, picture, started state),
// and safe read-only environment status. Never stores or exposes API keys.
import type { PoolClient, QueryResult } from 'pg';
import { validTimezone } from './brand';
import config from './config';
import * as db from './db';
import { getEmployee, listEmployees } from './employees';
import type { SetupQuestion } from './employees';
import * as gateway from './gateway';
import { HttpError } from './http';

const DATA_URL = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/]+={0,2})$/;
const MAX_AVATAR_BYTES = 200 * 1024;
const DEFAULT_MONTHLY_LIMIT = 20;

export const GENERAL_SETUP_QUESTIONS: SetupQuestion[] = [
  {
    key: 'first_employee',
    label: 'Which employee do you want first?',
    suggested: 'researcher',
    skipNote: 'Without a choice, Product Researcher is offered first since it needs no outside accounts.',
    inputType: 'employee_select',
  },
  {
    key: 'employee_names',
    label: 'What will you name each employee?',
    suggested: 'Keep the role titles by default. You can rename any employee later in Settings.',
    skipNote: 'Skipping keeps the default role titles.',
    inputType: 'employee_names',
  },
  {
    key: 'owner_profile',
    label: 'What do you do, who is it for, and what proof do you have?',
    suggested: '',
    skipNote: 'Employees may only claim facts written here. Without this, drafts stay generic until you fill it in.',
    multiline: true,
    inputType: 'textarea',
  },
  {
    key: 'never_write',
    label: 'What must never appear in anything they write?',
    suggested: '',
    skipNote: 'Without a never-write list, only general safety rules apply.',
    multiline: true,
    inputType: 'textarea',
  },
  {
    key: 'timezone',
    label: 'Which time zone are you in?',
    suggested: 'UTC',
    skipNote: 'Without a time zone, routines use UTC from settings.json.',
    inputType: 'timezone',
  },
  {
    key: 'monthly_limit',
    label: 'What is the most you want to spend on AI in a month (USD)?',
    suggested: String(DEFAULT_MONTHLY_LIMIT),
    skipNote: 'Skipping keeps the default $20 monthly limit.',
    inputType: 'number',
  },
];

export interface GeneralSettings {
  setup_done: boolean;
  owner_name: string;
  first_employee: string;
  owner_profile: string;
  never_write: string;
  timezone: string;
  monthly_limit: number;
}

export interface EmployeeProfileSettings {
  id: string;
  default_title: string;
  display_name: string;
  avatar: string;
  has_custom_avatar: boolean;
  started: boolean;
  answers: Record<string, string>;
}

export interface SettingsSnapshot {
  general: GeneralSettings;
  employees: EmployeeProfileSettings[];
  claude_configured: boolean;
  gateway_configured: boolean;
  gateway_problem: string | null;
  models: { everyday: string; deep: string };
}

interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<QueryResult>;
}

async function allMap(): Promise<Map<string, string>> {
  const { rows } = await db.query<{ key: string; value: string }>(
    "SELECT key, value FROM settings WHERE key NOT LIKE 'avatar.%'",
  );
  return new Map(rows.map((r) => [r.key, r.value]));
}

async function avatarStamps(): Promise<Map<string, string>> {
  const { rows } = await db.query<{ key: string; at: string }>(
    "SELECT key, extract(epoch FROM at)::bigint::text AS at FROM settings WHERE key LIKE 'avatar.%'",
  );
  return new Map(rows.map((r) => [r.key.slice('avatar.'.length), r.at]));
}

export async function get(key: string): Promise<string | null> {
  const { rows } = await db.query<{ value: string }>('SELECT value FROM settings WHERE key = $1', [key]);
  return rows[0]?.value ?? null;
}

export function put(key: string, value: string, client: Queryable | PoolClient = db): Promise<QueryResult> {
  return client.query(
    'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, at = now()',
    [key, value],
  );
}

export function del(key: string, client: Queryable | PoolClient = db): Promise<QueryResult> {
  return client.query('DELETE FROM settings WHERE key = $1', [key]);
}

export async function ensureRoutines(employeeId?: string): Promise<void> {
  const list = employeeId ? [getEmployee(employeeId)].filter((e): e is NonNullable<typeof e> => e !== null) : listEmployees();
  for (const emp of list) {
    for (const r of emp.routines) {
      await db.query(
        `INSERT INTO employee_routines (employee, routine_key, enabled, days, run_time)
         VALUES ($1, $2, false, $3, $4)
         ON CONFLICT (employee, routine_key) DO NOTHING`,
        [emp.id, r.key, r.days, r.time],
      );
    }
  }
}

function parseMonthlyLimit(raw: string | undefined): number {
  if (!raw) return DEFAULT_MONTHLY_LIMIT;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return DEFAULT_MONTHLY_LIMIT;
  return Math.round(n * 100) / 100;
}

export async function getSnapshot(): Promise<SettingsSnapshot> {
  const [map, avatars] = await Promise.all([allMap(), avatarStamps()]);
  const emps = listEmployees();
  const firstCandidate = map.get('general.first_employee') || 'researcher';
  const firstEmployee = getEmployee(firstCandidate) ? firstCandidate : (emps[0]?.id || 'researcher');
  const tzCandidate = map.get('general.timezone') || config.timezone;
  const timezone = validTimezone(tzCandidate) ? tzCandidate : config.timezone;

  const general: GeneralSettings = {
    setup_done: map.get('general.setup_done') === 'true',
    owner_name: map.get('general.owner_name') || config.brand.ownerName,
    first_employee: firstEmployee,
    owner_profile: map.get('general.owner_profile') || '',
    never_write: map.get('general.never_write') || '',
    timezone,
    monthly_limit: parseMonthlyLimit(map.get('general.monthly_limit')),
  };

  const employees: EmployeeProfileSettings[] = emps.map((emp) => {
    const customName = map.get(`emp.${emp.id}.name`) || '';
    const avatarStamp = avatars.get(emp.id);
    const answers: Record<string, string> = {};
    for (const q of emp.setupQuestions) {
      const val = map.get(`emp.${emp.id}.q.${q.key}`);
      if (val !== undefined) answers[q.key] = val;
    }
    return {
      id: emp.id,
      default_title: emp.defaultTitle,
      display_name: customName || emp.defaultTitle,
      avatar: avatarStamp ? `/api/settings/avatar/${emp.id}?v=${avatarStamp}` : emp.avatar,
      has_custom_avatar: Boolean(avatarStamp),
      started: map.get(`emp.${emp.id}.started`) === 'true',
      answers,
    };
  });

  return {
    general,
    employees,
    claude_configured: Boolean(config.anthropicApiKey),
    gateway_configured: gateway.isConfigured(),
    gateway_problem: gateway.setupProblem(),
    models: config.brand.models,
  };
}

function cleanText(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string') throw new HttpError(400, `${label} must be text.`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new HttpError(400, `${label} must be ${max} characters or fewer.`);
  return trimmed;
}

function parseStrictMonthlyLimit(value: unknown): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0 || value > 10000) {
      throw new HttpError(400, 'Monthly limit must be a dollar amount from 0 to 10000.');
    }
    return Math.round(value * 100) / 100;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      throw new HttpError(400, 'Monthly limit cannot be empty. Enter a dollar amount from 0 to 10000.');
    }
    if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
      throw new HttpError(400, 'Monthly limit must be a plain dollar number from 0 to 10000.');
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0 || num > 10000) {
      throw new HttpError(400, 'Monthly limit must be a dollar amount from 0 to 10000.');
    }
    return Math.round(num * 100) / 100;
  }
  throw new HttpError(400, 'Monthly limit must be a dollar amount from 0 to 10000.');
}

export async function saveGeneralSetup(body: Record<string, unknown>): Promise<SettingsSnapshot> {
  const updates: Array<[string, string | null]> = [];

  if (body.owner_name !== undefined) {
    const ownerName = cleanText(body.owner_name, 'Your name', 60);
    updates.push(['general.owner_name', ownerName || null]);
  }
  if (body.first_employee !== undefined) {
    const first = cleanText(body.first_employee, 'First employee', 32);
    if (first && !getEmployee(first)) throw new HttpError(400, 'Unknown employee selected.');
    updates.push(['general.first_employee', first || null]);
  }
  if (body.owner_profile !== undefined) {
    updates.push(['general.owner_profile', cleanText(body.owner_profile, 'What you do and proof', 6000) || null]);
  }
  if (body.never_write !== undefined) {
    updates.push(['general.never_write', cleanText(body.never_write, 'Never write list', 3000) || null]);
  }
  if (body.timezone !== undefined) {
    const tz = cleanText(body.timezone, 'Time zone', 80);
    if (tz && !validTimezone(tz)) {
      throw new HttpError(400, `"${tz}" is not a valid IANA time zone (for example UTC, America/New_York, or Europe/London).`);
    }
    updates.push(['general.timezone', tz || null]);
  }
  if (body.monthly_limit !== undefined) {
    const num = parseStrictMonthlyLimit(body.monthly_limit);
    updates.push(['general.monthly_limit', String(num)]);
  }
  if (body.employee_names !== undefined) {
    if (!body.employee_names || typeof body.employee_names !== 'object' || Array.isArray(body.employee_names)) {
      throw new HttpError(400, 'employee_names must be an object.');
    }
    for (const [id, rawName] of Object.entries(body.employee_names as Record<string, unknown>)) {
      if (!getEmployee(id)) throw new HttpError(400, `Unknown employee "${id}".`);
      const name = cleanText(rawName, 'Employee name', 60);
      updates.push([`emp.${id}.name`, name || null]);
    }
  }
  if (body.mark_done !== false) {
    updates.push(['general.setup_done', 'true']);
  }

  await db.transaction(async (client) => {
    for (const [k, v] of updates) {
      if (v === null) await del(k, client);
      else await put(k, v, client);
    }
  });
  return getSnapshot();
}

export async function saveEmployeeSetup(
  employeeId: string,
  body: Record<string, unknown>,
  markStarted: boolean,
): Promise<SettingsSnapshot> {
  const emp = getEmployee(employeeId);
  if (!emp) throw new HttpError(404, 'Employee not found.');

  const updates: Array<[string, string | null]> = [];
  if (body.display_name !== undefined) {
    const name = cleanText(body.display_name, 'Employee name', 60);
    updates.push([`emp.${emp.id}.name`, name || null]);
  }
  if (body.answers !== undefined) {
    if (!body.answers || typeof body.answers !== 'object' || Array.isArray(body.answers)) {
      throw new HttpError(400, 'answers must be an object.');
    }
    const allowedKeys = new Set(emp.setupQuestions.map((q) => q.key));
    for (const [qKey, rawVal] of Object.entries(body.answers as Record<string, unknown>)) {
      if (!allowedKeys.has(qKey)) throw new HttpError(400, `Unknown setup question "${qKey}".`);
      const val = cleanText(rawVal, qKey, 4000);
      // Persist empty string so skipped questions stay skipped instead of refilling defaults.
      updates.push([`emp.${emp.id}.q.${qKey}`, val]);
    }
  }
  if (markStarted) {
    updates.push([`emp.${emp.id}.started`, 'true']);
  }

  await db.transaction(async (client) => {
    for (const [k, v] of updates) {
      if (v === null) await del(k, client);
      else await put(k, v, client);
    }
  });
  await ensureRoutines(emp.id);
  return getSnapshot();
}

function detectImageMagic(buf: Buffer): 'image/jpeg' | 'image/png' | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  return null;
}

export async function saveAvatar(employeeId: string, dataUrl: unknown): Promise<SettingsSnapshot> {
  if (!getEmployee(employeeId)) throw new HttpError(404, 'Employee not found.');
  if (typeof dataUrl !== 'string' || !dataUrl.trim()) {
    throw new HttpError(400, 'Send a JPEG or PNG image.');
  }
  const match = DATA_URL.exec(dataUrl.trim());
  if (!match) {
    throw new HttpError(400, 'Only JPEG and PNG pictures are accepted.');
  }
  const declaredMime = match[1];
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length < 32) {
    throw new HttpError(400, 'That picture could not be read.');
  }
  if (bytes.length > MAX_AVATAR_BYTES) {
    throw new HttpError(400, 'Pictures must be 200 KB or smaller.');
  }
  const actualMime = detectImageMagic(bytes);
  if (!actualMime || actualMime !== declaredMime) {
    throw new HttpError(400, 'File content does not match a valid JPEG or PNG image.');
  }
  await put(`avatar.${employeeId}`, `data:${actualMime};base64,${bytes.toString('base64')}`);
  return getSnapshot();
}

export async function deleteAvatar(employeeId: string): Promise<SettingsSnapshot> {
  if (!getEmployee(employeeId)) throw new HttpError(404, 'Employee not found.');
  await del(`avatar.${employeeId}`);
  return getSnapshot();
}

export async function readAvatar(employeeId: string): Promise<{ mime: string; data: Buffer }> {
  if (!getEmployee(employeeId)) throw new HttpError(404, 'Not found');
  const raw = await get(`avatar.${employeeId}`);
  const match = DATA_URL.exec(raw || '');
  if (!match) throw new HttpError(404, 'Not found');
  const data = Buffer.from(match[2], 'base64');
  const mime = detectImageMagic(data);
  if (!mime) throw new HttpError(404, 'Not found');
  return { mime, data };
}
