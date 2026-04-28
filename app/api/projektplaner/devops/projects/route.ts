import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getDevOpsServiceForProjektplaner } from "@/features/projektplaner/lib/devops/decisions-risks-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const svc = await getDevOpsServiceForProjektplaner();
  if ("error" in svc) {
    return NextResponse.json({ error: svc.error.message, projects: [] }, { status: svc.error.status });
  }

  try {
    const projects = await svc.service.getProjects();
    return NextResponse.json({
      projects: projects.map((p) => ({ id: p.id, name: p.name })),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("list devops projects failed:", err);
    return NextResponse.json(
      { error: "failed_to_fetch_projects", detail: msg, projects: [] },
      { status: 502 },
    );
  }
}
