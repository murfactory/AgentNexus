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

const ALLOC_TYPES: AllocationType[] = [
  "project",
  "vacation",
  "sick",
  "holiday",
  "training",
  "internal",
];

const WORKDAYS_PER_WEEK = 5;

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const {
    user_id,
    project_id,
    allocation_type,
    from_date,
    to_date,
    hours_per_week,
    note,
  } = body as Record<string, unknown>;

  if (typeof user_id !== "number") return NextResponse.json({ error: "user_id required (number)" }, { status: 400 });
  if (typeof allocation_type !== "string" || !ALLOC_TYPES.includes(allocation_type as AllocationType)) {
    return NextResponse.json({ error: "invalid allocation_type" }, { status: 400 });
  }
  if (typeof hours_per_week !== "number" || hours_per_week < 0.25 || hours_per_week > 60.0) {
    return NextResponse.json({ error: "hours_per_week out of range (0.25..60.0)" }, { status: 400 });
  }
  if (hours_per_week * 4 !== Math.floor(hours_per_week * 4)) {
    return NextResponse.json({ error: "hours_per_week must be 0.25 steps" }, { status: 400 });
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

  if (allocation_type === "project" && !project_id) {
    return NextResponse.json({ error: "project_id required when allocation_type = project" }, { status: 422 });
  }
  if (allocation_type !== "project" && project_id) {
    return NextResponse.json({ error: "project_id must be null for non-project types" }, { status: 422 });
  }
  if (project_id !== null && project_id !== undefined && typeof project_id !== "string") {
    return NextResponse.json({ error: "project_id must be a string or null" }, { status: 400 });
  }

  const actor = await loadActor(me.id, me.role);

  if (user_id !== me.id && !canPlanOtherUser(actor)) {
    return NextResponse.json({ error: "forbidden: cannot plan other users" }, { status: 403 });
  }
  if (!canPlanProject(actor, (project_id as string | null) ?? null, allocation_type, user_id)) {
    return NextResponse.json({ error: "forbidden: not authorized for this project/user" }, { status: 403 });
  }

  // Bucket-Aufteilung mit Werktag-Range pro Woche.
  const buckets = splitDateRangeByWeekWithDays(from_date, to_date);
  if (buckets.length === 0) {
    return NextResponse.json(
      { error: "Zeitraum enthält keine Werktage (Mo–Fr)" },
      { status: 400 },
    );
  }

  const cm = currentMondayIso();
  if (!canEditPastWeek(actor, buckets[0].week_start, cm)) {
    return NextResponse.json({ error: "cut-off: past weeks are read-only" }, { status: 409 });
  }

  // Hours-Pro-Rate pro Bucket: hours_per_week × workdays_in_week / 5.
  // Quarter-Hour-Raster bleibt für volle Wochen (5/5) garantiert; bei
  // angeschnittenen Wochen wird auf 0.25h gerundet (4-tel-Stunde).
  const allocBuckets = buckets.map((b) => {
    const raw = hours_per_week * (b.workdays / WORKDAYS_PER_WEEK);
    const rounded = Math.round(raw * 4) / 4;
    return {
      week_start: b.week_start,
      hours: rounded < 0.25 ? 0.25 : rounded > 60 ? 60 : rounded,
      workday_start: b.workday_start,
      workday_end: b.workday_end,
    };
  });

  const result = await createAssignment({
    user_id,
    project_id: (project_id as string | null) ?? null,
    allocation_type: allocation_type as AllocationType,
    buckets: allocBuckets,
    note: typeof note === "string" ? note : undefined,
    created_by: me.id,
  });
  return NextResponse.json({
    assignment_group_id: result.group_id,
    allocation_ids: result.allocation_ids,
    weeks_created: allocBuckets.length,
  });
}
