import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";

/**
 * DevOps activity proxy — returns work items for the project's DevOps area.
 *
 * Stub implementation: the existing `AzureDevOpsService`
 * (`shared/lib/services/azure-devops-service.ts`) requires a per-user OAuth
 * access token and does not yet expose a server-side "list by area path"
 * helper. Until that client is extended (server-held app token + area-path
 * filter), this route returns an empty `items[]` with a `warning` flag so
 * the PPT generator (Task 24) can render the Activity slide gracefully.
 *
 * Contract (stable — do not change without updating Task 24 pptx-generator):
 *   { items: Array<{ id: number, title: string, state: string,
 *                    assignee: string, area: string }>,
 *     warning?: string }
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });

  if (!project.devops_project_name || !project.devops_area_path) {
    return NextResponse.json({ items: [], warning: "no devops link configured" });
  }

  // TODO: wire to AzureDevOpsService once a server-side list-by-area helper
  // exists. Preserve the items[] item shape above.
  const items: Array<{
    id: number;
    title: string;
    state: string;
    assignee: string;
    area: string;
  }> = [];
  return NextResponse.json({ items, warning: "devops integration pending" });
}
