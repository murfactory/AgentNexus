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
 * Server counts workdays per ISO week and creates one ResourceAllocations row
 * per week. Hours = workdays × 8 (or × 4 when half_day = true).
 */

const ABSENCE_TYPES: AllocationType[] = [
  "vacation",
  "sick",
  "holiday",
  "training",
  "internal",
];

const HOURS_PER_WORKDAY = 8;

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

  // Group buckets by hours-per-week so all weeks with the same workday count
  // share one assignment_group_id. Common case (full weeks Mon-Fri) → single group.
  const byHourCount = new Map<number, string[]>();
  for (const b of buckets) {
    const hours = (halfDay ? b.workdays * 0.5 : b.workdays) * HOURS_PER_WORKDAY;
    const list = byHourCount.get(hours) ?? [];
    list.push(b.week_start);
    byHourCount.set(hours, list);
  }

  const created: { group_id: string; allocation_ids: string[]; weeks: string[]; hours_per_week: number }[] = [];
  for (const [hours, weeks] of byHourCount.entries()) {
    const res = await createAssignment({
      user_id,
      project_id: null,
      allocation_type: allocation_type as AllocationType,
      weeks,
      hours_per_week: hours,
      note: typeof note === "string" ? note : undefined,
      created_by: me.id,
    });
    created.push({
      group_id: res.group_id,
      allocation_ids: res.allocation_ids,
      weeks,
      hours_per_week: hours,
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
