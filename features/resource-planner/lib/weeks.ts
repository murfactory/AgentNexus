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

/**
 * Splits an inclusive date range (YYYY-MM-DD strings) into per-week buckets
 * containing the count of weekdays (Mon–Fri) intersecting the range.
 * Used for day-granular absence entries that span week boundaries.
 *
 * Example: from=2026-04-23 (Thu) to=2026-04-28 (Tue)
 * → [
 *     { week_start: "2026-04-20", workdays: 2 },  // Thu + Fri
 *     { week_start: "2026-04-27", workdays: 2 },  // Mon + Tue
 *   ]
 */
export function splitDateRangeByWeek(
  fromIso: string,
  toIso: string,
): { week_start: string; workdays: number }[] {
  const from = new Date(`${fromIso}T00:00:00Z`);
  const to = new Date(`${toIso}T00:00:00Z`);
  if (to < from) return [];
  const buckets = new Map<string, number>();
  for (let t = from.getTime(); t <= to.getTime(); t += DAY_MS) {
    const d = new Date(t);
    const dow = d.getUTCDay(); // 0=Sun..6=Sat
    if (dow === 0 || dow === 6) continue; // skip weekends
    const monday = toMondayIso(d);
    buckets.set(monday, (buckets.get(monday) ?? 0) + 1);
  }
  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week_start, workdays]) => ({ week_start, workdays }));
}

/**
 * Like splitDateRangeByWeek but also returns the workday_start (1=Mo..5=Fr)
 * and workday_end of the range within each week, so the UI can render
 * partial weeks (e.g. Wed-Fri) precisely on day-cells.
 */
export function splitDateRangeByWeekWithDays(
  fromIso: string,
  toIso: string,
): { week_start: string; workdays: number; workday_start: number; workday_end: number }[] {
  const from = new Date(`${fromIso}T00:00:00Z`);
  const to = new Date(`${toIso}T00:00:00Z`);
  if (to < from) return [];
  const buckets = new Map<string, { count: number; min: number; max: number }>();
  for (let t = from.getTime(); t <= to.getTime(); t += DAY_MS) {
    const d = new Date(t);
    const dow = d.getUTCDay(); // 0=Sun..6=Sat
    if (dow === 0 || dow === 6) continue; // skip weekends — Mon=1..Fri=5 only
    const monday = toMondayIso(d);
    const cur = buckets.get(monday);
    if (!cur) {
      buckets.set(monday, { count: 1, min: dow, max: dow });
    } else {
      cur.count += 1;
      if (dow < cur.min) cur.min = dow;
      if (dow > cur.max) cur.max = dow;
    }
  }
  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week_start, v]) => ({
      week_start,
      workdays: v.count,
      workday_start: v.min,
      workday_end: v.max,
    }));
}
