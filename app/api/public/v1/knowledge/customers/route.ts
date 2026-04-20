import { NextRequest } from "next/server";
import { handleRestCall } from "../_lib/handler-wrapper";
import { listCustomersHandler } from "@/shared/lib/mcp/handlers/list-customers";
export const runtime = "nodejs";
export async function GET(req: NextRequest) {
  return handleRestCall(req, async (ctx) => ({ customers: await listCustomersHandler(ctx) }));
}
