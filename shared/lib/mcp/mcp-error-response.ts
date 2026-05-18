// shared/lib/mcp/mcp-error-response.ts
//
// Formalises the bracket-code-prefix convention used throughout the MCP route.
// All tool-call error responses must be built with mcpError() so the format
// stays consistent (isError=true + "[code] message" text content).

export interface McpErrorResponse {
  isError: true;
  content: [{ type: "text"; text: string }];
}

export function mcpError(code: string, message: string): McpErrorResponse {
  return {
    isError: true,
    content: [{ type: "text", text: `[${code}] ${message}` }],
  };
}
