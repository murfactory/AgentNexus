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
  mondayIsoFromString,
  weekRangeIso,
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
    from_week,
    to_week,
    days_per_week,
    note,
  } = body as Record<string, unknown>;

  if (typeof user_id !== "number") return NextResponse.json({ error: "user_id required (number)" }, { status: 400 });
  if (typeof allocation_type !== "string" || !ALLOC_TYPES.includes(allocation_type as AllocationType)) {
    return NextResponse.json({ error: "invalid allocation_type" }, { status: 400 });
  }
  if (typeof days_per_week !== "number" || days_per_week < 0.5 || days_per_week > 5.0) {
    return NextResponse.json({ error: "days_per_week out of range (0.5..5.0)" }, { status: 400 });
  }
  if (days_per_week * 2 !== Math.floor(days_per_week * 2)) {
    return NextResponse.json({ error: "days_per_week must be 0.5 steps" }, { status: 400 });
  }
  if (typeof from_week !== "string" || typeof to_week !== "string") {
    return NextResponse.json({ error: "from_week/to_week required (YYYY-MM-DD)" }, { status: 400 });
  }

  const fromMon = mondayIsoFromString(from_week);
  const toMon = mondayIsoFromString(to_week);
  if (fromMon > toMon) return NextResponse.json({ error: "from_week > to_week" }, { status: 400 });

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

  const cm = currentMondayIso();
  if (!canEditPastWeek(actor, fromMon, cm)) {
    return NextResponse.json({ error: "cut-off: past weeks are read-only" }, { status: 409 });
  }

  const weeks = weekRangeIso(fromMon, toMon);
  const result = await createAssignment({
    user_id,
    project_id: (project_id as string | null) ?? null,
    allocation_type: allocation_type as AllocationType,
    weeks,
    days_per_week,
    note: typeof note === "string" ? note : undefined,
    created_by: me.id,
  });
  return NextResponse.json({
    assignment_group_id: result.group_id,
    allocation_ids: result.allocation_ids,
    weeks_created: weeks.length,
  });
}
