// app/api/mcp/route.ts
//
// MCP Streamable HTTP transport endpoint (spec 2025-03-26).
//
// IMPLEMENTATION NOTES:
// The plan (Task 15 Step 2) called for `SSEServerTransport` with a separate
// GET-handshake / POST-messages split. `SSEServerTransport` in SDK 1.29 is
// (a) marked @deprecated and (b) requires Node.js `http.ServerResponse`
// objects which Next.js App Router route handlers do NOT expose — route
// handlers operate on Web Standard Request/Response. The plan's own "Note"
// explicitly authorises falling back to the newer transport when this is a
// blocker.
//
// We use `WebStandardStreamableHTTPServerTransport`, which is designed for
// exactly this case (Next.js, Cloudflare Workers, Deno, Bun) and accepts a
// standard `Request` and returns a standard `Response`. It handles GET
// (server-to-client SSE stream), POST (JSON-RPC messages) and DELETE
// (session termination) on the same URL, as required by the 2025-03-26
// Streamable HTTP spec.
//
// Auth is wired up-front identically to the plan's intent:
//   GET/DELETE: auth required, no per-call rate-limit (those are long-lived
//     SSE streams / cleanup).
//   POST: auth required, and `CallToolRequestSchema` handler delegates all
//     gates to dispatchTool: opt-in → tile gate → rate-limit → validate → handler.
import { NextRequest } from "next/server";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { ListToolsRequestSchema, CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { authenticateAndBuildContext, AuthError, type McpContext } from "@/shared/lib/mcp/auth/context";
import { TOOLS_JSON_SCHEMAS } from "@/shared/lib/mcp/tools";
import { sseSessions } from "@/shared/lib/mcp/sse-sessions";
import { dispatchTool } from "@/shared/lib/mcp/dispatch";
import { mcpError } from "@/shared/lib/mcp/mcp-error-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authErrorResponse(e: unknown): Response {
  const status = e instanceof AuthError ? e.status : 500;
  const message = e instanceof Error ? e.message : String(e);
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Creates a fresh MCP `Server` bound to the per-request auth `ctx`.
 *
 * The server exposes two request handlers:
 *   - `tools/list` -> TOOLS (from @/shared/lib/mcp/tools), with inputSchemas
 *     converted to JSON-schema via z.toJSONSchema for MCP wire compatibility.
 *   - `tools/call` -> dispatchTool(name, args, ctx) which runs the full
 *     middleware pipeline: opt-in → tile gate → rate-limit → validate → handler.
 */
function buildMcpServer(ctx: McpContext): Server {
  const server = new Server(
    { name: "rsm-knowledge", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOLS_JSON_SCHEMAS,
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    const dispatch = await dispatchTool(name, args ?? {}, ctx);
    if (dispatch.isError) {
      return mcpError(dispatch.errorCode, dispatch.errorMessage);
    }
    // Array<...> (not tuple) keeps TS's discriminated-union narrowing happy.
    const content: Array<{ type: "text"; text: string }> = [
      { type: "text", text: JSON.stringify(dispatch.result, null, 2) },
    ];
    return { content };
  });

  return server;
}

/**
 * Resolves the transport for a request. If `mcp-session-id` header is present
 * and matches a stored session, we reuse that transport. Otherwise we create a
 * new stateful transport, connect a new Server, and store it for subsequent
 * requests in the same session.
 */
async function resolveTransport(
  req: NextRequest,
  ctx: McpContext,
): Promise<WebStandardStreamableHTTPServerTransport> {
  const sessionId = req.headers.get("mcp-session-id");
  if (sessionId) {
    const existing = sseSessions.get(sessionId);
    if (existing) return existing;
  }

  // New session: stateful mode with crypto UUID session IDs.
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: () => crypto.randomUUID(),
    onsessioninitialized: (sid) => {
      sseSessions.set(sid, transport);
    },
    onsessionclosed: (sid) => {
      sseSessions.delete(sid);
    },
  });

  transport.onclose = () => {
    if (transport.sessionId) sseSessions.delete(transport.sessionId);
  };

  const server = buildMcpServer(ctx);
  await server.connect(transport);

  return transport;
}

async function handle(req: NextRequest): Promise<Response> {
  let ctx: McpContext;
  try {
    ctx = await authenticateAndBuildContext(req.headers.get("authorization"), "mcp");
  } catch (e) {
    return authErrorResponse(e);
  }

  const transport = await resolveTransport(req, ctx);
  return transport.handleRequest(req);
}

// All three methods go through the same transport — the Streamable HTTP spec
// multiplexes them on one URL.
export async function GET(req: NextRequest): Promise<Response> {
  return handle(req);
}

export async function POST(req: NextRequest): Promise<Response> {
  return handle(req);
}

export async function DELETE(req: NextRequest): Promise<Response> {
  return handle(req);
}
