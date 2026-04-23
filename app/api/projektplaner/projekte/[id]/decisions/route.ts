import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { listTeamMembers } from "@/features/projektplaner/lib/db/team-repo";
import {
  listDecisions,
  createDecision,
  type DecisionListFilter,
} from "@/features/projektplaner/lib/db/decisions-repo";
import { canEditStatus } from "@/features/projektplaner/lib/rbac";

const FILTERS: DecisionListFilter[] = ["open", "closed", "all"];

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id } = await params;
  const url = new URL(req.url);
  const raw = url.searchParams.get("status");
  const filter: DecisionListFilter = FILTERS.includes(raw as DecisionListFilter)
    ? (raw as DecisionListFilter)
    : "all";
  const decisions = await listDecisions(id, filter);
  return NextResponse.json({ decisions });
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
  if (me.id == null) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const teamMembers = await listTeamMembers(id);
  const isTeamMember = teamMembers.some((m) => m.user_id === me.id);
  const allowed = (await canEditStatus(project, me)) || isTeamMember || me.role === "admin";
  if (!allowed) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const b = body as Record<string, unknown>;
  const decision_text = typeof b.decision_text === "string" ? b.decision_text.trim() : "";
  if (!decision_text) {
    return NextResponse.json({ error: "decision_text required" }, { status: 400 });
  }

  const decision = await createDecision(id, me.id, {
    decision_text,
    details: typeof b.details === "string" ? b.details : null,
    assignee_user_id: typeof b.assignee_user_id === "number" ? b.assignee_user_id : null,
    due_date: typeof b.due_date === "string" ? b.due_date : null,
    ado_id: typeof b.ado_id === "number" ? b.ado_id : null,
  });
  return NextResponse.json({ decision }, { status: 201 });
}
