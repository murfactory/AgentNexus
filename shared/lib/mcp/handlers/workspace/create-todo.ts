// shared/lib/mcp/handlers/workspace/create-todo.ts
//
// Handler for the workspace_create_todo MCP tool.
//
// DB schema (WorkspaceTodos):
//   id INT IDENTITY PK, user_id NVARCHAR(255), title NVARCHAR(500),
//   completed BIT DEFAULT 0, due_date DATE, visibility NVARCHAR(20),
//   project_id UNIQUEIDENTIFIER NULL, created_at DATETIME2
//
// Uses withRlsContext so the RLS BLOCK PREDICATE allows the INSERT
// (SESSION_CONTEXT('user_email') must match user_id on the same connection).

import sql from "mssql";
import { withRlsContext } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

interface CreateTodoInput {
  title: string;
  dueDate?: string;
  visibility: "personal" | "shared";
  projectId?: string;
}

interface InsertedRow {
  id: number;
}

export async function createTodo(input: CreateTodoInput, ctx: McpContext) {
  return withRlsContext(ctx.userEmail, async (req) => {
    const result = await req()
      .input("user_id", sql.NVarChar, ctx.userEmail)
      .input("title", sql.NVarChar, input.title)
      .input("due_date", sql.Date, input.dueDate ?? null)
      .input("visibility", sql.NVarChar, input.visibility)
      .input("project_id", sql.UniqueIdentifier, input.projectId ?? null)
      .query<InsertedRow>(`
        INSERT INTO dbo.WorkspaceTodos
          (user_id, title, due_date, visibility, project_id)
        OUTPUT INSERTED.id
        VALUES (@user_id, @title, @due_date, @visibility, @project_id)
      `);

    const id = result.recordset[0].id;
    return { id, status: "created" };
  });
}
