// shared/lib/mcp/handlers/diagram-generator/list-recent.ts
//
// Handler for diagram_generator_list_recent.
//
// Returns the caller's most recent Diagram sessions (own sessions only,
// ordered by updated_at DESC). Public/shared sessions are excluded because
// they belong to other users.
//
// No RLS on DiagramSessions — access scoped by user_id via
// listSessionsForUser's WHERE clause (user_id = @userId comes first in the
// ORDER BY expression so own sessions always appear before shared ones).
// We then filter the returned list to owner-only rows for the MCP surface.

import { z } from "zod";
import { listSessionsForUser } from "@/shared/lib/db/diagram-generator-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

const InputSchema = z.object({
  limit: z.number().int().min(1).max(50).default(10),
});

export async function listRecent(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);

  // listSessionsForUser already scopes to the user's own + shared sessions.
  // We fetch a generous buffer (input.limit * 3, capped at 200) and then
  // slice to the caller's own sessions only — keeps the MCP result tight.
  const all = await listSessionsForUser(ctx.userId, Math.min(input.limit * 3, 200));

  const own = all.filter((s) => s.user_id === ctx.userId).slice(0, input.limit);

  return {
    count: own.length,
    sessions: own.map((s) => ({
      sessionId: s.id,
      title: s.title,
      diagramType: s.diagram_type,
      model: s.model,
      isPublic: s.is_public,
      folderId: s.folder_id,
      currentCode: s.current_code,
      createdAt: s.created_at,
      updatedAt: s.updated_at,
    })),
  };
}
