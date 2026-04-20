import { NextRequest } from "next/server";
import { handleRestCall } from "../../../../_lib/handler-wrapper";
import { getSourceHandler } from "@/shared/lib/mcp/handlers/get-source";
export const runtime = "nodejs";
export async function GET(req: NextRequest, ctx: { params: Promise<{ slug: string; sourcePath: string[] }> }) {
  const p = await ctx.params;
  const source = p.sourcePath.join("/");
  return handleRestCall(req, async (mcpCtx) => getSourceHandler(mcpCtx, { slug: p.slug, source }));
}
