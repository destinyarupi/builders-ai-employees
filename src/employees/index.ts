// Registry of all employees.
// Adding a fifth employee takes one new file in src/employees/, its text files in staff/,
// and one line adding it to BUILTIN_EMPLOYEES below.
import { researcher } from './researcher';
import { outreach } from './outreach';
import { career } from './career';
import { social } from './social';
import type { EmployeeDefinition } from './types';

const BUILTIN_EMPLOYEES: EmployeeDefinition[] = [
  researcher,
  outreach,
  career,
  social,
];

const registry = new Map<string, EmployeeDefinition>(
  BUILTIN_EMPLOYEES.map((emp) => [emp.id, emp]),
);

const SLUG = /^[a-z][a-z0-9_-]{1,31}$/;

export function listEmployees(): EmployeeDefinition[] {
  return Array.from(registry.values());
}

export function getEmployee(id: string): EmployeeDefinition | null {
  return registry.get(id) || null;
}

export function hasEmployee(id: string): boolean {
  return registry.has(id);
}

// Allows registering an extra employee definition (also used by tests to verify extensibility).
export function registerEmployee(def: EmployeeDefinition): void {
  if (!SLUG.test(def.id)) {
    throw new Error(`Invalid employee id "${def.id}"`);
  }
  registry.set(def.id, def);
}

export function unregisterEmployee(id: string): void {
  if (BUILTIN_EMPLOYEES.some((e) => e.id === id)) return;
  registry.delete(id);
}

export type { DayCode, EmployeeDefinition, NoteLimit, RoutineSpec, SetupQuestion } from './types';
