import type { Node, Edge } from '@xyflow/react';
import type { AgentRole, EffortLevel } from './types-v2';

/**
 * Pre-built flow presets shown in the template picker. Each preset
 * returns a ready-to-run {nodes, edges} structure for the React Flow
 * canvas. Nodes reference system roles by name and are only produced
 * when the required roles exist in the user's role list.
 */

export type FlowPresetId =
    | 'standard'
    | 'full-team'
    | 'research'
    | 'doc-writing'
    | 'code-review';

export interface FlowPresetDefaults {
    name: string;
    effortLevel: EffortLevel;
    maxIterations: number;
}

export interface FlowPreset {
    id: FlowPresetId;
    title: string;
    tagline: string;
    description: string;
    useCase: string;
    icon: string;
    accentHex: string;
    agentEmojis: string[];
    build: (roles: AgentRole[]) => { nodes: Node[]; edges: Edge[] } | null;
    defaults: FlowPresetDefaults;
}

// ---------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------

function findRole(roles: AgentRole[], name: string): AgentRole | undefined {
    return roles.find((r) => r.is_system && r.name === name);
}

function buildNodeData(role: AgentRole, extraConfig: Record<string, unknown> = {}) {
    return {
        label: role.name,
        role_id: role.id,
        role_name: role.name,
        role_color: role.color,
        role_gradient: role.gradient,
        role_icon_emoji: role.icon_emoji,
        role_icon_url: role.icon_url ?? null,
        skill_ids: [] as string[],
        skill_names: [] as string[],
        config: extraConfig,
    };
}

// ---------------------------------------------------------------
// Preset builders
// ---------------------------------------------------------------

/** Scout → Builder → Reviewer (Supervisor) with review loop back to Builder. */
function buildStandard(roles: AgentRole[]): { nodes: Node[]; edges: Edge[] } | null {
    const scout = findRole(roles, 'Scout');
    const builder = findRole(roles, 'Builder');
    const reviewer = findRole(roles, 'Reviewer');
    if (!scout || !builder || !reviewer) return null;

    // Bottom-up: Scout at bottom starts, flows up to Builder, up to Reviewer (Chef at top)
    return {
        nodes: [
            {
                id: 'reviewer-1',
                type: 'supervisor',
                position: { x: 400, y: 60 },
                data: buildNodeData(reviewer, { is_supervisor: true, max_iterations: 3 }),
            },
            { id: 'builder-1', type: 'agent', position: { x: 400, y: 320 }, data: buildNodeData(builder) },
            { id: 'scout-1', type: 'agent', position: { x: 400, y: 580 }, data: buildNodeData(scout) },
        ],
        edges: [
            { id: 'e-s-b', source: 'scout-1', target: 'builder-1', type: 'standard' },
            { id: 'e-b-r', source: 'builder-1', target: 'reviewer-1', type: 'standard' },
            {
                id: 'e-r-b-loop',
                source: 'reviewer-1',
                sourceHandle: 'rejected',
                target: 'builder-1',
                type: 'loop',
                label: 'reject → retry',
                data: { condition: { type: 'equals', field: 'approved', value: false } },
            },
        ],
    };
}

/**
 * Coordinator orchestrates → parallel Scout + Builder → Reviewer (Supervisor).
 * Classic "full dev team" pattern for larger missions.
 */
