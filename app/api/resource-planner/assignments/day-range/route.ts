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
  splitDateRangeByWeekWithDays,
  currentMondayIso,
} from "@/features/resource-planner/lib/weeks";
import type { AllocationType } from "@/features/resource-planner/types";

/**
 * POST /api/resource-planner/assignments/day-range
 *
 * Day-granular entry for absences (Urlaub/Krank/Feiertag/Training/Intern).
 * Server counts workdays per ISO week and creates one ResourceAllocations row
 * per week with the matching workday_start/workday_end range.
 * Hours = workdays × 8 (or × 4 when half_day = true).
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

  const buckets = splitDateRangeByWeekWithDays(from_date, to_date);
  if (buckets.length === 0) {
    return NextResponse.json(
      { error: "Zeitraum enthält keine Werktage (Mo–Fr)" },
      { status: 400 },
    );
  }

  const firstWeek = buckets[0].week_start;
  const cm = currentMondayIso();
  if (!canEditPastWeek(actor, firstWeek, cm)) {
    return NextResponse.json({ error: "cut-off: past weeks are read-only" }, { status: 409 });
  }

  // Alle Buckets in einer einzigen Group, damit "Gruppe löschen" den
  // ganzen Abwesenheits-Block (auch über uneven Wochen) wipen kann.
  const allocBuckets = buckets.map((b) => ({
    week_start: b.week_start,
    hours: (halfDay ? b.workdays * 0.5 : b.workdays) * HOURS_PER_WORKDAY,
    workday_start: b.workday_start,
    workday_end: b.workday_end,
  }));

  const result = await createAssignment({
    user_id,
    project_id: null,
    allocation_type: allocation_type as AllocationType,
    buckets: allocBuckets,
    note: typeof note === "string" ? note : undefined,
    created_by: me.id,
  });

  return NextResponse.json({
    assignment_group_id: result.group_id,
    allocation_ids: result.allocation_ids,
    total_rows: result.allocation_ids.length,
    from_date,
    to_date,
    half_day: halfDay,
  });
}
