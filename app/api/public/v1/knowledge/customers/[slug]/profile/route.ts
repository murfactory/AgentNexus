import { NextRequest } from "next/server";
import { handleRestCall } from "../../../_lib/handler-wrapper";
import { getProfileHandler } from "@/shared/lib/mcp/handlers/get-profile";
export const runtime = "nodejs";
export async function GET(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  return handleRestCall(req, async (mcpCtx) => getProfileHandler(mcpCtx, { slug }));
}
