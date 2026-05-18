// shared/lib/mcp/handlers/workspace/create-note.ts
//
// Handler for the workspace_create_note MCP tool.
//
// DB schema (WorkspaceNotes):
//   id INT IDENTITY PK, user_id NVARCHAR(255), title NVARCHAR(500),
//   content NVARCHAR(MAX), visibility NVARCHAR(20) DEFAULT 'personal',
//   created_at DATETIME2, updated_at DATETIME2
//
// Uses withRlsContext so the RLS BLOCK PREDICATE allows the INSERT
// (SESSION_CONTEXT('user_email') must match user_id on the same connection).

import sql from "mssql";
import { withRlsContext } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

interface CreateNoteInput {
  title: string;
  content: string;
  visibility: "personal" | "shared";
}

interface InsertedRow {
  id: number;
}

export async function createNote(input: CreateNoteInput, ctx: McpContext) {
  return withRlsContext(ctx.userEmail, async (req) => {
    const result = await req()
      .input("user_id", sql.NVarChar, ctx.userEmail)
      .input("title", sql.NVarChar, input.title)
      .input("content", sql.NVarChar, input.content)
      .input("visibility", sql.NVarChar, input.visibility)
      .query<InsertedRow>(`
        INSERT INTO dbo.WorkspaceNotes
          (user_id, title, content, visibility)
        OUTPUT INSERTED.id
        VALUES (@user_id, @title, @content, @visibility)
      `);

    const id = result.recordset[0].id;
    return { id, status: "created" };
  });
}
