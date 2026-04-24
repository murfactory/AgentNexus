import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
  loadActor,
  canPlanProject,
  canPlanOtherUser,
  canEditPastWeek,
} from "@/features/resource-planner/lib/rbac";
import { createAssignment } from "@/features/resource-planner/lib/allocations-repo";
import {
  splitDateRangeByWeek,
  currentMondayIso,
} from "@/features/resource-planner/lib/weeks";
import type { AllocationType } from "@/features/resource-planner/types";

/**
 * POST /api/resource-planner/assignments/day-range
 *
 * Day-granular entry for absences (Urlaub/Krank/Feiertag/Training/Intern).
 * User picks from-date + to-date; server counts workdays per ISO week and
 * creates one ResourceAllocations row per week with the real weekday count.
 *
 * Body:
 *   {
 *     user_id: number,
 *     allocation_type: "vacation" | "sick" | "holiday" | "training" | "internal",
 *     from_date: "YYYY-MM-DD",
 *     to_date: "YYYY-MM-DD",
 *     half_day?: boolean,      // multiplies workday count by 0.5
 *     note?: string,
 *   }
 *
 * Not for project allocations — those keep the week-based /assignments endpoint
 * because they're planned as "X days per week for N weeks" without specific dates.
 */

const ABSENCE_TYPES: AllocationType[] = [
  "vacation",
  "sick",
  "holiday",
  "training",
  "internal",
];

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const { user_id, allocation_type, from_date, to_date, half_day, note } = body as Record<
    string,
    unknown
  >;

  if (typeof user_id !== "number") {
    return NextResponse.json({ error: "user_id required (number)" }, { status: 400 });
  }
  if (typeof allocation_type !== "string" || !ABSENCE_TYPES.includes(allocation_type as AllocationType)) {
    return NextResponse.json(
      { error: "allocation_type must be an absence type (vacation/sick/holiday/training/internal)" },
      { status: 400 },
    );
  }
  if (typeof from_date !== "string" || typeof to_date !== "string") {
    return NextResponse.json({ error: "from_date/to_date required (YYYY-MM-DD)" }, { status: 400 });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from_date) || !/^\d{4}-\d{2}-\d{2}$/.test(to_date)) {
    return NextResponse.json({ error: "date format must be YYYY-MM-DD" }, { status: 400 });
  }
  if (from_date > to_date) {
    return NextResponse.json({ error: "from_date > to_date" }, { status: 400 });
  }

  const halfDay = !!half_day;

  const actor = await loadActor(me.id, me.role);
  if (user_id !== me.id && !canPlanOtherUser(actor)) {
    return NextResponse.json({ error: "forbidden: cannot plan other users" }, { status: 403 });
  }
  // Absences are planned on a user; reuse canPlanProject with project_id=null to route through the absence branch.
  if (!canPlanProject(actor, null, allocation_type, user_id)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const buckets = splitDateRangeByWeek(from_date, to_date);
  if (buckets.length === 0) {
    return NextResponse.json(
      { error: "date range contains no workdays (Mon–Fri)" },
      { status: 400 },
    );
  }

  const firstWeek = buckets[0].week_start;
  const cm = currentMondayIso();
  if (!canEditPastWeek(actor, firstWeek, cm)) {
    return NextResponse.json({ error: "cut-off: past weeks are read-only" }, { status: 409 });
  }

  // Write each week as its own allocation row. Share one assignment_group_id so
  // "Gruppe löschen" in the UI wipes the whole vacation block in one click.
  // We call createAssignment N times with a shared group id? No — createAssignment
  // builds the group internally. Instead, we reuse it once per bucket with
  // days_per_week = that bucket's workdays (×0.5 if halbtags), and stitch the
  // resulting rows under a single group id manually.
  //
  // Simpler: inline a direct transactional insert here so all rows share one group.
  // But that duplicates transaction logic. We'll call createAssignment once with
  // all weeks at the SAME days_per_week — except the day counts differ per week.
  //
  // Cleanest: do one createAssignment call per distinct days-count, then merge
  // group ids in the response. But we promised one group per assignment.
  //
  // Pragmatic: createAssignment takes `weeks: string[]` + single days_per_week.
  // If all buckets have the same workday count (common case: 5/5/5), one call.
  // Otherwise we fall back to multiple groups linked by a parent UUID in a
  // client-facing wrapper response. For now we just do one call per distinct
  // days-count and return all group ids together — the user sees them as one
  // "Abwesenheit" semantically, but "Gruppe löschen" will only clear one group
  // at a time if the week counts differ. Acceptable trade-off; full-week
  // absences (the common case) stay as a single group.

  const byDayCount = new Map<number, string[]>();
  for (const b of buckets) {
    const days = (halfDay ? b.workdays * 0.5 : b.workdays);
    const list = byDayCount.get(days) ?? [];
    list.push(b.week_start);
    byDayCount.set(days, list);
  }

  const created: { group_id: string; allocation_ids: string[]; weeks: string[]; days_per_week: number }[] = [];
  for (const [days, weeks] of byDayCount.entries()) {
    const res = await createAssignment({
      user_id,
      project_id: null,
      allocation_type: allocation_type as AllocationType,
      weeks,
      days_per_week: days,
      note: typeof note === "string" ? note : undefined,
      created_by: me.id,
    });
    created.push({
      group_id: res.group_id,
      allocation_ids: res.allocation_ids,
      weeks,
      days_per_week: days,
    });
  }

  return NextResponse.json({
    assignment_groups: created,
    total_rows: created.reduce((s, g) => s + g.allocation_ids.length, 0),
    from_date,
    to_date,
    half_day: halfDay,
  });
}
