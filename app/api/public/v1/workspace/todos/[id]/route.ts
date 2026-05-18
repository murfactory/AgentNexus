// app/api/public/v1/workspace/todos/[id]/route.ts
//
// REST mirror for workspace_update_todo.
// PATCH /api/public/v1/workspace/todos/:id

export const runtime = "nodejs";

import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await req.json();
  // Merge the path param id (as number) into the body so dispatchTool gets
  // todoId in the same object that its Zod schema expects.
  return restToolCall(req, "workspace_update_todo", { ...body, todoId: Number(id) });
}
