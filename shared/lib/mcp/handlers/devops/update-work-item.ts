// shared/lib/mcp/handlers/devops/update-work-item.ts
//
// Handler for the devops_update_work_item MCP tool.
//
// Updates an existing ADO work item's state and/or assignee.
// At least one of {state, assignee} must be provided — validated before ADO call.
// Uses AzureDevOpsService.updateWorkItem() which does a JSON Patch against
// the org-level work-item endpoint (no project required when updating by ID).

import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { McpError } from "@/shared/lib/mcp/scope/errors";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { ADO_API_VERSION } from "@/shared/config/defaults";

interface UpdateWorkItemInput {
  id: number;
  state?: string;
  assignee?: string;
}

export async function updateWorkItem(input: UpdateWorkItemInput, ctx: McpContext): Promise<unknown> {
  if (!input.state && !input.assignee) {
    throw new McpError(
      "validation_failed",
      "At least one of {state, assignee} must be provided.",
    );
  }

  const org = process.env.AZURE_DEVOPS_ORG;
  if (!org) {
    throw new McpError("internal_error", "AZURE_DEVOPS_ORG is not configured.");
  }

  const service = new AzureDevOpsService(ctx.adoToken, org);

  // Build the PATCH document directly — updateWorkItem on the service takes a
  // project name, but ADO also accepts the org-level endpoint by work item ID.
  const patchDocument: { op: string; path: string; value: unknown }[] = [];

  if (input.state) {
    patchDocument.push({ op: "replace", path: "/fields/System.State", value: input.state });
  }
  if (input.assignee) {
    patchDocument.push({ op: "replace", path: "/fields/System.AssignedTo", value: input.assignee });
  }

  try {
    await (service as any).fetch(
      `_apis/wit/workitems/${input.id}?api-version=${ADO_API_VERSION}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json-patch+json" },
        body: JSON.stringify(patchDocument),
      },
    );
  } catch (e: any) {
    const msg: string = e?.message ?? String(e);
    if (msg.includes("404") || msg.includes("does not exist")) {
      throw new McpError("not_found", `Work item #${input.id} not found.`);
    }
    throw new McpError("internal_error", `ADO update failed: ${msg}`);
  }

  return { id: input.id, status: "updated" };
}
