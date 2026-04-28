import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { listProjects, createProject } from "@/features/projektplaner/lib/db/projects-repo";
import { isGlobalAdminOrManager } from "@/features/projektplaner/lib/rbac";
import type { ProjectStatus } from "@/features/projektplaner/types";

const ALL_STATUSES: ProjectStatus[] = ["planned", "active", "paused", "done", "archived"];

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const url = new URL(req.url);
  const statusesParam = url.searchParams.get("statuses");
  const statuses = statusesParam
    ? statusesParam.split(",").filter((s): s is ProjectStatus => ALL_STATUSES.includes(s as ProjectStatus))
    : (["planned", "active"] as ProjectStatus[]);
  const customer_id = url.searchParams.get("customer_id");
  const manager_id = url.searchParams.get("manager_id");
  const q = url.searchParams.get("q") ?? undefined;

  const projects = await listProjects({
    statuses,
    customer_id: customer_id || undefined,
    manager_id: manager_id ? Number(manager_id) : undefined,
    q,
  });
  return NextResponse.json({ projects });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;
  if (!isGlobalAdminOrManager(me)) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const body = await req.json().catch(() => null);
  if (!body?.name) return NextResponse.json({ error: "name required" }, { status: 400 });
  const project = await createProject({
    name: String(body.name),
    customer_id: body.customer_id ?? null,
    manager_id: body.manager_id ? Number(body.manager_id) : (me.id ?? null),
    status: body.status ?? "planned",
    start_date: body.start_date ?? null,
    end_date: body.end_date ?? null,
    color: body.color ?? null,
    devops_project_name: body.devops_project_name ?? null,
    devops_area_path: body.devops_area_path ?? null,
  });
  return NextResponse.json({ project }, { status: 201 });
}
