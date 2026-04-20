import { NextRequest } from "next/server";
import { handleRestCall } from "../../../_lib/handler-wrapper";
import { askHandler } from "@/shared/lib/mcp/handlers/ask";
export const runtime = "nodejs";
export async function POST(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const body = await req.json();
  return handleRestCall(req, async (mcpCtx) =>
    askHandler(mcpCtx, { slug, messages: body.messages, threadId: body.threadId }),
  );
}
