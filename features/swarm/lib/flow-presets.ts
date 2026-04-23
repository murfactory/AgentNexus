import type { Node, Edge } from '@xyflow/react';
import type { AgentRole } from './types-v2';

/**
 * Pre-built flow-editor presets. Each preset returns a ready-to-run
 * {nodes, edges} structure for the React Flow canvas. Nodes reference
 * system roles by name and are only produced when all required roles
 * exist in the user's role list.
 */

export type FlowPresetId = 'standard';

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

/**
 * Standard Research → Build → Review workflow.
 *
 * Scout gathers context, Builder implements, Reviewer acts as a supervisor
 * that either approves (terminal) or loops back to Builder for another
 * iteration. Drops in without further user configuration — just needs a
 * mission and Launch.
 *
 * Returns null if any required system role is missing so the caller can
 * fall back to an empty canvas.
 */
export function buildStandardWorkflow(
    roles: AgentRole[],
): { nodes: Node[]; edges: Edge[] } | null {
    const scout = roles.find((r) => r.is_system && r.name === 'Scout');
    const builder = roles.find((r) => r.is_system && r.name === 'Builder');
    const reviewer = roles.find((r) => r.is_system && r.name === 'Reviewer');

    if (!scout || !builder || !reviewer) return null;

    const nodes: Node[] = [
        {
            id: 'scout-1',
            type: 'agent',
            position: { x: 80, y: 160 },
            data: buildNodeData(scout),
        },
        {
            id: 'builder-1',
            type: 'agent',
            position: { x: 420, y: 160 },
            data: buildNodeData(builder),
        },
        {
            id: 'reviewer-1',
            type: 'supervisor',
            position: { x: 760, y: 160 },
            data: buildNodeData(reviewer, {
                is_supervisor: true,
                max_iterations: 3,
            }),
        },
    ];

    const edges: Edge[] = [
        {
            id: 'e-scout-builder',
            source: 'scout-1',
            target: 'builder-1',
            type: 'standard',
        },
        {
            id: 'e-builder-reviewer',
            source: 'builder-1',
            target: 'reviewer-1',
            type: 'standard',
        },
        {
            id: 'e-reviewer-builder-loop',
            source: 'reviewer-1',
            target: 'builder-1',
            type: 'loop',
            label: 'reject → retry',
            data: {
                condition: {
                    type: 'equals',
                    field: 'approved',
                    value: false,
                },
            },
        },
    ];

    return { nodes, edges };
}

/**
 * Returns default settings for a preset — used by the flow editor to
 * prefill mission placeholders, effort level, etc. Mission stays empty
 * (that's what the user supplies), but the name gets a sensible default.
 */
export function getPresetDefaults(preset: FlowPresetId): {
    name: string;
    effortLevel: 'quick' | 'standard' | 'thorough' | 'max';
    maxIterations: number;
} {
    if (preset === 'standard') {
        return {
            name: 'Standard-Workflow',
            effortLevel: 'standard',
            maxIterations: 3,
        };
    }
    return { name: '', effortLevel: 'standard', maxIterations: 5 };
}
