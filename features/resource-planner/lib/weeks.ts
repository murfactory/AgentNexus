/**
 * Week helpers for Resource Planner.
 * All dates are handled in UTC and represented as YYYY-MM-DD strings where possible.
 * A "week" is always identified by its Monday (ISO week convention).
 */

const DAY_MS = 86_400_000;

export function toMondayIso(date: Date): string {
  const d = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  const day = d.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const offset = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

export function mondayIsoFromString(ymd: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
    return toMondayIso(new Date(`${ymd}T00:00:00Z`));
  }
  return toMondayIso(new Date(ymd));
}

export function weekRangeIso(fromMonday: string, toMonday: string): string[] {
  const out: string[] = [];
  let cur = new Date(`${fromMonday}T00:00:00Z`);
  const end = new Date(`${toMonday}T00:00:00Z`);
  while (cur <= end) {
    out.push(cur.toISOString().slice(0, 10));
    cur = new Date(cur.getTime() + 7 * DAY_MS);
  }
  return out;
}

export function currentMondayIso(): string {
  return toMondayIso(new Date());
}

export function addWeeksIso(mondayIso: string, weeks: number): string {
  const d = new Date(`${mondayIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + weeks * 7);
  return d.toISOString().slice(0, 10);
}

export function isoWeekOf(mondayIso: string): { year: number; week: number } {
  const d = new Date(`${mondayIso}T00:00:00Z`);
  const target = new Date(d);
  // Thursday of ISO week determines week number
  target.setUTCDate(d.getUTCDate() + 3);
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
  const diffDays = (target.getTime() - firstThursday.getTime()) / DAY_MS;
  return { year: target.getUTCFullYear(), week: 1 + Math.round(diffDays / 7) };
}
