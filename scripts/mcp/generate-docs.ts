// scripts/mcp/generate-docs.ts
//
// Code → Docs generator for the MCP server.
// Reads TOOLS from shared/lib/mcp/tools/index.ts and writes:
//   .claude/skills/mcp-nexus/SKILL.md     — Consumer-Skill (generated, do not edit)
//   docs/mcp-tools.md                     — Human reference table
//   app/api/public/v1/openapi.json/route.ts — OpenAPI 3.1 route (env-gated)
//
// Run via: npm run mcp:generate-docs
// Uses Zod v4 built-in z.toJSONSchema() — no zod-to-json-schema needed.

// ---------------------------------------------------------------------------
// Stub env vars BEFORE any shared/lib/* imports so Azure clients don't throw.
// These stubs are only used at parse/import time — no real Azure calls are made.
// ---------------------------------------------------------------------------
process.env.AZURE_SEARCH_ENDPOINT ??= "https://stub.search.windows.net";
process.env.AZURE_SEARCH_KEY ??= "stub-key";
process.env.AZURE_OPENAI_ENDPOINT ??= "https://stub.openai.azure.com";
process.env.AZURE_OPENAI_API_KEY ??= "stub-key";
process.env.AUTH_SECRET ??= "stub-secret-32-chars-padded-here!!";
process.env.AUTH_MICROSOFT_ENTRA_ID_TENANT_ID ??= "stub-tenant";
process.env.AUTH_MICROSOFT_ENTRA_ID_ID ??= "stub-client-id";
process.env.DATABASE_URL ??= "stub-db-url";
process.env.MSSQL_SERVER ??= "stub-server";
process.env.MSSQL_DATABASE ??= "stub-db";
process.env.MSSQL_USER ??= "stub-user";
process.env.MSSQL_PASSWORD ??= "stub-password";

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

// Path resolution: this file lives at scripts/mcp/generate-docs.ts
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..", "..");

// tsx resolves tsconfig paths automatically when tsconfig.json is present.
// We use the relative path form to avoid @/ alias resolution issues.
import { TOOLS } from "../../shared/lib/mcp/tools/index.js";
import type { McpToolDef } from "../../shared/lib/mcp/types.js";

// ---------------------------------------------------------------------------
// TOOL_REST_MAP — hand-coded mapping: tool name → REST path + HTTP method.
// Update this map whenever a new tool and REST route are added.
// ---------------------------------------------------------------------------

