// shared/lib/mcp/handlers/devops/clone-work-item.ts
//
// Handler for the devops_clone_work_item MCP tool.
//
// Fetches the source work item, then creates a copy in the same (or another)
// project using AzureDevOpsService.createWorkItem(). Fields in `options` are
// merged over the source fields so the caller can override title, description, etc.
// Uses the org-level work-item endpoint for the read (no project needed by ID)
// and the existing createWorkItem helper for the write.

import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { McpError } from "@/shared/lib/mcp/scope/errors";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { ADO_API_VERSION } from "@/shared/config/defaults";

interface CloneWorkItemInput {
  id: number;
  targetProject?: string;
  options?: Record<string, unknown>;
}

export async function cloneWorkItem(input: CloneWorkItemInput, ctx: McpContext): Promise<unknown> {
  const org = process.env.AZURE_DEVOPS_ORG;
  if (!org) {
    throw new McpError("internal_error", "AZURE_DEVOPS_ORG is not configured.");
  }

  const service = new AzureDevOpsService(ctx.adoToken, org);

  // 1. Fetch the source work item at org level (no project needed for numeric ID).
  let source: any;
  try {
    source = await (service as any).fetch(
      `_apis/wit/workitems/${input.id}?api-version=${ADO_API_VERSION}&$expand=relations`,
    );
  } catch (e: any) {
    const msg: string = e?.message ?? String(e);
    if (msg.includes("404") || msg.includes("does not exist")) {
      throw new McpError("not_found", `Work item #${input.id} not found.`);
    }
    throw new McpError("internal_error", `ADO fetch failed: ${msg}`);
  }

  // 2. Determine target project — prefer explicit param, else use source's area path root.
  const sourceProjectFromArea: string = (source.fields["System.AreaPath"] as string)?.split("\\")?.[0] ?? "";
  const targetProject = input.targetProject ?? sourceProjectFromArea;
  if (!targetProject) {
    throw new McpError(
      "validation_failed",
      "Cannot determine target project. Pass 'targetProject' explicitly.",
    );
  }

  // 3. Build field set: copy essential system fields, then apply options overrides.
  const fieldsToCopy: Record<string, unknown> = {};
  for (const key of ["System.Title", "System.Description", "System.WorkItemType"]) {
    if (source.fields[key] !== undefined) {
      fieldsToCopy[key] = source.fields[key];
    }
  }
  // Merge caller-supplied field overrides (options map).
  if (input.options) {
    for (const [k, v] of Object.entries(input.options)) {
      fieldsToCopy[k] = v;
    }
  }

  const workItemType: string = source.fields["System.WorkItemType"] as string;

  let newItem: any;
  try {
    newItem = await service.createWorkItem(targetProject, workItemType, fieldsToCopy);
  } catch (e: any) {
    throw new McpError("internal_error", `ADO clone/create failed: ${e?.message ?? String(e)}`);
  }

  return {
    newId: newItem.id as number,
    url: `https://dev.azure.com/${org}/_workitems/edit/${newItem.id as number}`,
    status: "cloned",
  };
}
