import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { getUpcomingMilestones } from "@/features/resource-planner/lib/projects-source";
import { loadActor, isManagerOrAdmin } from "@/features/resource-planner/lib/rbac";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const targetUserId = Number(url.searchParams.get("user_id") ?? me.id);
  if (!Number.isFinite(targetUserId)) {
    return NextResponse.json({ error: "invalid user_id" }, { status: 400 });
  }
  const days = Math.min(60, Math.max(1, Number(url.searchParams.get("days") ?? 14)));

  if (targetUserId !== me.id) {
    const actor = await loadActor(me.id, me.role);
    if (!isManagerOrAdmin(actor)) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
  }

  const milestones = await getUpcomingMilestones(targetUserId, days);
  return NextResponse.json({ milestones });
}
