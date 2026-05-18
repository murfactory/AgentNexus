// shared/lib/mcp/handlers/devops/get-work-item.ts
//
// Handler for the devops_get_work_item MCP tool.
//
// Fetches a single work item by integer ID (org-level — no project needed)
// together with its comments. Uses AzureDevOpsService with ctx.adoToken.

import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { McpError } from "@/shared/lib/mcp/scope/errors";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { ADO_API_VERSION } from "@/shared/config/defaults";

interface GetWorkItemInput {
  id: number;
}

export async function getWorkItem(input: GetWorkItemInput, ctx: McpContext): Promise<unknown> {
  const org = process.env.AZURE_DEVOPS_ORG;
  if (!org) {
    throw new McpError("internal_error", "AZURE_DEVOPS_ORG is not configured.");
  }

  const service = new AzureDevOpsService(ctx.adoToken, org);

  let item: any;
  try {
    // Org-level endpoint: no project segment required for fetching by numeric ID.
    item = await (service as any).fetch(
      `_apis/wit/workitems/${input.id}?api-version=${ADO_API_VERSION}&$expand=relations`,
    );
  } catch (e: any) {
    const msg: string = e?.message ?? String(e);
    if (msg.includes("404") || msg.includes("does not exist")) {
      throw new McpError("not_found", `Work item #${input.id} not found.`);
    }
    throw new McpError("internal_error", `ADO fetch failed: ${msg}`);
  }

  // Resolve the project name from the AreaPath field so we can fetch comments.
  const areaPath: string = item.fields["System.AreaPath"] ?? "";
  const projectName = areaPath.split("\\")[0] ?? "";

  let comments: any[] = [];
  if (projectName) {
    try {
      const commentsData = await service.getWorkItemComments(projectName, input.id);
      comments = commentsData.comments;
    } catch {
      // Comments are best-effort — don't fail the whole call.
      comments = [];
    }
  }

  // Find parent ID from relations (Hierarchy-Reverse = parent link).
  let parentId: number | null = null;
  if (Array.isArray(item.relations)) {
    const parentRel = item.relations.find(
      (r: any) => r.rel === "System.LinkTypes.Hierarchy-Reverse",
    );
    if (parentRel) {
      const parts = (parentRel.url as string).split("/");
      const parsed = parseInt(parts[parts.length - 1], 10);
      if (!isNaN(parsed)) parentId = parsed;
    }
  }

  return {
    id: item.id as number,
    type: item.fields["System.WorkItemType"] as string,
    title: item.fields["System.Title"] as string,
    state: item.fields["System.State"] as string,
    description: (item.fields["System.Description"] as string) ?? null,
    assignedTo:
      (item.fields["System.AssignedTo"] as any)?.uniqueName ??
      (item.fields["System.AssignedTo"] as any)?.displayName ??
      null,
    parentId,
    url: `https://dev.azure.com/${org}/_workitems/edit/${item.id as number}`,
    comments: comments.map((c: any) => ({
      author: c.createdBy?.uniqueName ?? c.createdBy?.displayName ?? "Unknown",
      text: c.text as string,
      createdAt: c.createdDate as string,
    })),
  };
}
