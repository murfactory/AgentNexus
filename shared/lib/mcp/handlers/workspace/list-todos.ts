// shared/lib/mcp/handlers/workspace/list-todos.ts
//
// Handler for the workspace_list_todos MCP tool.
//
// DB schema (WorkspaceTodos):
//   id INT IDENTITY PK, user_id NVARCHAR(255), title NVARCHAR(500),
//   completed BIT, due_date DATE, visibility NVARCHAR(20),
//   project_id UNIQUEIDENTIFIER NULL, created_at DATETIME2
//
// The tool exposes status as "open"|"done"|"all" which maps to completed=0|1.
// All queries run inside withRlsContext so the RLS FILTER PREDICATE fires
// correctly — without it the session context is NULL and every row is hidden.

import sql from "mssql";
import { withRlsContext } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

interface ListTodosInput {
  status: "open" | "done" | "all";
  projectId?: string;
  range?: {
    from?: string;
    to?: string;
  };
}

interface TodoRow {
  id: number;
  user_id: string;
  title: string;
  completed: number | boolean;
  due_date: Date | null;
  visibility: string;
  project_id: string | null;
  created_at: Date;
}

export async function listTodos(input: ListTodosInput, ctx: McpContext) {
  return withRlsContext(ctx.userEmail, async (req) => {
    const clauses: string[] = [
      "(user_id = @user_id OR visibility = 'shared')",
    ];

    // status → completed BIT mapping
    if (input.status === "open") {
      clauses.push("completed = 0");
    } else if (input.status === "done") {
      clauses.push("completed = 1");
    }
    // "all" → no filter

    if (input.projectId) {
      clauses.push("project_id = @project_id");
    }
    if (input.range?.from) {
      clauses.push("due_date >= @from");
    }
    if (input.range?.to) {
      clauses.push("due_date <= @to");
    }

    const request = req()
      .input("user_id", sql.NVarChar, ctx.userEmail);

    if (input.projectId) {
      request.input("project_id", sql.UniqueIdentifier, input.projectId);
    }
    if (input.range?.from) {
      request.input("from", sql.Date, input.range.from);
    }
    if (input.range?.to) {
      request.input("to", sql.Date, input.range.to);
    }

    const result = await request.query<TodoRow>(`
      SELECT TOP 200
        id, user_id, title, completed, due_date,
        visibility, project_id, created_at
      FROM dbo.WorkspaceTodos
      WHERE ${clauses.join(" AND ")}
      ORDER BY
        CASE WHEN due_date IS NULL THEN 1 ELSE 0 END,
        due_date,
        created_at DESC
    `);

    const todos = result.recordset.map((r) => ({
      id: r.id,
      title: r.title,
      completed: Boolean(r.completed),
      status: Boolean(r.completed) ? "done" : "open",
      dueDate: r.due_date?.toISOString().slice(0, 10) ?? null,
      visibility: r.visibility,
      projectId: r.project_id ?? null,
      ownedByCaller: r.user_id === ctx.userEmail,
      createdAt: r.created_at.toISOString(),
    }));

    return {
      count: todos.length,
      todos,
    };
  });
}
