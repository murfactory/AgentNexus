import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
  listAllocations,
  computeOverbookings,
  computeWeeklyUsage,
} from "@/features/resource-planner/lib/allocations-repo";
import { loadActor, isManagerOrAdmin } from "@/features/resource-planner/lib/rbac";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (!from || !to) return NextResponse.json({ error: "from/to required (YYYY-MM-DD, Monday)" }, { status: 400 });

  const reqUserIds = url.searchParams.get("user_ids")?.split(",").map((s) => Number(s)).filter((n) => Number.isFinite(n));
  const reqProjectIds = url.searchParams.get("project_ids")?.split(",").filter(Boolean);

  const actor = await loadActor(me.id, me.role);

  let userIdsFilter: number[] | undefined = reqUserIds;
  let projectIdsFilter: string[] | undefined = reqProjectIds;

  if (!isManagerOrAdmin(actor)) {
    if (actor.pmProjectIds.length === 0) {
      // Plain user → only self allocations
      userIdsFilter = [me.id];
    } else {
      // PM → allocations on their projects + self allocations across all types
      projectIdsFilter = (reqProjectIds ?? actor.pmProjectIds).filter((id) =>
        actor.pmProjectIds.includes(id),
      );
      if (projectIdsFilter.length === 0) projectIdsFilter = actor.pmProjectIds;
      userIdsFilter = reqUserIds;
    }
  }

  const allocations = await listAllocations({
    from,
    to,
    user_ids: userIdsFilter,
    project_ids: projectIdsFilter,
  });
  const overbookings = await computeOverbookings(from, to);
  const weeklyUsage = await computeWeeklyUsage(from, to);
  const scopedOverbookings = userIdsFilter
    ? overbookings.filter((o) => userIdsFilter!.includes(o.user_id))
    : overbookings;
  const scopedUsage = userIdsFilter
    ? weeklyUsage.filter((u) => userIdsFilter!.includes(u.user_id))
    : weeklyUsage;
  return NextResponse.json({
    allocations,
    overbookings: scopedOverbookings,
    weeklyUsage: scopedUsage,
  });
}
