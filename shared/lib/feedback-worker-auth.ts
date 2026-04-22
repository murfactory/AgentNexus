// shared/lib/feedback-worker-auth.ts
import { NextRequest } from "next/server";

/**
 * Bearer-Auth für Worker-facing Endpoints. Secret wird auf der App Service Env-Var
 * FEEDBACK_WORKER_API_KEY gesetzt und auf der VM im /etc/feedback-worker.env gespiegelt.
 */
export function isAuthorizedWorker(req: NextRequest): boolean {
  const expected = process.env.FEEDBACK_WORKER_API_KEY;
  if (!expected) return false;
  const header = req.headers.get("authorization") || "";
  const m = header.match(/^Bearer\s+(.+)$/i);
  if (!m) return false;
  return m[1] === expected;
}
