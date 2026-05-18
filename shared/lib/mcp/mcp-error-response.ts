// shared/lib/mcp/mcp-error-response.ts
//
// Formalises the bracket-code-prefix convention used throughout the MCP route.
// All tool-call error responses must be built with mcpError() so the format
// stays consistent (isError=true + "[code] message" text content).

// MCP SDK v1.29's CallToolRequestSchema callback signature accepts a union that
// includes both a task-bearing ServerResult variant and a content-only one.
// Returning a narrow tuple type confuses TS's union narrowing, so we widen to
// Array<...> + index signature to satisfy structural compatibility.
export interface McpErrorResponse {
  isError: true;
  content: Array<{ type: "text"; text: string }>;
  [key: string]: unknown;
}

export function mcpError(code: string, message: string): McpErrorResponse {
  return {
    isError: true,
    content: [{ type: "text", text: `[${code}] ${message}` }],
  };
}
