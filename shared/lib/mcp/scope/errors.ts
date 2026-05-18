// shared/lib/mcp/scope/errors.ts
//
// Canonical location for MCP-specific error types.

export class McpError extends Error {
  public code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "McpError";
    this.code = code;
  }
}
