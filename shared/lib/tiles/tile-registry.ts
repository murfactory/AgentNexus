/**
 * Central registry of all dashboard tiles.
 * Single source of truth for tile keys, labels, and descriptions used by:
 * - Admin panel (rendering per-user permission toggles)
 * - Backend access checks (`requireTileAccess`)
 * - Future features that need to enumerate tiles
 */

export interface TileDefinition {
    key: string;
    label: string;
    description: string;
}

export const TILES: readonly TileDefinition[] = [
    { key: "workspace", label: "Workspace", description: "Aufgaben, Notizen, Zeiterfassung, Projekte, Dashboard, Team & Kapazität" },
    { key: "al-app-factory", label: "AL-App Factory", description: "BC AL-App Generator" },
    { key: "devops", label: "DevOps", description: "Azure DevOps Integration" },
    { key: "factory", label: "Swarm Command Center", description: "Multi-Agent Orchestrierung" },
    { key: "knowledge", label: "Knowledge Base", description: "RAG-basierte Wissensdatenbank" },
    { key: "kunden-hub", label: "Kunden-Hub", description: "Kundenprofile mit Prozess-Diagramm und Chat" },
    { key: "agents", label: "Agent Squad", description: "LangGraph Agent Sessions" },
    { key: "dev-board", label: "Dev Board", description: "Kanban Board mit DevOps-Sync" },
    { key: "doc-generator", label: "Doc Generator", description: "BRD/SVD aus DevOps Work Items" },
    { key: "diagram-generator", label: "Diagram Generator", description: "AI-Chat zu Mermaid-Diagrammen" },
    { key: "mcp-server", label: "MCP Server", description: "Knowledge-Base via MCP + REST für Claude Desktop/Code" },
    { key: "resource-planner", label: "Resource Planner", description: "Wöchentliche Ressourcen-Allokation für Manager und PMs" },
    { key: "leads", label: "Leads", description: "Vertriebs-CRM für neue Projekt-Leads mit KI-Research" },
    { key: "projektplaner", label: "Projektplaner", description: "ERP-Projektplan mit 5 Phasen, Status-Erfassung und PPT-Weekly-Report" },
] as const;

export type TileKey = typeof TILES[number]["key"];

export const TILE_KEYS: TileKey[] = TILES.map(t => t.key as TileKey);

export function isKnownTileKey(key: string): key is TileKey {
    return (TILE_KEYS as string[]).includes(key);
}

export function getTileLabel(key: string): string {
    return TILES.find(t => t.key === key)?.label ?? key;
}
