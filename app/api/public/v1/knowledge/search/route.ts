import { NextRequest } from "next/server";
import { handleRestCall } from "../_lib/handler-wrapper";
import { searchHandler } from "@/shared/lib/mcp/handlers/search";
export const runtime = "nodejs";
export async function POST(req: NextRequest) {
  const body = await req.json();
  return handleRestCall(req, async (ctx) => ({
    hits: await searchHandler(ctx, { slug: body.slug, query: body.query, topK: body.topK }),
  }));
}
