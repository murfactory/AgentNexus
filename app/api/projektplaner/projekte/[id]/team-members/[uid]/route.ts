import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { updateTeamMemberRole, removeTeamMember } from "@/features/projektplaner/lib/db/team-repo";
import { canEditProject } from "@/features/projektplaner/lib/rbac";
import { PROJECT_ROLES, type ProjectRole } from "@/features/projektplaner/types";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string; uid: string }> },
) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id, uid } = await params;
  const uidNum = Number(uid);
  if (!Number.isFinite(uidNum)) return NextResponse.json({ error: "bad uid" }, { status: 400 });

  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await canEditProject(project, me))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const project_role = (body as Record<string, unknown> | null)?.project_role;
  if (typeof project_role !== "string" || !PROJECT_ROLES.includes(project_role as ProjectRole)) {
    return NextResponse.json({ error: "project_role invalid" }, { status: 400 });
  }

  await updateTeamMemberRole(id, uidNum, project_role as ProjectRole);
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string; uid: string }> },
) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id, uid } = await params;
  const uidNum = Number(uid);
  if (!Number.isFinite(uidNum)) return NextResponse.json({ error: "bad uid" }, { status: 400 });

  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await canEditProject(project, me))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  await removeTeamMember(id, uidNum);
  return NextResponse.json({ ok: true });
}
