// Wall-clock time in the owner's time zone, with built-in Intl only.
import type { DayCode } from './employees';

export interface LocalWallClock {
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

export function prevDateStr(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - 1));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function nextDateStr(dateStr: string): string {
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


// "2026-12-28 14:00" or "2026-12-28T14:00" on the owner's clock. Null when it is not a real day and time.
export function parseLocal(value: string, timeZone: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ]([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!m) return null;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  if (new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toISOString().slice(0, 10) !== day) return null;
  return scheduledUtcForLocalDate(day, `${m[4]}:${m[5]}`, timeZone);
}

export function toLocal(date: Date, timeZone: string): string {
  const c = getLocalWallClock(date, timeZone);
  return `${c.dateStr}T${pad2(c.hour)}:${pad2(c.minute)}`;
}
