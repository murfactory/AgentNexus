// shared/lib/mcp/tools/diagram-generator.ts
//
// Diagram Generator MCP tool definitions (M5).
//
// Schema notes (verified from features/diagram-generator/lib/types.ts +
//               shared/lib/db/diagram-generator-client.ts):
//   DiagramSessions: id UNIQUEIDENTIFIER PK, user_id INT FK → WorkspaceUsers(id)
//                    title NVARCHAR, diagram_type NVARCHAR(32), current_code NVARCHAR(MAX)
//                    model NVARCHAR, is_public BIT, folder_id UNIQUEIDENTIFIER NULL
//                    created_at DATETIME, updated_at DATETIME
//   DiagramMessages: id UNIQUEIDENTIFIER PK, session_id UNIQUEIDENTIFIER FK
//                    role NVARCHAR, content NVARCHAR(MAX), mermaid_code NVARCHAR(MAX) NULL
//                    created_at DATETIME
//
// sessionId (generationId in the original plan) is a UNIQUEIDENTIFIER (UUID string).
// Full diagram type enum: flowchart | sequence | class | state | er | gantt |
//                         pie | journey | mindmap | other
// The 'other' value is auto-assigned on DB insert; MCP input accepts the 9
// explicit types — 'other' is reserved for legacy/fallback rows.

import { z } from "zod";
import type { McpToolDef } from "../types";
import { createDiagram } from "../handlers/diagram-generator/create";
import { listRecent } from "../handlers/diagram-generator/list-recent";
import { exportPng } from "../handlers/diagram-generator/export-png";

export const DIAGRAM_GENERATOR_TOOLS: McpToolDef[] = [
  {
    name: "diagram_generator_create",
    description:
      "Generate a Mermaid diagram from a natural-language description. Creates a new diagram session, sends the description to the AI, and returns the generated Mermaid code synchronously (<10 s). Supported types: flowchart, sequence, class, state, er, gantt, pie, journey, mindmap.",
    inputSchema: z
      .object({
        description: z.string().min(1).max(2000).describe(
          "Natural-language description of the diagram to generate.",
        ),
        type: z
          .enum([
            "flowchart",
            "sequence",
            "class",
            "state",
            "er",
            "gantt",
            "pie",
            "journey",
            "mindmap",
          ])
          .default("flowchart")
          .describe("Preferred Mermaid diagram type. Defaults to 'flowchart'."),
      })
      .strict(),
    handler: createDiagram,
    mutationClass: "write",
    tile: "diagram-generator",
  },
  {
    name: "diagram_generator_list_recent",
    description:
      "List the caller's most recent diagram sessions (own sessions only, sorted by last-updated). Each entry includes the session ID, title, diagram type, and current Mermaid code.",
    inputSchema: z
      .object({
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .default(10)
          .describe("Maximum number of sessions to return. Default: 10, max: 50."),
      })
      .strict(),
    handler: listRecent,
    mutationClass: "read",
    tile: "diagram-generator",
  },
  {
    name: "diagram_generator_export_png",
    description:
      "Render a Mermaid diagram to PNG using RSM Ebner Stolz corporate styling (Kroki renderer). Provide either a raw 'mermaid' string or a 'sessionId' (UUID) to look up the code from an existing session. Returns a base64 data-URI (data:image/png;base64,...).",
    inputSchema: z.union([
      z.object({ mermaid: z.string().min(1).describe("Raw Mermaid diagram code to render.") }),
      z
        .object({
          sessionId: z
            .string()
            .uuid()
            .describe("UUID of an existing diagram session whose current code will be rendered."),
        }),
    ]),
    handler: exportPng,
    mutationClass: "write",
    tile: "diagram-generator",
  },
];
