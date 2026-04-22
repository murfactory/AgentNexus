import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
  deleteAssignmentGroup,
  getAssignmentGroupHeader,
} from "@/features/resource-planner/lib/allocations-repo";
import {
  loadActor,
  canPlanProject,
  canPlanOtherUser,
  canEditPastWeek,
} from "@/features/resource-planner/lib/rbac";
import { currentMondayIso } from "@/features/resource-planner/lib/weeks";

type ParamCtx = { params: Promise<{ group_id: string }> };

export async function DELETE(_req: Request, ctx: ParamCtx) {
  const { group_id } = await ctx.params;
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const head = await getAssignmentGroupHeader(group_id);
  if (!head) return NextResponse.json({ error: "not found" }, { status: 404 });

  const actor = await loadActor(me.id, me.role);
  if (head.user_id !== me.id && !canPlanOtherUser(actor)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (!canPlanProject(actor, head.project_id, head.allocation_type, head.user_id)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (!canEditPastWeek(actor, head.first_week, currentMondayIso())) {
    return NextResponse.json({ error: "cut-off: past weeks are read-only" }, { status: 409 });
  }

  await deleteAssignmentGroup(group_id);
  return NextResponse.json({ ok: true });
}
