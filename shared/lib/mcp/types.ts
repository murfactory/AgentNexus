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
}
