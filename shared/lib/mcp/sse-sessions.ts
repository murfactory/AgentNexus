// shared/lib/mcp/sse-sessions.ts
//
// Module-level session store for MCP HTTP/SSE transports.
//
// We use `WebStandardStreamableHTTPServerTransport` (MCP spec 2025-03-26) rather
// than the legacy `SSEServerTransport` because the legacy transport requires
// Node.js `http.ServerResponse` objects, which are not available in Next.js
// App Router route handlers (Web Standards Request/Response only). The Web
// Standard transport is the modern successor and is designed exactly for
// runtimes like Next.js / Cloudflare Workers / Deno / Bun.
//
// Sessions are keyed by the transport-generated sessionId and are cleaned up
// automatically via the transport's `onclose` hook.
import type { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";

export const sseSessions = new Map<string, WebStandardStreamableHTTPServerTransport>();
