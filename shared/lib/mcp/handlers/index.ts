// shared/lib/mcp/handlers/index.ts
import { listCustomersHandler } from "./list-customers";
import { getProfileHandler } from "./get-profile";
import { searchHandler } from "./search";
import { getSourceHandler } from "./get-source";
import { askHandler } from "./ask";
import { findSymbolHandler } from "./find-symbol";
import { listFilesHandler } from "./list-files";
import { readFileHandler } from "./read-file";
import { searchCodeHandler } from "./search-code";
import { findReferencesHandler } from "./find-references";
import type { McpContext } from "../auth/context";

export {
  listCustomersHandler,
  getProfileHandler,
  searchHandler,
  getSourceHandler,
  askHandler,
  findSymbolHandler,
  listFilesHandler,
  readFileHandler,
  searchCodeHandler,
  findReferencesHandler,
};

export async function dispatchTool(
  name: string, args: any, ctx: McpContext,
): Promise<unknown> {
  switch (name) {
    case "list_customers":        return listCustomersHandler(ctx);
    case "get_customer_profile":  return getProfileHandler(ctx, args);
    case "search":                return searchHandler(ctx, args);
    case "get_source":            return getSourceHandler(ctx, args);
    case "ask":                   return askHandler(ctx, args);
    case "find_symbol":           return findSymbolHandler(ctx, args);
    case "list_files":            return listFilesHandler(ctx, args);
    case "read_file":             return readFileHandler(ctx, args);
    case "search_code":           return searchCodeHandler(ctx, args);
    case "find_references":       return findReferencesHandler(ctx, args);
    default: {
      const err: any = new Error(`Unknown tool: ${name}`);
      err.code = "unknown_tool";
      throw err;
    }
  }
}
