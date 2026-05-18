// shared/lib/mcp/tools/generic.ts
//
// Generic MCP tools not tied to a specific feature tile.
// tile: "*" means the caller needs at least one pilot tile (not a specific one).
// The dispatchTool wildcard handler checks this at runtime.

import { z } from "zod";
import type { McpToolDef } from "../types";
import { getJobTool } from "../handlers/generic/get-job";

export const GENERIC_TOOLS: McpToolDef[] = [
  {
    name: "mcp_get_job",
    description:
      "Poll the status of an async MCP job (e.g. projektplaner_export_ppt). Returns status ('pending'|'done'|'failed'), result payload when done, or error text when failed. The job must belong to the caller.",
    inputSchema: z
      .object({
        jobId: z.string().uuid(),
      })
      .strict(),
    handler: getJobTool,
    mutationClass: "read",
    tile: "*",
  },
];
