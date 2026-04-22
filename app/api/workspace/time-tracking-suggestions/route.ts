import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { listAllocations } from "@/features/resource-planner/lib/allocations-repo";
import { listPlannableProjects } from "@/features/resource-planner/lib/projects-source";
import { currentMondayIso } from "@/features/resource-planner/lib/weeks";

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const wk = currentMondayIso();
  const allocs = await listAllocations({ from: wk, to: wk, user_ids: [me.id] });
  const plannedIds = new Set(allocs.filter((a) => a.project_id).map((a) => a.project_id as string));
  const projects = await listPlannableProjects(me.id);
  return NextResponse.json({
    suggested: projects.filter((p) => plannedIds.has(p.id)),
  });
}
