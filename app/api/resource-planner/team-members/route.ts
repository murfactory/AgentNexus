import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { upsertTeamMember } from "@/features/resource-planner/lib/projects-source";
import { loadActor, canPlanProject } from "@/features/resource-planner/lib/rbac";

const ROLE_VALUES = ["pm", "po", "consultant", "dev", "tester"] as const;

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "invalid json" }, { status: 400 });
  const { project_id, user_id, project_role } = body as Record<string, unknown>;
  if (typeof project_id !== "string" || typeof user_id !== "number") {
    return NextResponse.json({ error: "project_id/user_id required" }, { status: 400 });
  }
  const role =
    typeof project_role === "string" && (ROLE_VALUES as readonly string[]).includes(project_role)
      ? project_role
      : "consultant";

  const actor = await loadActor(me.id, me.role);
  if (!canPlanProject(actor, project_id, "project", user_id)) {
    return NextResponse.json({ error: "forbidden: not authorized for this project" }, { status: 403 });
  }

  await upsertTeamMember(project_id, user_id, role);
  return NextResponse.json({ ok: true });
}
