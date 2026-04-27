import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { canReadProject } from "@/features/projektplaner/lib/rbac";
import {
  getDevOpsServiceForProjektplaner,
  listDecisions,
} from "@/features/projektplaner/lib/devops/decisions-risks-client";
import { ADO_DECISION_WIT_TYPE } from "@/features/projektplaner/lib/devops/wit-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await canReadProject(project, me))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  if (!project.devops_project_name) {
    return NextResponse.json({ items: [], unconfigured: true });
  }

  const svc = await getDevOpsServiceForProjektplaner();
  if ("error" in svc) {
    return NextResponse.json({ error: svc.error.message }, { status: svc.error.status });
  }

  try {
    const items = await listDecisions({
      service: svc.service,
      org: process.env.AZURE_DEVOPS_ORG ?? "",
      projectName: project.devops_project_name,
      areaPath: project.devops_area_path ?? null,
    });
    return NextResponse.json({ items });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/WorkItemType|TF401232|TF237108/.test(msg)) {
      return NextResponse.json(
        { items: [], wit_missing: true, wit_type: ADO_DECISION_WIT_TYPE },
        { status: 200 },
      );
    }
    console.error("list decisions failed:", err);
    return NextResponse.json({ error: "devops_query_failed", detail: msg }, { status: 502 });
  }
}
