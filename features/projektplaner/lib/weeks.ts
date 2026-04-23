/** All date strings are YYYY-MM-DD, all weeks are the Monday of that KW. */
export function mondayOf(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00Z");
  const dow = d.getUTCDay(); // 0=Sun .. 6=Sat
  const diff = (dow === 0 ? -6 : 1 - dow);
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}
export function currentMonday(): string {
  return mondayOf(new Date().toISOString().slice(0, 10));
}
export function addWeeks(monday: string, n: number): string {
  const d = new Date(monday + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n * 7);
  return d.toISOString().slice(0, 10);
}
export function weekDiff(from: string, to: string): number {
  const a = new Date(from + "T00:00:00Z").getTime();
  const b = new Date(to + "T00:00:00Z").getTime();
  return Math.round((b - a) / (7 * 24 * 3600 * 1000));
}
/** ISO week number (1..53). */
export function isoWeek(monday: string): number {
  const d = new Date(monday + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 3); // Thursday of that week (ISO)
  const jan1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d.getTime() - jan1.getTime()) / 86400000) + 1) / 7);
}
export function weeksBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const n = weekDiff(from, to);
  for (let i = 0; i <= n; i++) out.push(addWeeks(from, i));
  return out;
}
