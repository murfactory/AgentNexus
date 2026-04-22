import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { listAllocations } from "@/features/resource-planner/lib/allocations-repo";
import { getUpcomingMilestones } from "@/features/resource-planner/lib/projects-source";
import {
  mondayIsoFromString,
  addWeeksIso,
  currentMondayIso,
} from "@/features/resource-planner/lib/weeks";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const weeks = Math.min(52, Math.max(1, Number(url.searchParams.get("weeks") ?? 4)));
  const fromParam = url.searchParams.get("from");
  const from = fromParam ? mondayIsoFromString(fromParam) : currentMondayIso();
  const to = addWeeksIso(from, weeks - 1);

  const allocations = await listAllocations({ from, to, user_ids: [me.id] });
  const milestones = await getUpcomingMilestones(me.id, weeks * 7);
  return NextResponse.json({ from, to, weeks, allocations, milestones });
}
