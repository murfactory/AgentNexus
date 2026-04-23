'use client';

import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
    ReactFlow,
    Background,
    Controls,
    MiniMap,
    useNodesState,
    useEdgesState,
    useReactFlow,
    ReactFlowProvider,
    addEdge,
    type Node,
    type Edge,
    type Connection,
    type NodeChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import { nodeTypes } from './nodes';
import { edgeTypes } from './edges';
import { FlowSidebar } from './flow-sidebar';
import { FlowDetailPanel } from './flow-detail-panel';
import { FlowBottomBar } from './flow-bottom-bar';
import type {
    AgentRole,
    AgentSkill,
    FlowTemplate,
    EffortLevel,
    FlowGraph,
    FlowNode,
    FlowEdge,
} from '@/features/swarm/lib/types-v2';
import {
    buildStandardWorkflow,
    getPresetDefaults,
    type FlowPresetId,
} from '@/features/swarm/lib/flow-presets';

// ---------------------
// Props
// ---------------------

interface FlowEditorProps {
    onLaunch: (swarmId: string) => void;
    onBack: () => void;
    initialPreset?: FlowPresetId | null;
}

// ---------------------
// Inner component (needs ReactFlowProvider ancestor)
// ---------------------

function FlowEditorInner({ onLaunch, onBack, initialPreset }: FlowEditorProps) {
    const { screenToFlowPosition } = useReactFlow();

    // ---------------------------
    // React Flow state
    // ---------------------------
    const initialNodes: Node[] = [];
    const initialEdges: Edge[] = [];
    const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
    const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);

    // ---------------------------
    // API data
    // ---------------------------
    const [roles, setRoles] = useState<AgentRole[]>([]);
    const [skills, setSkills] = useState<AgentSkill[]>([]);
    const [templates, setTemplates] = useState<FlowTemplate[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // ---------------------------
    // Selection
    // ---------------------------
    const [selectedNode, setSelectedNode] = useState<Node | null>(null);

    // ---------------------------
    // Bottom bar settings
    // ---------------------------
    const [name, setName] = useState('');
    const [mission, setMission] = useState('');
    const [effortLevel, setEffortLevel] = useState<EffortLevel>('standard');
    const [maxSpawnableAgents, setMaxSpawnableAgents] = useState(10);
    const [maxIterations, setMaxIterations] = useState(5);
    const [modelId, setModelId] = useState('azure-openai');
    const [gitRepoPath, setGitRepoPath] = useState('');
    const [isLaunching, setIsLaunching] = useState(false);
    const [isSavingTemplate, setIsSavingTemplate] = useState(false);

    // Ref to keep latest roles accessible in callbacks without stale closures
    const rolesRef = useRef<AgentRole[]>([]);
    rolesRef.current = roles;

    // ---------------------------
    // Fetch roles, skills, templates on mount
    // ---------------------------
    useEffect(() => {
        let cancelled = false;

        async function fetchData() {
            setLoading(true);
            setError(null);

            try {
                const [rolesRes, skillsRes, templatesRes] = await Promise.all([
                    fetch('/api/swarm/roles'),
                    fetch('/api/swarm/skills'),
                    fetch('/api/swarm/templates').catch(() => null),
                ]);

                if (!rolesRes.ok) throw new Error('Failed to load roles');
                if (!skillsRes.ok) throw new Error('Failed to load skills');

                const rolesData = await rolesRes.json();
                const skillsData = await skillsRes.json();
                const templatesData = templatesRes && templatesRes.ok
                    ? await templatesRes.json()
                    : { templates: [] };

                if (!cancelled) {
                    setRoles(rolesData.roles ?? []);
                    setSkills(skillsData.skills ?? []);
                    setTemplates(templatesData.templates ?? []);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : 'Failed to load data');
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        }

        fetchData();
        return () => { cancelled = true; };
    }, []);

    // ---------------------------
    // Apply initialPreset once roles have loaded
    // ---------------------------
    const presetAppliedRef = useRef(false);
    useEffect(() => {
        if (!initialPreset || presetAppliedRef.current) return;
        if (loading || roles.length === 0) return;

        if (initialPreset === 'standard') {
            const flow = buildStandardWorkflow(roles);
            if (flow) {
                setNodes(flow.nodes);
                setEdges(flow.edges);
                const defaults = getPresetDefaults('standard');
                setName(defaults.name);
                setEffortLevel(defaults.effortLevel);
                setMaxIterations(defaults.maxIterations);
                presetAppliedRef.current = true;
            }
        }
    }, [initialPreset, loading, roles, setNodes, setEdges]);

    // ---------------------------
    // Keep selectedNode in sync when nodes change
    // ---------------------------
    useEffect(() => {
        if (!selectedNode) return;
        const updated = nodes.find((n) => n.id === selectedNode.id);
        if (updated) {
            setSelectedNode(updated);
        } else {
            setSelectedNode(null);
        }
    }, [nodes, selectedNode]);

    // ---------------------------
    // Connection handler
    // ---------------------------
    const onConnect = useCallback(
        (connection: Connection) => {
            setEdges((eds) => addEdge({ ...connection, type: 'standard' }, eds));
        },
        [setEdges],
    );

    // ---------------------------
    // Node click → select
    // ---------------------------
    const onNodeClick = useCallback((_event: React.MouseEvent, node: Node) => {
        setSelectedNode(node);
    }, []);

    // ---------------------------
    // Canvas click → deselect
    // ---------------------------
    const onPaneClick = useCallback(() => {
        setSelectedNode(null);
    }, []);

    // ---------------------------
    // Update node data from detail panel
    // ---------------------------
    const handleUpdateNode = useCallback(
        (nodeId: string, data: Record<string, unknown>) => {
            setNodes((nds) =>
                nds.map((n) => {
                    if (n.id !== nodeId) return n;
                    return { ...n, data: { ...n.data, ...data } };
                }),
            );
        },
        [setNodes],
    );

    // ---------------------------
    // Drop handler: role or skill from sidebar
    // ---------------------------
    const onDragOver = useCallback((event: React.DragEvent) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
    }, []);

    const onDrop = useCallback(
        (event: React.DragEvent) => {
            event.preventDefault();

            // --- Role drop: create new node ---
            const rolePayload = event.dataTransfer.getData('application/reactflow-role');
            if (rolePayload) {
                const data = JSON.parse(rolePayload) as {
                    role_id: string;
                    role_name: string;
                    role_color: string;
                    role_gradient: string;
                    role_icon_emoji: string | null;
                    type: 'agent' | 'dynamic_pool';
                };

                const position = screenToFlowPosition({
                    x: event.clientX,
                    y: event.clientY,
                });

                const nodeId = `node_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

                // Determine node type
                let nodeType: string = data.type;
                if (data.type === 'agent') {
                    // Check if the role is a supervisor
                    const role = rolesRef.current.find((r) => r.id === data.role_id);
                    if (role?.permissions.can_spawn_agents) {
                        nodeType = 'supervisor';
                    }
                }

                if (nodeType === 'dynamic_pool') {
                    const newNode: Node = {
                        id: nodeId,
                        type: 'dynamic_pool',
                        position,
                        data: {
                            label: data.role_name,
                            role_id: data.role_id,
                            role_name: data.role_name,
                            role_color: data.role_color,
                            role_gradient: data.role_gradient,
                            config: {
                                max_instances: 5,
                                allowed_role_ids: [],
                            },
                            allowed_role_names: [],
                        },
                    };
                    setNodes((nds) => [...nds, newNode]);
                } else if (nodeType === 'supervisor') {
                    const newNode: Node = {
                        id: nodeId,
                        type: 'supervisor',
                        position,
                        data: {
                            label: data.role_name,
                            role_id: data.role_id,
                            role_name: data.role_name,
                            role_color: data.role_color,
                            role_gradient: data.role_gradient,
                            role_icon_emoji: data.role_icon_emoji,
                            role_icon_url: null,
                            skill_ids: [] as string[],
                            skill_names: [] as string[],
                            config: {
                                is_supervisor: true,
                                max_iterations: 5,
                                can_spawn_agents: true,
                            },
                        },
                    };
                    setNodes((nds) => [...nds, newNode]);
                } else {
                    const newNode: Node = {
                        id: nodeId,
                        type: 'agent',
                        position,
                        data: {
                            label: data.role_name,
                            role_id: data.role_id,
                            role_name: data.role_name,
                            role_color: data.role_color,
                            role_gradient: data.role_gradient,
                            role_icon_emoji: data.role_icon_emoji,
                            role_icon_url: null,
                            skill_ids: [] as string[],
                            skill_names: [] as string[],
                            config: {},
                        },
                    };
                    setNodes((nds) => [...nds, newNode]);
                }

                return;
            }

            // --- Skill drop: add to existing node ---
            const skillPayload = event.dataTransfer.getData('application/reactflow-skill');
            if (skillPayload) {
                const data = JSON.parse(skillPayload) as {
                    skill_id: string;
                    skill_name: string;
                };

                // Find the node under the drop position
                const position = screenToFlowPosition({
                    x: event.clientX,
                    y: event.clientY,
                });

                // Simple hit-test: find closest node within a reasonable radius
                let targetNode: Node | null = null;
                let minDist = Infinity;
                for (const node of nodes) {
                    const dx = node.position.x - position.x;
                    const dy = node.position.y - position.y;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    // Generous hit area — nodes are roughly 200x100
                    if (dist < 200 && dist < minDist) {
                        minDist = dist;
                        targetNode = node;
                    }
                }

                if (targetNode) {
                    const currentSkillIds = (targetNode.data.skill_ids as string[]) ?? [];
                    const currentSkillNames = (targetNode.data.skill_names as string[]) ?? [];
                    if (!currentSkillIds.includes(data.skill_id)) {
                        handleUpdateNode(targetNode.id, {
                            skill_ids: [...currentSkillIds, data.skill_id],
                            skill_names: [...currentSkillNames, data.skill_name],
                        });
                    }
                }
            }
        },
        [screenToFlowPosition, nodes, setNodes, handleUpdateNode],
    );

    // ---------------------------
    // Template loading
    // ---------------------------
    const handleLoadTemplate = useCallback(
        (template: FlowTemplate) => {
            const graph = template.flow_graph;
            if (!graph) return;

            // Map FlowNode[] → React Flow Node[]
            const rfNodes: Node[] = graph.nodes.map((fn) => {
                const role = rolesRef.current.find((r) => r.id === fn.role_id);
                const isSupervisor = fn.config?.is_supervisor || role?.permissions.can_spawn_agents;
                const isDynamicPool = fn.config?.dynamic_pool || fn.type === 'dynamic_pool';

                let nodeType: string = 'agent';
                if (isDynamicPool) nodeType = 'dynamic_pool';
                else if (isSupervisor) nodeType = 'supervisor';

                const baseData: Record<string, unknown> = {
                    label: fn.label,
                    role_id: fn.role_id,
                    role_name: role?.name ?? 'Unknown',
                    role_color: role?.color ?? '#64748b',
                    role_gradient: role?.gradient ?? 'from-slate-500 to-slate-700',
                    role_icon_emoji: role?.icon_emoji ?? null,
                    role_icon_url: role?.icon_url ?? null,
                    skill_ids: fn.skill_ids ?? [],
                    skill_names: (fn.skill_ids ?? []).map((sid) => {
                        const sk = skills.find((s) => s.id === sid);
                        return sk?.name ?? sid;
                    }),
                    config: fn.config ?? {},
                };

                if (isDynamicPool) {
                    baseData.allowed_role_names = (fn.config?.allowed_role_ids ?? []).map((rid) => {
                        const r = rolesRef.current.find((role) => role.id === rid);
                        return r?.name ?? rid;
                    });
                }

                return {
                    id: fn.id,
                    type: nodeType,
                    position: fn.position,
                    data: baseData,
                };
            });

            // Map FlowEdge[] → React Flow Edge[]
            const rfEdges: Edge[] = graph.edges
                .filter((fe) => fe.target !== null)
                .map((fe) => ({
                    id: fe.id,
                    source: fe.source,
                    target: fe.target!,
                    type: fe.edge_type ?? 'standard',
                    label: fe.label,
                    data: fe.condition ? { condition: fe.condition } : undefined,
                }));

            setNodes(rfNodes);
            setEdges(rfEdges);

            // Apply template defaults
            if (template.default_settings) {
                setEffortLevel(template.default_settings.effort_level ?? 'standard');
                setMaxSpawnableAgents(template.default_settings.max_spawnable_agents ?? 10);
                setMaxIterations(template.default_settings.max_iterations ?? 5);
                if (template.default_settings.model_id) {
                    setModelId(template.default_settings.model_id);
                }
            }
            if (template.name) {
                setName(template.name);
            }
        },
        [skills, setNodes, setEdges],
    );

    // ---------------------------
    // Bottom bar field updates
    // ---------------------------
    const handleBottomBarUpdate = useCallback((field: string, value: unknown) => {
        switch (field) {
            case 'name': setName(value as string); break;
            case 'mission': setMission(value as string); break;
            case 'effortLevel': setEffortLevel(value as EffortLevel); break;
            case 'maxSpawnableAgents': setMaxSpawnableAgents(value as number); break;
            case 'maxIterations': setMaxIterations(value as number); break;
            case 'modelId': setModelId(value as string); break;
            case 'gitRepoPath': setGitRepoPath(value as string); break;
        }
    }, []);

    // ---------------------------
    // Save-as-template handler
    // ---------------------------
    const handleSaveTemplate = useCallback(async () => {
        const templateName = window.prompt(
            'Template name (visible in the sidebar):',
            name || 'Untitled template',
        );
        if (!templateName) return;

        setIsSavingTemplate(true);
        try {
            const flowNodes: FlowNode[] = nodes.map((n) => ({
                id: n.id,
                type: (n.type === 'supervisor' ? 'agent' : n.type ?? 'agent') as FlowNode['type'],
                role_id: n.data.role_id as string,
                skill_ids: (n.data.skill_ids as string[]) ?? [],
                label: (n.data.label as string) ?? '',
                config: (n.data.config as FlowNode['config']) ?? {},
                position: n.position,
            }));

            const flowEdges: FlowEdge[] = edges.map((e) => {
                const edgeData = e.data as Record<string, unknown> | undefined;
                return {
                    id: e.id,
                    source: e.source,
                    target: e.target,
                    condition: (edgeData?.condition as FlowEdge['condition']) ?? null,
                    edge_type: (e.type ?? 'standard') as FlowEdge['edge_type'],
                    label: typeof e.label === 'string' ? e.label : undefined,
                };
            });

            const response = await fetch('/api/swarm/templates', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: templateName,
                    description: mission ? mission.slice(0, 300) : null,
                    flow_graph: { nodes: flowNodes, edges: flowEdges },
                    default_settings: {
                        effort_level: effortLevel,
                        max_spawnable_agents: maxSpawnableAgents,
                        max_iterations: maxIterations,
                        model_id: modelId,
                    },
                }),
            });

            if (!response.ok) {
                const errData = await response.json().catch(() => ({}));
                throw new Error(errData.error ?? `Save failed (${response.status})`);
            }

            const result = await response.json();
            if (result.template) {
                setTemplates((prev) => [...prev, result.template]);
            }
        } catch (err) {
            console.error('Save template error:', err);
            window.alert(
                err instanceof Error ? err.message : 'Failed to save template',
            );
        } finally {
            setIsSavingTemplate(false);
        }
    }, [nodes, edges, name, mission, effortLevel, maxSpawnableAgents, maxIterations, modelId]);

    // ---------------------------
    // Launch handler
    // ---------------------------
    const handleLaunch = useCallback(async () => {
        setIsLaunching(true);

        try {
            // Build FlowGraph from current state
            const flowNodes: FlowNode[] = nodes.map((n) => ({
                id: n.id,
                type: (n.type === 'supervisor' ? 'agent' : n.type ?? 'agent') as FlowNode['type'],
                role_id: n.data.role_id as string,
                skill_ids: (n.data.skill_ids as string[]) ?? [],
                label: (n.data.label as string) ?? '',
                config: (n.data.config as FlowNode['config']) ?? {},
                position: n.position,
            }));

            const flowEdges: FlowEdge[] = edges.map((e) => {
                const edgeData = e.data as Record<string, unknown> | undefined;
                return {
                    id: e.id,
                    source: e.source,
                    target: e.target,
                    condition: (edgeData?.condition as FlowEdge['condition']) ?? null,
                    edge_type: (e.type ?? 'standard') as FlowEdge['edge_type'],
                    label: typeof e.label === 'string' ? e.label : undefined,
                };
            });

            const flowGraph: FlowGraph = { nodes: flowNodes, edges: flowEdges };

            const response = await fetch('/api/swarm/v2', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name,
                    mission,
                    flow_graph: flowGraph,
                    effort_level: effortLevel,
                    max_spawnable_agents: maxSpawnableAgents,
                    max_iterations: maxIterations,
                    model_id: modelId,
                    git_repo_path: gitRepoPath || null,
                }),
            });

            if (!response.ok) {
                const errData = await response.json().catch(() => ({}));
                throw new Error(errData.error ?? `Launch failed (${response.status})`);
            }

            const result = await response.json();
            onLaunch(result.workspace?.id ?? result.id);
        } catch (err) {
            console.error('Launch error:', err);
            // Could set an error state here for user feedback
        } finally {
            setIsLaunching(false);
        }
    }, [nodes, edges, name, mission, effortLevel, maxSpawnableAgents, maxIterations, modelId, gitRepoPath, onLaunch]);

    // ---------------------------
    // Loading state
    // ---------------------------
    if (loading) {
        return (
            <div className="h-screen w-screen bg-[#0B1120] flex items-center justify-center">
                <div className="flex flex-col items-center gap-3">
                    <div className="w-8 h-8 border-2 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin" />
                    <p className="text-sm text-slate-500">Loading flow editor...</p>
                </div>
            </div>
        );
    }

    // ---------------------------
    // Error state
    // ---------------------------
    if (error) {
        return (
            <div className="h-screen w-screen bg-[#0B1120] flex items-center justify-center">
                <div className="flex flex-col items-center gap-3 max-w-sm text-center">
                    <div className="w-10 h-10 rounded-full bg-red-500/10 flex items-center justify-center">
                        <span className="text-red-400 text-lg">!</span>
                    </div>
                    <p className="text-sm text-red-400">{error}</p>
                    <button
                        onClick={onBack}
                        className="mt-2 px-4 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white border border-white/10 hover:border-white/20 transition-colors"
                    >
                        Go back
                    </button>
                </div>
            </div>
        );
    }

    // ---------------------------
    // Render
    // ---------------------------
    return (
        <div className="h-[calc(100vh-3.5rem-2.5rem)] w-full bg-[#0B1120] flex flex-col overflow-hidden">
            {/* Main area: sidebar + canvas + detail panel */}
            <div className="flex flex-1 min-h-0">
                {/* Left: Sidebar */}
                <FlowSidebar
                    roles={roles}
                    skills={skills}
                    templates={templates}
                    onLoadTemplate={handleLoadTemplate}
                />

                {/* Center: React Flow Canvas */}
                <div className="flex-1 relative" onDragOver={onDragOver} onDrop={onDrop}>
                    <ReactFlow
                        nodes={nodes}
                        edges={edges}
                        onNodesChange={onNodesChange}
                        onEdgesChange={onEdgesChange}
                        onConnect={onConnect}
                        onNodeClick={onNodeClick}
                        onPaneClick={onPaneClick}
                        nodeTypes={nodeTypes}
                        edgeTypes={edgeTypes}
                        defaultEdgeOptions={{ type: 'standard' }}
                        connectionLineStyle={{
                            stroke: '#22d3ee',
                            strokeWidth: 2,
                            strokeDasharray: '6 3',
                        }}
                        fitView
                        className="bg-[#0B1120]"
                    >
                        <Background
                            color="rgba(255,255,255,0.03)"
                            gap={40}
                            variant={'dots' as any}
                        />
                        <Controls
                            position="bottom-left"
                            className="!bg-[#151921] !border-white/10 !rounded-lg !shadow-xl [&>button]:!bg-[#151921] [&>button]:!border-white/5 [&>button]:!text-slate-400 [&>button:hover]:!bg-white/5 [&>button:hover]:!text-white"
                        />
                        <MiniMap
                            position="bottom-right"
                            nodeColor={(node) => {
                                const color = node.data?.role_color as string;
                                return color ?? '#64748b';
                            }}
                            nodeBorderRadius={8}
                            maskColor="rgba(0,0,0,0.7)"
                            className="!bg-[#0D1526] !border-white/5 !rounded-lg"
                        />
                    </ReactFlow>
                </div>

                {/* Right: Detail Panel (conditional) */}
                {selectedNode && (
                    <FlowDetailPanel
                        selectedNode={selectedNode}
                        roles={roles}
                        skills={skills}
                        onUpdateNode={handleUpdateNode}
                        onClose={() => setSelectedNode(null)}
                    />
                )}
            </div>

            {/* Bottom: Bottom Bar */}
            <FlowBottomBar
                name={name}
                mission={mission}
                effortLevel={effortLevel}
                maxSpawnableAgents={maxSpawnableAgents}
                maxIterations={maxIterations}
                modelId={modelId}
                gitRepoPath={gitRepoPath}
                onUpdate={handleBottomBarUpdate}
                onLaunch={handleLaunch}
                onSaveTemplate={handleSaveTemplate}
                isSavingTemplate={isSavingTemplate}
                isLaunching={isLaunching}
                nodeCount={nodes.length}
            />
        </div>
    );
}

// ---------------------
// Wrapped export with ReactFlowProvider
// ---------------------

export function FlowEditor(props: FlowEditorProps) {
    return (
        <ReactFlowProvider>
            <FlowEditorInner {...props} />
        </ReactFlowProvider>
    );
}

export type { FlowPresetId };
