import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
  getAllocation,
  updateAllocation,
  deleteAllocation,
} from "@/features/resource-planner/lib/allocations-repo";
import {
  loadActor,
  canPlanProject,
  canPlanOtherUser,
  canEditPastWeek,
} from "@/features/resource-planner/lib/rbac";
import { currentMondayIso } from "@/features/resource-planner/lib/weeks";

type ParamCtx = { params: Promise<{ id: string }> };

async function authorize(id: string) {
  const session = await auth();
  if (!session?.user?.email) {
    return { err: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  }
  const me = await getUserByEmail(session.user.email);
  if (!me) return { err: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  const alloc = await getAllocation(id);
  if (!alloc) return { err: NextResponse.json({ error: "not found" }, { status: 404 }) };

  const actor = await loadActor(me.id, me.role);
  if (alloc.user_id !== me.id && !canPlanOtherUser(actor)) {
    return { err: NextResponse.json({ error: "forbidden" }, { status: 403 }) };
  }
  if (!canPlanProject(actor, alloc.project_id, alloc.allocation_type, alloc.user_id)) {
    return { err: NextResponse.json({ error: "forbidden" }, { status: 403 }) };
  }
  if (!canEditPastWeek(actor, alloc.week_start, currentMondayIso())) {
    return { err: NextResponse.json({ error: "cut-off: past weeks are read-only" }, { status: 409 }) };
  }
  return { alloc };
}

export async function PATCH(req: Request, ctx: ParamCtx) {
  const { id } = await ctx.params;
  const a = await authorize(id);
  if ("err" in a) return a.err;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "invalid json" }, { status: 400 });
  const patch: { hours?: number; note?: string | null } = {};
  if ("hours" in body) {
    const h = (body as { hours: unknown }).hours;
    if (typeof h !== "number" || h < 0.25 || h > 60.0 || h * 4 !== Math.floor(h * 4)) {
      return NextResponse.json({ error: "hours invalid (0.25..60.0, 0.25 steps)" }, { status: 400 });
    }
    patch.hours = h;
  }
  if ("note" in body) {
    const n = (body as { note: unknown }).note;
    patch.note = typeof n === "string" ? n : n === null ? null : null;
  }
  await updateAllocation(id, patch);
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: ParamCtx) {
  const { id } = await ctx.params;
  const a = await authorize(id);
  if ("err" in a) return a.err;
  await deleteAllocation(id);
  return NextResponse.json({ ok: true });
}
