// shared/lib/mcp/handlers/devops/list-queries.ts
//
// Handler for the devops_list_queries MCP tool.
//
// Lists all ADO projects the caller can access, then retrieves shared queries
// from each project and flattens them into a single list. Uses the existing
// AzureDevOpsService.getQueries() method with ctx.adoToken.

import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { McpError } from "@/shared/lib/mcp/scope/errors";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

export async function listQueries(_input: Record<string, never>, ctx: McpContext): Promise<unknown> {
  const org = process.env.AZURE_DEVOPS_ORG;
  if (!org) {
    throw new McpError("internal_error", "AZURE_DEVOPS_ORG is not configured.");
  }

  const service = new AzureDevOpsService(ctx.adoToken, org);

  // Get all accessible projects, then collect shared queries from each.
  let projects: { id: string; name: string }[];
  try {
    projects = await service.getProjects();
  } catch (e: any) {
    throw new McpError("internal_error", `Failed to list ADO projects: ${e?.message ?? String(e)}`);
  }

  // Flatten query tree nodes recursively into {id, name, path} records.
  function flattenNodes(nodes: any[], parentPath = "Shared Queries"): { id: string; name: string; path: string }[] {
    const out: { id: string; name: string; path: string }[] = [];
    for (const node of nodes) {
      const path = `${parentPath}/${node.name as string}`;
      if (!node.isFolder) {
        out.push({ id: node.id as string, name: node.name as string, path });
      }
      if (node.children && Array.isArray(node.children)) {
        out.push(...flattenNodes(node.children, path));
      }
    }
    return out;
  }

  const allQueries: { id: string; name: string; path: string }[] = [];

  for (const project of projects) {
    try {
      const tree = await service.getQueries(project.name);
      allQueries.push(...flattenNodes(tree));
    } catch {
      // Skip projects where queries can't be fetched (permissions, etc.)
    }
  }

  return { count: allQueries.length, queries: allQueries };
}
