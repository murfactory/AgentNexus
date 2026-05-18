// shared/lib/mcp/handlers/workspace/list-notes.ts
//
// Handler for the workspace_list_notes MCP tool.
//
// DB schema (WorkspaceNotes):
//   id INT IDENTITY PK, user_id NVARCHAR(255), title NVARCHAR(500),
//   content NVARCHAR(MAX), visibility NVARCHAR(20) DEFAULT 'personal',
//   created_at DATETIME2, updated_at DATETIME2
//
// RLS policy: fn_user_or_shared_access(user_id, visibility)
//   → own rows + rows with visibility='shared' + admin bypass
// All queries run inside withRlsContext so the FILTER PREDICATE fires
// correctly — without it the session context is NULL and every row is hidden.

import sql from "mssql";
import { withRlsContext } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

interface ListNotesInput {
  visibility: "personal" | "shared" | "all";
}

interface NoteRow {
  id: number;
  user_id: string;
  title: string;
  content: string;
  visibility: string;
  created_at: Date;
  updated_at: Date;
}

export async function listNotes(input: ListNotesInput, ctx: McpContext) {
  return withRlsContext(ctx.userEmail, async (req) => {
    // RLS already filters to rows the caller may see (own + shared + admin).
    // We add an optional client-side visibility constraint on top.
    const clauses: string[] = [];

    if (input.visibility === "personal") {
      clauses.push("user_id = @user_id AND visibility = 'personal'");
    } else if (input.visibility === "shared") {
      clauses.push("visibility = 'shared'");
    }
    // "all" → no extra WHERE clause; RLS handles access control

    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";

    const result = await req()
      .input("user_id", sql.NVarChar, ctx.userEmail)
      .query<NoteRow>(`
        SELECT TOP 200
          id, user_id, title, content, visibility,
          created_at, updated_at
        FROM dbo.WorkspaceNotes
        ${where}
        ORDER BY updated_at DESC
      `);

    const notes = result.recordset.map((r) => ({
      id: r.id,
      title: r.title,
      content: r.content,
      visibility: r.visibility,
      ownedByCaller: r.user_id === ctx.userEmail,
      createdAt: r.created_at.toISOString(),
      updatedAt: r.updated_at.toISOString(),
    }));

    return {
      count: notes.length,
      notes,
    };
  });
}