const TOOL_REST_MAP: Record<string, { path: string; method: string }> = {
  // Knowledge Base
  list_customers: { path: "/api/public/v1/knowledge/customers", method: "GET" },
  get_customer_profile: { path: "/api/public/v1/knowledge/customers/{slug}/profile", method: "GET" },
  search: { path: "/api/public/v1/knowledge/search", method: "POST" },
  get_source: { path: "/api/public/v1/knowledge/customers/{slug}/sources/{source}", method: "GET" },
  ask: { path: "/api/public/v1/knowledge/customers/{slug}/ask", method: "POST" },
  find_symbol: { path: "/api/public/v1/knowledge/customers/{slug}/symbols/{name}", method: "GET" },
  list_files: { path: "/api/public/v1/knowledge/customers/{slug}/files", method: "GET" },
  read_file: { path: "/api/public/v1/knowledge/customers/{slug}/source-file", method: "GET" },
  search_code: { path: "/api/public/v1/knowledge/customers/{slug}/search-code", method: "POST" },
  find_references: { path: "/api/public/v1/knowledge/customers/{slug}/references/{name}", method: "GET" },

  // Workspace
  workspace_list_todos: { path: "/api/public/v1/workspace/todos", method: "GET" },
  workspace_create_todo: { path: "/api/public/v1/workspace/todos", method: "POST" },
  workspace_update_todo: { path: "/api/public/v1/workspace/todos/{todoId}", method: "PATCH" },
  workspace_list_notes: { path: "/api/public/v1/workspace/notes", method: "GET" },
  workspace_create_note: { path: "/api/public/v1/workspace/notes", method: "POST" },
  workspace_list_projects: { path: "/api/public/v1/workspace/projects", method: "GET" },
  workspace_get_time_summary: { path: "/api/public/v1/workspace/time/summary", method: "POST" },
  workspace_log_time: { path: "/api/public/v1/workspace/time/entries", method: "POST" },

  // DevOps
  devops_list_my_work_items: { path: "/api/public/v1/devops/work-items", method: "GET" },
  devops_get_work_item: { path: "/api/public/v1/devops/work-items/{id}", method: "GET" },
  devops_create_work_item: { path: "/api/public/v1/devops/work-items", method: "POST" },
  devops_update_work_item: { path: "/api/public/v1/devops/work-items/{id}", method: "PATCH" },
  devops_list_queries: { path: "/api/public/v1/devops/queries", method: "GET" },
  devops_clone_work_item: { path: "/api/public/v1/devops/work-items/{id}/clone", method: "POST" },

  // Resource Planner
  resource_planner_list_customers_for_user: { path: "/api/public/v1/resource-planner/customers", method: "GET" },
  resource_planner_get_week: { path: "/api/public/v1/resource-planner/weeks/{week}", method: "GET" },
  resource_planner_allocate: { path: "/api/public/v1/resource-planner/allocations", method: "POST" },
  resource_planner_update_allocation: { path: "/api/public/v1/resource-planner/allocations/{allocationId}", method: "PATCH" },
  resource_planner_delete_allocation: { path: "/api/public/v1/resource-planner/allocations/{allocationId}", method: "DELETE" },

  // Projektplaner
  projektplaner_list_projects: { path: "/api/public/v1/projektplaner/projects", method: "GET" },
  projektplaner_get_status: { path: "/api/public/v1/projektplaner/projects/{id}/status", method: "GET" },
  projektplaner_list_phases: { path: "/api/public/v1/projektplaner/projects/{id}/phases", method: "GET" },
  projektplaner_list_risks_decisions: { path: "/api/public/v1/projektplaner/projects/{id}/risks-decisions", method: "GET" },
  projektplaner_create_snapshot: { path: "/api/public/v1/projektplaner/snapshots", method: "POST" },
  projektplaner_export_ppt: { path: "/api/public/v1/projektplaner/exports/ppt", method: "POST" },

  // Diagram Generator
  diagram_generator_create: { path: "/api/public/v1/diagram-generator/diagrams", method: "POST" },
  diagram_generator_list_recent: { path: "/api/public/v1/diagram-generator/diagrams", method: "GET" },
  diagram_generator_export_png: { path: "/api/public/v1/diagram-generator/diagrams/png", method: "POST" },

  // Generic
  mcp_get_job: { path: "/api/public/v1/jobs/{jobId}", method: "GET" },
};

function restUrlFor(toolName: string): { path: string; method: string } | undefined {
  return TOOL_REST_MAP[toolName];
}

// ---------------------------------------------------------------------------
// Feature grouping
// ---------------------------------------------------------------------------

const PREFIX_LABEL: Record<string, string> = {
  list: "Knowledge Base",
  get: "Knowledge Base",
  search: "Knowledge Base",
  ask: "Knowledge Base",
  find: "Knowledge Base",
  read: "Knowledge Base",
  workspace: "Workspace",
  devops: "DevOps",
  resource: "Resource Planner",
  projektplaner: "Projektplaner",
  diagram: "Diagram Generator",
  mcp: "Generic",
};

function labelFor(prefix: string): string {
  return PREFIX_LABEL[prefix] ?? prefix;
}

function groupByFeature(tools: McpToolDef[]): Map<string, McpToolDef[]> {
  const ORDER = ["Knowledge Base", "Workspace", "DevOps", "Resource Planner", "Projektplaner", "Diagram Generator", "Generic"];
  const groups = new Map<string, McpToolDef[]>(ORDER.map(l => [l, []]));

  for (const t of tools) {
    const prefix = t.name.split("_")[0];
    const label = labelFor(prefix);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label)!.push(t);
  }
  // Remove empty groups
  for (const [k, v] of groups) {
    if (v.length === 0) groups.delete(k);
  }
  return groups;
}

// ---------------------------------------------------------------------------
// Zod v4 → JSON Schema
// ---------------------------------------------------------------------------

function toJsonSchema(schema: z.ZodSchema): unknown {
  try {
    return z.toJSONSchema(schema);
  } catch {
    return { type: "object", description: "(schema not representable as JSON Schema)" };
  }
}

