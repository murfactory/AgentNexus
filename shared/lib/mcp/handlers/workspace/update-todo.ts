// shared/lib/mcp/handlers/workspace/update-todo.ts
//
// Handler for the workspace_update_todo MCP tool.
//
// DB schema (WorkspaceTodos):
//   id INT IDENTITY PK, user_id NVARCHAR(255), completed BIT, due_date DATE
//
// Ownership check: first selects the row inside withRlsContext (RLS already
// filters to caller's rows + shared rows). If the row exists but user_id ≠
// caller we deny. If it doesn't exist, 404.
//
// Note: assertOwnership() from scope/assert-ownership.ts is NOT used here
// because it calls getPool() directly without setting SESSION_CONTEXT, so the
// RLS FILTER PREDICATE would hide the row and the check would always return
// "not_found" even when the row exists. We inline the check inside
// withRlsContext instead.

import sql from "mssql";
import { withRlsContext } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { McpError } from "@/shared/lib/mcp/scope/errors";

interface UpdateTodoInput {
  todoId: number;
  status?: "open" | "done";
  dueDate?: string | null;
}

interface OwnerRow {
  user_id: string;
}

export async function updateTodo(input: UpdateTodoInput, ctx: McpContext) {
  if (input.status === undefined && input.dueDate === undefined) {
    throw new McpError(
      "validation_failed",
      "At least one of {status, dueDate} must be provided.",
    );
  }

  return withRlsContext(ctx.userEmail, async (req) => {
    // --- Ownership check (inside RLS context so the row is visible) ---
    const ownerResult = await req()
      .input("id", sql.Int, input.todoId)
      .query<OwnerRow>(
        "SELECT TOP 1 user_id FROM dbo.WorkspaceTodos WHERE id = @id",
      );

    const row = ownerResult.recordset[0];
    if (!row) {
      // Row doesn't exist (or was hidden by RLS for a shared row owned by
      // another user — either way the caller can't update it).
      throw new McpError("not_found", "Todo not found.");
    }
    if (row.user_id !== ctx.userEmail) {
      throw new McpError(
        "resource_not_owned",
        "You may only update todos you created.",
      );
    }

    // --- Build the UPDATE ---
    const sets: string[] = [];
    const updateReq = req().input("id", sql.Int, input.todoId);

    if (input.status !== undefined) {
      sets.push("completed = @completed");
      updateReq.input("completed", sql.Bit, input.status === "done" ? 1 : 0);
    }
    if (input.dueDate !== undefined) {
      sets.push("due_date = @due_date");
      // dueDate may be null (caller clears the date)
      updateReq.input("due_date", sql.Date, input.dueDate ?? null);
    }

    await updateReq.query(
      `UPDATE dbo.WorkspaceTodos SET ${sets.join(", ")} WHERE id = @id`,
    );

    return { id: input.todoId, status: "updated" };
  });
}
