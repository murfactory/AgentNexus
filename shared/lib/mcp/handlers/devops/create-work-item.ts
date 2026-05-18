// shared/lib/mcp/handlers/devops/create-work-item.ts
//
// Handler for the devops_create_work_item MCP tool.
//
// Creates a new ADO work item using AzureDevOpsService.createWorkItem().
// The project param is required — falls back to AZURE_DEVOPS_DEFAULT_PROJECT
// env var if not supplied in input. Assignee defaults to caller's email.

import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { McpError } from "@/shared/lib/mcp/scope/errors";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

interface CreateWorkItemInput {
  type: "Bug" | "Task" | "User Story" | "Feature" | "Epic";
  title: string;
  description?: string;
  parentId?: number;
  assignee?: string;
  project?: string;
}

export async function createWorkItem(input: CreateWorkItemInput, ctx: McpContext): Promise<unknown> {
  const org = process.env.AZURE_DEVOPS_ORG;
  if (!org) {
    throw new McpError("internal_error", "AZURE_DEVOPS_ORG is not configured.");
  }

  const project = input.project ?? process.env.AZURE_DEVOPS_DEFAULT_PROJECT;
  if (!project) {
    throw new McpError(
      "validation_failed",
      "No project specified. Pass 'project' in the request or set AZURE_DEVOPS_DEFAULT_PROJECT.",
    );
  }

  const service = new AzureDevOpsService(ctx.adoToken, org);

  const fields: Record<string, unknown> = {
    "System.Title": input.title,
  };
  if (input.description) {
    fields["System.Description"] = input.description;
  }
  if (input.assignee ?? ctx.userEmail) {
    fields["System.AssignedTo"] = input.assignee ?? ctx.userEmail;
  }

  let item: any;
  try {
    item = await service.createWorkItem(project, input.type, fields, input.parentId);
  } catch (e: any) {
    throw new McpError("internal_error", `ADO create failed: ${e?.message ?? String(e)}`);
  }

  return {
    id: item.id as number,
    url: `https://dev.azure.com/${org}/_workitems/edit/${item.id as number}`,
    status: "created",
  };
}
