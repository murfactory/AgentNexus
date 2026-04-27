import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { listSnapshots } from "@/features/projektplaner/lib/db/snapshots-repo";
import { canReadProject } from "@/features/projektplaner/lib/rbac";
import { renderHistoryPdf } from "@/features/projektplaner/lib/render-history-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.email)
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id } = await params;
  const project = await getProject(id);
  if (!project)
    return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await canReadProject(project, me))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const snapshots = await listSnapshots(id);
  const buf = await renderHistoryPdf(
    project,
    project.customer_name,
    snapshots,
    me.display_name ?? me.email ?? "user",
  );

  const slug = project.name.replace(/[^a-zA-Z0-9]/g, "_");
  const today = new Date().toISOString().slice(0, 10);
  const body = new Uint8Array(buf);
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="status-history-${slug}-${today}.pdf"`,
    },
  });
}
