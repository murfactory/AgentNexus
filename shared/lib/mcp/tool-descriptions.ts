// shared/lib/mcp/tool-descriptions.ts
//
// Backward-compat shim. New code should import from "@/shared/lib/mcp/tools".
// This file is kept so existing importers (e.g. app/api/mcp/route.ts) continue
// to compile without changes during the transition period.
export { TOOLS as TOOL_DESCRIPTIONS } from "./tools";
