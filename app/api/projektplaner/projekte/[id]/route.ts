import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject, updateProject, deleteProject } from "@/features/projektplaner/lib/db/projects-repo";
import { listPhases } from "@/features/projektplaner/lib/db/phases-repo";
import { listMilestones } from "@/features/projektplaner/lib/db/milestones-repo";
import { listTeamMembers } from "@/features/projektplaner/lib/db/team-repo";
import { listStatusHistory } from "@/features/projektplaner/lib/db/weekly-status-repo";
import { canEditProject } from "@/features/projektplaner/lib/rbac";
import type { WorkspaceUser } from "@/shared/lib/db/workspace-client";

async function guard(): Promise<{ me?: WorkspaceUser; err?: NextResponse }> {
  const session = await auth();
  if (!session?.user?.email) return { err: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  const me = await getUserByEmail(session.user.email);
  if (!me) return { err: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  const denied = await requireTileAccess("projektplaner");
  if (denied) return { err: denied };
  return { me };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { err } = await guard();
  if (err) return err;
  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  const [phases, milestones, team, history] = await Promise.all([
    listPhases(id),
    listMilestones(id),
    listTeamMembers(id),
    listStatusHistory(id, 1),
  ]);
  return NextResponse.json({ project, phases, milestones, team, latestStatus: history[0] ?? null });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { me, err } = await guard();
  if (err) return err;
  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await canEditProject(project, me!))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const patch = await req.json().catch(() => null);
  if (!patch || typeof patch !== "object") return NextResponse.json({ error: "bad json" }, { status: 400 });
  const updated = await updateProject(id, patch);
  return NextResponse.json({ project: updated });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { me, err } = await guard();
  if (err) return err;
  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await canEditProject(project, me!))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  await deleteProject(id);
  return NextResponse.json({ ok: true });
}