function buildFullTeam(roles: AgentRole[]): { nodes: Node[]; edges: Edge[] } | null {
    const coordinator = findRole(roles, 'Coordinator');
    const scout = findRole(roles, 'Scout');
    const builder = findRole(roles, 'Builder');
    const reviewer = findRole(roles, 'Reviewer');
    if (!coordinator || !scout || !builder || !reviewer) return null;

    // Bottom-up: Coordinator = Chef (top), directs Scout + Builder in the middle,
    // Reviewer quality-gates from below — feeding back up to Coordinator.
    return {
        nodes: [
            {
                id: 'coord-1',
                type: 'supervisor',
                position: { x: 400, y: 60 },
                data: buildNodeData(coordinator, { can_spawn_agents: true, max_spawn: 4, is_supervisor: true, max_iterations: 3 }),
            },
            { id: 'scout-1', type: 'agent', position: { x: 220, y: 340 }, data: buildNodeData(scout) },
            { id: 'builder-1', type: 'agent', position: { x: 580, y: 340 }, data: buildNodeData(builder) },
            {
                id: 'reviewer-1',
                type: 'supervisor',
                position: { x: 400, y: 620 },
                data: buildNodeData(reviewer, { is_supervisor: true, max_iterations: 3 }),
            },
        ],
        edges: [
            { id: 'e-r-s', source: 'reviewer-1', target: 'scout-1', type: 'standard' },
            { id: 'e-r-b', source: 'reviewer-1', target: 'builder-1', type: 'standard' },
            { id: 'e-s-c', source: 'scout-1', target: 'coord-1', type: 'standard' },
            { id: 'e-b-c', source: 'builder-1', target: 'coord-1', type: 'standard' },
            {
                id: 'e-c-b-loop',
                source: 'coord-1',
                sourceHandle: 'rejected',
                target: 'builder-1',
                type: 'loop',
                label: 'not yet → retry',
                data: { condition: { type: 'equals', field: 'approved', value: false } },
            },
        ],
    };
}

/**
 * Two Scouts in parallel → Coordinator synthesizes. For deep-dive
 * research without any code writing.
 */
function buildResearch(roles: AgentRole[]): { nodes: Node[]; edges: Edge[] } | null {
    const scout = findRole(roles, 'Scout');
    const coordinator = findRole(roles, 'Coordinator');
    if (!scout || !coordinator) return null;

    // Bottom-up: Coordinator on top synthesizes; two Scouts below research in parallel
    return {
        nodes: [
            {
                id: 'coord-1',
                type: 'agent',
                position: { x: 400, y: 60 },
                data: buildNodeData(coordinator),
            },
            { id: 'scout-a', type: 'agent', position: { x: 220, y: 340 }, data: buildNodeData(scout, {}) },
            { id: 'scout-b', type: 'agent', position: { x: 580, y: 340 }, data: buildNodeData(scout, {}) },
        ],
        edges: [
            { id: 'e-sa-c', source: 'scout-a', target: 'coord-1', type: 'standard' },
            { id: 'e-sb-c', source: 'scout-b', target: 'coord-1', type: 'standard' },
        ],
    };
}

/**
 * Scout (research) → Coordinator (writes the markdown doc).
 * Pure writing workflow, no code.
 */
function buildDocWriting(roles: AgentRole[]): { nodes: Node[]; edges: Edge[] } | null {
    const scout = findRole(roles, 'Scout');
    const coordinator = findRole(roles, 'Coordinator');
    if (!scout || !coordinator) return null;

    // Bottom-up: Coordinator writes the final doc on top, Scout researches below
    return {
        nodes: [
            { id: 'coord-1', type: 'agent', position: { x: 400, y: 60 }, data: buildNodeData(coordinator) },
            { id: 'scout-1', type: 'agent', position: { x: 400, y: 340 }, data: buildNodeData(scout) },
        ],
        edges: [
            { id: 'e-s-c', source: 'scout-1', target: 'coord-1', type: 'standard' },
        ],
    };
}

/**
 * Reviewer alone on an existing git branch. No Builder, no Scout —
 * just pulls the diff and generates a review markdown.
 */
function buildCodeReview(roles: AgentRole[]): { nodes: Node[]; edges: Edge[] } | null {
    const reviewer = findRole(roles, 'Reviewer');
    if (!reviewer) return null;

    return {
        nodes: [
            { id: 'reviewer-1', type: 'agent', position: { x: 400, y: 60 }, data: buildNodeData(reviewer) },
        ],
        edges: [],
    };
}

// ---------------------------------------------------------------
// Registry
// ---------------------------------------------------------------

