import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { listTeamMembers, addTeamMember } from "@/features/projektplaner/lib/db/team-repo";
import { canEditProject, isGlobalAdminOrManager } from "@/features/projektplaner/lib/rbac";
import { PROJECT_ROLES, type ProjectRole } from "@/features/projektplaner/types";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id } = await params;
  const team = await listTeamMembers(id);
  return NextResponse.json({ team });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });

  // Allow project editors OR any global admin/manager (Resource Planner
  // "Add as Team Member" convenience flow — spec §7.3).
  const allowed = (await canEditProject(project, me)) || isGlobalAdminOrManager(me);
  if (!allowed) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const { user_id, project_role } = body as Record<string, unknown>;
  if (typeof user_id !== "number" || !Number.isFinite(user_id)) {
    return NextResponse.json({ error: "user_id must be a number" }, { status: 400 });
  }
  let role: ProjectRole = "consultant";
  if (project_role !== undefined && project_role !== null) {
    if (typeof project_role !== "string" || !PROJECT_ROLES.includes(project_role as ProjectRole)) {
      return NextResponse.json({ error: "project_role invalid" }, { status: 400 });
    }
    role = project_role as ProjectRole;
  }

  await addTeamMember(id, user_id, role);
  const team = await listTeamMembers(id);
  return NextResponse.json({ team }, { status: 201 });
}
