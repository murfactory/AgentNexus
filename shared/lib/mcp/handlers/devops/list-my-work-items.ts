// shared/lib/mcp/handlers/devops/list-my-work-items.ts
//
// Handler for the devops_list_my_work_items MCP tool.
//
// Uses the existing AzureDevOpsService (shared/lib/services/azure-devops-service.ts)
// with the caller's Entra bearer token (ctx.adoToken) forwarded from the MCP
// Authorization header — the same token flow used by app/api/devops/* routes.
//
// ADO WIQL query is issued at org level (no project segment) so it searches
// across all projects the caller has access to.

import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { McpError } from "@/shared/lib/mcp/scope/errors";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { ADO_API_VERSION } from "@/shared/config/defaults";

interface ListMyWorkItemsInput {
  state?: string;
}

export async function listMyWorkItems(input: ListMyWorkItemsInput, ctx: McpContext): Promise<unknown> {
  const org = process.env.AZURE_DEVOPS_ORG;
  if (!org) {
    throw new McpError("internal_error", "AZURE_DEVOPS_ORG is not configured.");
  }

  const service = new AzureDevOpsService(ctx.adoToken, org);

  // Build WIQL — filter by AssignedTo (email) and optionally by State.
  // The org-level WIQL endpoint searches across all projects.
  const stateClause =
    input.state && input.state !== "All"
      ? ` AND [System.State] = '${input.state.replace(/'/g, "''")}'`
      : "";

  const wiql = {
    query: `SELECT [System.Id], [System.Title], [System.WorkItemType], [System.State], [System.AssignedTo]
            FROM WorkItems
            WHERE [System.AssignedTo] = '${ctx.userEmail.replace(/'/g, "''")}'${stateClause}
              AND [System.State] <> 'Removed'
            ORDER BY [System.ChangedDate] DESC`,
  };

  let ids: number[];
  try {
    const wiqlUrl = `_apis/wit/wiql?api-version=${ADO_API_VERSION}`;
    const result = await (service as any).fetch(wiqlUrl, {
      method: "POST",
      body: JSON.stringify(wiql),
    });
    ids = (result.workItems as { id: number }[]).map((w) => w.id);
  } catch (e: any) {
    throw new McpError("internal_error", `ADO WIQL failed: ${e?.message ?? String(e)}`);
  }

  if (ids.length === 0) {
    return { count: 0, workItems: [] };
  }

  // Batch-fetch details (max 200 per request)
  let items: any[] = [];
  try {
    const chunks: number[][] = [];
    for (let i = 0; i < ids.length; i += 200) chunks.push(ids.slice(i, i + 200));
    for (const chunk of chunks) {
      const details = await (service as any).fetch(
        `_apis/wit/workitems?ids=${chunk.join(",")}&fields=System.Id,System.Title,System.WorkItemType,System.State,System.AssignedTo&api-version=${ADO_API_VERSION}`,
      );
      items = [...items, ...details.value];
    }
  } catch (e: any) {
    throw new McpError("internal_error", `ADO work items fetch failed: ${e?.message ?? String(e)}`);
  }

  return {
    count: items.length,
    workItems: items.map((i: any) => ({
      id: i.id as number,
      type: i.fields["System.WorkItemType"] as string,
      title: i.fields["System.Title"] as string,
      state: i.fields["System.State"] as string,
      assignedTo:
        (i.fields["System.AssignedTo"] as any)?.uniqueName ??
        (i.fields["System.AssignedTo"] as any)?.displayName ??
        null,
      url: `https://dev.azure.com/${org}/_workitems/edit/${i.id as number}`,
    })),
  };
}