export const FLOW_PRESETS: FlowPreset[] = [
    {
        id: 'standard',
        title: 'Standard-Workflow',
        tagline: 'Scout → Builder → Reviewer',
        description: 'Der klassische Entwicklungs-Flow: Recherche, Implementierung, Qualitätsprüfung mit Review-Loop.',
        useCase: 'Feature bauen, Bugfix, kleine bis mittlere Code-Änderungen',
        icon: '🚀',
        accentHex: '#10B981',
        agentEmojis: ['🔍', '⚡', '🛡️'],
        build: buildStandard,
        defaults: { name: 'Standard-Workflow', effortLevel: 'standard', maxIterations: 3 },
    },
    {
        id: 'full-team',
        title: 'Full Dev Team',
        tagline: 'Coordinator + Scout + Builder + Reviewer',
        description: 'Koordinator delegiert parallel an Scout und Builder, Reviewer entscheidet am Ende über Approval.',
        useCase: 'Größere Features, mehrere Arbeitsstränge parallel, komplexe Missionen',
        icon: '👥',
        accentHex: '#6366F1',
        agentEmojis: ['🎯', '🔍', '⚡', '🛡️'],
        build: buildFullTeam,
        defaults: { name: 'Full Dev Team', effortLevel: 'thorough', maxIterations: 4 },
    },
    {
        id: 'research',
        title: 'Deep Research',
        tagline: '2× Scout parallel → Coordinator',
        description: 'Zwei Scouts recherchieren parallel, Koordinator fasst zusammen. Kein Code.',
        useCase: 'Marktrecherche, Technologievergleich, Competitive Analysis',
        icon: '🔬',
        accentHex: '#F59E0B',
        agentEmojis: ['🔍', '🔍', '🎯'],
        build: buildResearch,
        defaults: { name: 'Deep Research', effortLevel: 'thorough', maxIterations: 2 },
    },
    {
        id: 'doc-writing',
        title: 'Doc-Writer',
        tagline: 'Scout → Coordinator',
        description: 'Scout recherchiert, Coordinator schreibt den finalen Markdown-Report. Pure Schreibarbeit.',
        useCase: 'Konzept-Dokument, Blog-Post, One-Pager, BRD-Entwurf',
        icon: '📝',
        accentHex: '#06B6D4',
        agentEmojis: ['🔍', '🎯'],
        build: buildDocWriting,
        defaults: { name: 'Doc-Writer', effortLevel: 'standard', maxIterations: 2 },
    },
    {
        id: 'code-review',
        title: 'Code Review',
        tagline: 'Nur Reviewer',
        description: 'Ein Reviewer-Agent liest den konfigurierten Git-Branch und erstellt ein Review als Markdown.',
        useCase: 'PR-Review auf existierendem Branch, Audit, Second-Pair-of-Eyes',
        icon: '👀',
        accentHex: '#EC4899',
        agentEmojis: ['🛡️'],
        build: buildCodeReview,
        defaults: { name: 'Code Review', effortLevel: 'thorough', maxIterations: 1 },
    },
];

/**
 * Look up a preset by ID. Returns the first match or undefined.
 */
export function getPreset(id: FlowPresetId): FlowPreset | undefined {
    return FLOW_PRESETS.find((p) => p.id === id);
}

/**
 * Convenience: builds the flow for a preset ID in one call.
 * Returns null if the preset doesn't exist or required roles are missing.
 */
export function buildPresetFlow(
    id: FlowPresetId,
    roles: AgentRole[],
): { nodes: Node[]; edges: Edge[] } | null {
    const preset = getPreset(id);
    return preset ? preset.build(roles) : null;
}

/**
 * Legacy named export kept for backwards compat with earlier imports.
 */
export function buildStandardWorkflow(
    roles: AgentRole[],
): { nodes: Node[]; edges: Edge[] } | null {
    return buildStandard(roles);
}

export function getPresetDefaults(id: FlowPresetId): FlowPresetDefaults {
    const preset = getPreset(id);
    return preset?.defaults ?? { name: '', effortLevel: 'standard', maxIterations: 5 };
}