// ---------------------------------------------------------------------------
// Render: Consumer Skill (.claude/skills/mcp-nexus/SKILL.md)
// ---------------------------------------------------------------------------

function renderConsumerSkill(): string {
  const grouped = groupByFeature(TOOLS);
  const lines: string[] = [];

  lines.push("---");
  lines.push("name: mcp-nexus");
  lines.push("description: How to use the RSM Solution Nexus MCP tools. Lists all available tools by feature with input schemas and typical workflows.");
  lines.push("---");
  lines.push("");
  lines.push("# RSM Solution Nexus — MCP Tools");
  lines.push("");
  lines.push(`Total tools: **${TOOLS.length}**. Auto-generated from \`shared/lib/mcp/tools/*.ts\` — do NOT edit by hand. Re-run \`npm run mcp:generate-docs\` after any tool change.`);
  lines.push("");
  lines.push("## Authentication");
  lines.push("");
  lines.push("All tools require a valid Entra ID Bearer token in the `Authorization` header. Users must also have MCP opt-in enabled (toggle in /settings) and the relevant feature tile assigned.");
  lines.push("");

  for (const [feature, tools] of grouped) {
    if (tools.length === 0) continue;
    lines.push(`## ${feature}`);
    lines.push("");

    for (const t of tools) {
      lines.push(`### \`${t.name}\``);
      lines.push("");
      lines.push(t.description);
      lines.push("");

      if (t.destructive) {
        lines.push("**DESTRUCTIVE — confirm with user before calling. Cannot be undone.**");
        lines.push("");
      }

      lines.push(`- **Mutation class:** \`${t.mutationClass}\``);
      lines.push(`- **Required tile:** \`${t.tile}\``);

      const rest = restUrlFor(t.name);
      if (rest) {
        lines.push(`- **REST mirror:** \`${rest.method} ${rest.path}\``);
      }

      lines.push("- **Input schema:**");
      lines.push("```json");
      lines.push(JSON.stringify(toJsonSchema(t.inputSchema), null, 2));
      lines.push("```");
      lines.push("");
    }
  }

  lines.push("## Error Codes");
  lines.push("");
  lines.push("| Code | HTTP | Meaning | Action |");
  lines.push("|---|---|---|---|");
  lines.push("| `mcp_opt_in_required` | 403 | User must enable MCP in /settings | Surface to user; do not retry |");
  lines.push("| `tile_forbidden` | 403 | User lacks the feature tile | Surface to user; do not retry |");
  lines.push("| `resource_not_owned` | 403 | User does not own this resource | Surface to user; do not retry |");
  lines.push("| `not_found` | 404 | ID/slug does not exist | Check `hint` field for valid values |");
  lines.push("| `validation_failed` | 422 | Input does not match schema | Fix args, retry |");
  lines.push("| `rate_limited` | 429 | Rate-limit bucket empty | Wait `retryAfterSec`, then retry |");
  lines.push("");
  lines.push("## Async Jobs");
  lines.push("");
  lines.push("Tools that return `{ jobId, status: 'pending' }` run asynchronously. Poll `mcp_get_job({ jobId })` until `status` is `'done'` or `'failed'`. Suggested poll interval: 5 s.");

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Render: Human Reference Table (docs/mcp-tools.md)
// ---------------------------------------------------------------------------

function renderHumanRef(): string {
  const lines: string[] = [];
  lines.push("# MCP Tools — Human Reference");
  lines.push("");
  lines.push("Auto-generated. Do not edit. Re-run `npm run mcp:generate-docs`.");
  lines.push("");
  lines.push(`Total tools: **${TOOLS.length}**`);
  lines.push("");
  lines.push("| Tool | Class | Tile | REST | Destructive |");
  lines.push("|---|---|---|---|---|");

  for (const t of TOOLS) {
    const rest = restUrlFor(t.name);
    const restCell = rest ? `\`${rest.method} ${rest.path}\`` : "—";
    const destructive = t.destructive ? "YES" : "";
    lines.push(`| \`${t.name}\` | ${t.mutationClass} | \`${t.tile}\` | ${restCell} | ${destructive} |`);
  }

  lines.push("");
  lines.push("## Feature Summary");
  lines.push("");

  const grouped = groupByFeature(TOOLS);
  lines.push("| Feature | Tools |");
  lines.push("|---|---|");
  for (const [feature, tools] of grouped) {
    if (tools.length > 0) {
      lines.push(`| ${feature} | ${tools.length} |`);
    }
  }

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Render: OpenAPI 3.1 spec (as Next.js route.ts content)
// ---------------------------------------------------------------------------

function renderOpenApiRouteTs(): string {
  const paths: Record<string, Record<string, unknown>> = {};

  for (const t of TOOLS) {
    const url = restUrlFor(t.name);
    if (!url) continue;

    const method = url.method.toLowerCase();
    const pathKey = url.path;

    if (!paths[pathKey]) paths[pathKey] = {};

    const operation: Record<string, unknown> = {
      operationId: t.name,
      summary: t.description,
      security: [{ bearerAuth: [] }],
      responses: {
        "200": { description: "OK" },
        "401": { description: "Unauthorized" },
        "403": { description: "Forbidden (tile or opt-in)" },
        "422": { description: "Validation failed" },
        "429": { description: "Rate limited" },
      },
    };

    if (t.mutationClass === "write") {
      operation.requestBody = {
        required: true,
        content: {
          "application/json": {
            schema: toJsonSchema(t.inputSchema),
          },
        },
      };
    }

    paths[pathKey][method] = operation;
  }

  const spec = {
    openapi: "3.1.0",
    info: {
      title: "RSM Solution Nexus MCP REST API",
      version: "2.0.0",
      description: "REST mirrors of all MCP tools. Same auth (Entra Bearer token), same tile-gating, same rate-limits. Enable via ENABLE_OPENAPI_SPEC=true.",
    },
    servers: [{ url: "/", description: "Current host" }],
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      },
    },
    paths,
  };

  const specJson = JSON.stringify(spec, null, 2);

  return `// app/api/public/v1/openapi.json/route.ts
// Auto-generated by scripts/mcp/generate-docs.ts — do NOT edit by hand.
// Re-run: npm run mcp:generate-docs
import { NextResponse } from "next/server";
export const runtime = "nodejs";

export async function GET() {
  if (process.env.ENABLE_OPENAPI_SPEC !== "true") {
    return NextResponse.json({ error: "OpenAPI spec not enabled" }, { status: 404 });
  }
  return NextResponse.json(OPENAPI_SPEC);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const OPENAPI_SPEC: any = ${specJson};
`;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function main() {
  // Consumer Skill
  const skillDir = path.join(ROOT, ".claude", "skills", "mcp-nexus");
  fs.mkdirSync(skillDir, { recursive: true });
  fs.writeFileSync(path.join(skillDir, "SKILL.md"), renderConsumerSkill(), "utf8");

  // Human reference
  const docsDir = path.join(ROOT, "docs");
  fs.mkdirSync(docsDir, { recursive: true });
  fs.writeFileSync(path.join(docsDir, "mcp-tools.md"), renderHumanRef(), "utf8");

  // OpenAPI route (env-gated at runtime by ENABLE_OPENAPI_SPEC=true)
  const openapiDir = path.join(ROOT, "app", "api", "public", "v1", "openapi.json");
  fs.mkdirSync(openapiDir, { recursive: true });
  fs.writeFileSync(path.join(openapiDir, "route.ts"), renderOpenApiRouteTs(), "utf8");

  console.log(`[mcp:generate-docs] Generated ${TOOLS.length} tools.`);
  console.log(`  -> .claude/skills/mcp-nexus/SKILL.md`);
  console.log(`  -> docs/mcp-tools.md`);
  console.log(`  -> app/api/public/v1/openapi.json/route.ts`);

  // Warn about any tools missing from TOOL_REST_MAP
  const missing = TOOLS.filter(t => !TOOL_REST_MAP[t.name]);
  if (missing.length > 0) {
    console.warn(`\n[mcp:generate-docs] WARNING: ${missing.length} tools have no REST mapping in TOOL_REST_MAP:`);
    for (const t of missing) console.warn(`  - ${t.name}`);
    console.warn("  Add entries to TOOL_REST_MAP in scripts/mcp/generate-docs.ts\n");
  }
}

main();
