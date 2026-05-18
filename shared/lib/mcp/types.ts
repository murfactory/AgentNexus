// shared/lib/mcp/types.ts
//
// Central type definitions for the MCP tool registry.
// All per-feature tool definition files (tools/<feature>.ts) must use McpToolDef.
//
// inputSchema is now a Zod schema so handlers get validated input at the
// dispatch layer. The route calls zodToJsonSchema(tool.inputSchema) when
// building the tools/list response so MCP clients still receive plain JSON-schema.

import type { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

export type MutationClass = "read" | "write";
export type TileKey = string;

export interface McpToolDef<TInput = unknown, TOutput = unknown> {
  name: string;
  description: string;
  /** Zod schema for the tool input. Used for validation in dispatchTool. */
  inputSchema: z.ZodSchema<TInput>;
  // method-shorthand for bivariant parameter typing — allows handler implementations
  // to declare narrower typed inputs (e.g. ListMyWorkItemsInput) while the registry
  // array is typed as McpToolDef<unknown, unknown>[].
  handler(input: TInput, ctx: McpContext): Promise<TOutput>;
  mutationClass: MutationClass;
  tile: TileKey;
  destructive?: boolean;
  /**
   * Optional: map raw input to audit-friendly { slug, query } pair.
   * Used by dispatchTool when calling withAudit so tools whose query lives
   * in a non-`query` field (e.g. `name`, or nested in `messages`) still
   * produce a populated queryHash in the audit log.
   * When absent, the full parsed input is forwarded as-is (works for any
   * tool that already has a top-level `query` or `slug` field).
   */
  auditArgs?(input: TInput): { slug?: string; query?: string };
  /**
   * Optional: extract a result-count for the audit log.
   * Provide for any tool that returns an array or a wrapper object with a
   * `results`/`hits`/`files` array so the result_count column is populated.
   * When absent, result_count is recorded as null.
   */
  extractResultCount?(result: TOutput): number | null;
}
