// shared/lib/mcp/tool-tile-map.ts
//
// Maps each registered MCP tool name to the tile key it requires.
// Built from the canonical TOOLS registry so it stays in sync automatically.

import { TOOLS } from "./tools";
import type { TileKey } from "./types";

export const TOOL_TILE_MAP: Record<string, TileKey> =
  Object.fromEntries(TOOLS.map(t => [t.name, t.tile]));

export function getTileForTool(toolName: string): TileKey | undefined {
  return TOOL_TILE_MAP[toolName];
}
