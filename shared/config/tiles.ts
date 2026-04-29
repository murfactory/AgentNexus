/**
 * Known Dashboard Tiles
 *
 * Single source of truth for the set of tiles the app exposes. Used by the
 * Admin Tile-AI-Settings UI (Phase B) to enumerate cards, and by the resolver
 * (`shared/lib/ai/tile-ai-config.ts`) to keep tile-key validation centralised.
 *
 * Keys mirror the strings passed to `requireTileAccess(tileKey)` so that the
 * Admin UI can never offer a tile the access layer doesn't know about.
 */

export interface TileMeta {
    /** Tile key as used by `requireTileAccess()`. */
    key: string;
    /** UI label (DE, user-facing). */
    label: string;
    /** Whether the tile currently issues LLM calls. Tiles with `false` still
     *  appear in the Admin UI so an admin can pre-configure them before a
     *  future release wires them up. */
    hasLlm: boolean;
}

export const KNOWN_TILES: TileMeta[] = [
    { key: 'doc-generator',     label: 'Doc Generator',     hasLlm: true  },
    { key: 'swarm',             label: 'Swarm',             hasLlm: true  },
    { key: 'projektplaner',     label: 'Projektplaner',     hasLlm: false },
    { key: 'resource-planner',  label: 'Resource Planner',  hasLlm: false },
    { key: 'leads',             label: 'Leads',             hasLlm: true  },
    { key: 'knowledge',         label: 'Knowledge Base',    hasLlm: true  },
    { key: 'kunden-hub',        label: 'Kunden-Hub',        hasLlm: false },
    { key: 'diagram-generator', label: 'Diagram Generator', hasLlm: true  },
    { key: 'al-app-factory',    label: 'AL App Factory',    hasLlm: true  },
    { key: 'agents',            label: 'Agents',            hasLlm: true  },
    { key: 'dev-board',         label: 'Dev Board',         hasLlm: true  },
    { key: 'workspace',         label: 'Workspace',         hasLlm: false },
    { key: 'azure-costs',       label: 'Azure Kosten',      hasLlm: false },
];

export const KNOWN_TILE_KEYS: ReadonlySet<string> = new Set(KNOWN_TILES.map((t) => t.key));

export function isKnownTileKey(key: string): boolean {
    return KNOWN_TILE_KEYS.has(key);
}
