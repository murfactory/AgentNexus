// app/api/mcp/messages/route.ts
//
// Legacy-SSE compatibility shim: forwards client POST messages to the
// session's transport.
//
// The 2025-03-26 Streamable HTTP spec (which we actually implement in
// `app/api/mcp/route.ts`) multiplexes GET/POST/DELETE on a single URL and
// uses the `mcp-session-id` *header* (not a query-string) to identify the
// session. Any modern MCP client should talk directly to `/api/mcp`.
//
// The older SSE transport (pre-2025-03-26) instead advertised a separate
// `endpoint` URL in the initial SSE frame and clients POSTed their JSON-RPC
// messages there, passing the session via `?sessionId=...`. To keep the
// two-endpoint layout the plan asked for (and to remain tolerant of clients
// that follow that older pattern), this route looks up the transport by
// sessionId from the in-memory session store and forwards the request to
// its `handleRequest()`.
//
// Auth: the corresponding session was already authenticated when it was
// created at `/api/mcp`, and the sessionId acts as a per-session capability
// (cryptographically random UUID). We still re-validate that the session
// exists before forwarding.
import { NextRequest } from "next/server";
import { sseSessions } from "@/shared/lib/mcp/sse-sessions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest): Promise<Response> {
  const url = new URL(req.url);
  const sessionId = url.searchParams.get("sessionId");

  if (!sessionId) {
    return new Response(
      JSON.stringify({ error: "Missing sessionId query parameter" }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );
  }

  const transport = sseSessions.get(sessionId);
  if (!transport) {
    return new Response(
      JSON.stringify({ error: "Unknown or expired session" }),
      { status: 404, headers: { "Content-Type": "application/json" } },
    );
  }

  // The Web Standard transport's handleRequest expects `mcp-session-id` to be
  // a request header (that is how the Streamable HTTP spec routes messages).
  // Legacy clients put the sessionId in the query string, so we rebuild the
  // request with the header set to the resolved sessionId.
  const forwarded = new Request(req.url, {
    method: req.method,
    headers: (() => {
      const h = new Headers(req.headers);
      h.set("mcp-session-id", sessionId);
      return h;
    })(),
    body: req.body,
    // Pass through streaming bodies untouched.
    // @ts-expect-error — `duplex` is required by the Node/undici Request
    // implementation when `body` is a stream; standard Request typings do not
    // yet include it.
    duplex: "half",
  });

  return transport.handleRequest(forwarded);
}
