// shared/lib/mcp/tools/index.ts
//
// Aggregates all per-feature tool arrays into a single TOOLS list.
// M1-M5 will add more feature imports here (workspace, devops, etc.).

import { z } from "zod";
import { KNOWLEDGE_TOOLS } from "./knowledge";
import { WORKSPACE_TOOLS } from "./workspace";
import { DEVOPS_TOOLS } from "./devops";
import { RESOURCE_PLANNER_TOOLS } from "./resource-planner";
import { PROJEKTPLANER_TOOLS } from "./projektplaner";
import { GENERIC_TOOLS } from "./generic";
import { DIAGRAM_GENERATOR_TOOLS } from "./diagram-generator";
import type { McpToolDef } from "@/shared/lib/mcp/types";

export const TOOLS: McpToolDef[] = [
  ...KNOWLEDGE_TOOLS,
  ...WORKSPACE_TOOLS,
  ...DEVOPS_TOOLS,
  ...RESOURCE_PLANNER_TOOLS,
  ...PROJEKTPLANER_TOOLS,
  ...GENERIC_TOOLS,
  ...DIAGRAM_GENERATOR_TOOLS,
];

export const TOOLS_BY_NAME: Record<string, McpToolDef> =
  Object.fromEntries(TOOLS.map(t => [t.name, t]));

// Pre-computed once at module load — JSON Schema is static
export const TOOLS_JSON_SCHEMAS = TOOLS.map(t => ({
  name: t.name,
  description: t.description,
  inputSchema: z.toJSONSchema(t.inputSchema),
}));
