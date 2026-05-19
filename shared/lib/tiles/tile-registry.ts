/**
 * Central registry of all dashboard tiles.
 *
 * Single source of truth used by:
 * - /admin/users — per-user permission matrix
 * - requireTileAccess() — backend access checks
 * - /admin/tile-ai-settings — per-tile model/prompt/temperature
 * - resolveTileAiConfig() — runtime resolver
 *
 * `hasLlm` marks tiles that currently issue LLM calls. Tiles with `false` still
 * appear in the Tile-AI Admin UI so an admin can pre-configure them before a
 * future release wires them up.
 */

export interface TileDefinition {
    key: string;
    label: string;
    description: string;
    hasLlm: boolean;
}

export const TILES: readonly TileDefinition[] = [
    { key: "workspace",         label: "Workspace",                description: "Aufgaben, Notizen, Zeiterfassung, Projekte, Dashboard, Team & Kapazität", hasLlm: false },
    { key: "al-app-factory",    label: "AL-App Factory",           description: "BC AL-App Generator", hasLlm: true },
    { key: "devops",            label: "DevOps",                   description: "Azure DevOps Integration", hasLlm: false },
    { key: "swarm",             label: "Swarm Command Center",     description: "Multi-Agent Orchestrierung", hasLlm: true },
    { key: "knowledge",         label: "Knowledge Base",           description: "RAG-basierte Wissensdatenbank", hasLlm: true },
    { key: "kunden-hub",        label: "Kunden-Hub",               description: "Kundenprofile mit Prozess-Diagramm und Chat", hasLlm: false },
    { key: "agents",            label: "Agent Squad",              description: "LangGraph Agent Sessions", hasLlm: true },
    { key: "dev-board",         label: "Dev Board",                description: "Kanban Board mit DevOps-Sync", hasLlm: true },
    { key: "doc-generator",     label: "Doc Generator",            description: "BRD/SVD aus DevOps Work Items", hasLlm: true },
    { key: "diagram-generator", label: "Diagram Generator",        description: "AI-Chat zu Mermaid-Diagrammen", hasLlm: true },
    { key: "mcp-server",        label: "MCP Server",               description: "Knowledge-Base via MCP + REST für Claude Desktop/Code", hasLlm: false },
    { key: "resource-planner",  label: "Resource Planner",         description: "Wöchentliche Ressourcen-Allokation für Manager und PMs", hasLlm: false },
    { key: "leads",             label: "Leads",                    description: "Vertriebs-CRM für neue Projekt-Leads mit KI-Research", hasLlm: true },
    { key: "projektplaner",     label: "Projektplaner",            description: "ERP-Projektplan mit 5 Phasen, Status-Erfassung und PPT-Weekly-Report", hasLlm: false },
    { key: "projektscoping",    label: "Neues Projekt",            description: "Pre-Sale-Scoping eines BC/D365-Kundenprojekts (Excel-Ersatz)", hasLlm: false },
    { key: "azure-costs",       label: "Azure Kosten",             description: "Übersicht der Azure-Cloud-Kosten (Services, Resource Groups, 12-Monats-Verlauf)", hasLlm: false },
    { key: "chat",              label: "Chat",                     description: "Allzweck-Chat mit Quellen-Anhang (Kunde, Repo, Datei) und MCP-Tools", hasLlm: true },
] as const;

export type TileKey = typeof TILES[number]["key"];

export const TILE_KEYS: TileKey[] = TILES.map(t => t.key as TileKey);

export function isKnownTileKey(key: string): key is TileKey {
    return (TILE_KEYS as string[]).includes(key);
}

export function getTileLabel(key: string): string {
    return TILES.find(t => t.key === key)?.label ?? key;
}
