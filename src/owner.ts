// What the owner said, and small checks every employee's tools share.
import * as db from './db';
import type { Queryable } from './drafts';
import { HttpError } from './http';

// The owner's answers, read through the same connection as the change they guard.
export interface Owner {
  employeeId: string;
  name: string;
  profile: string;
  neverWrite: string;
  timezone: string;
  answers: Record<string, string>;
}

export async function loadOwner(client: Queryable, employeeId: string): Promise<Owner> {
  const { rows } = await client.query("SELECT key, value FROM settings WHERE key LIKE 'general.%' OR key LIKE 'emp.%.q.%'");
  const map = new Map((rows as Array<{ key: string; value: string }>).map((r) => [r.key, r.value]));
  const prefix = `emp.${employeeId}.q.`;
  const answers: Record<string, string> = {};
  for (const [k, v] of map) if (k.startsWith(prefix)) answers[k.slice(prefix.length)] = v.trim();
  return {
    employeeId,
    name: (map.get('general.owner_name') || '').trim(),
    profile: map.get('general.owner_profile') || '',
    neverWrite: map.get('general.never_write') || '',
    timezone: map.get('general.timezone') || 'UTC',
    answers,
  };
}

export function today(timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function text(value: unknown, field: string, max: number, min = 1): string {
  if (typeof value !== 'string' || value.trim().length < min) {
    throw new HttpError(400, `${field} is required${min > 1 ? ` (at least ${min} characters)` : ''}.`);
  }
  const out = value.replace(/\r\n?/g, '\n').trim();
  if (out.length > max) throw new HttpError(400, `${field} must be ${max} characters or fewer.`);
  return out;
}

export function optional(value: unknown, field: string, max: number): string | null {
  if (value === undefined || value === null || value === '') return null;
  return text(value, field, max);
}

// What the owner wrote in this chat. A routine prompt is not the owner typing.
export async function ownerWords(chatId: number): Promise<string> {
  const { rows } = await db.query<{ question: string }>(
    `SELECT c.question FROM employee_chats c
     WHERE c.routine_key IS NULL AND c.draft_id IS NULL AND c.id <= $1
       AND (c.id = $1 OR c.thread_id = (SELECT thread_id FROM employee_chats WHERE id = $1))`,
    [chatId],
  );
  return rows.map((r) => r.question).join('\n');
}

// One text field of a tool.
export const str = (description: string): Record<string, unknown> => ({ type: 'string', description });

export async function count(client: Queryable, sql: string, params: unknown[] = []): Promise<number> {
  return Number((await client.query(sql, params)).rows[0].n);
}

export const EMAIL_ADDRESS = /^[a-z0-9._%+'-]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;
