// =============================================
// Agent Swarm V2 – Type Definitions
// =============================================
// Standalone V2 types for the flow-graph-based swarm system.
// Does NOT import from V1 types — kept separate for clean migration.
// =============================================

// Re-export InputSchema types from V3 so legacy V2 importers stay clean
// during the M2d type-cleanup. Single source of truth lives in types-v3.
export type {
    InputField,
    InputFieldType,
    InputSchema,
    InputValues,
} from './types-v3';

import type { InputSchema } from './types-v3';

// ---------------------
// Literal / Enum Types
// ---------------------

export type SwarmStatus = 'setup' | 'running' | 'paused' | 'completed' | 'failed';
export type SwarmAgentStatus = 'idle' | 'running' | 'blocked' | 'done' | 'error';
export type SwarmTaskStatus = 'todo' | 'in_progress' | 'in_review' | 'complete' | 'cancelled';
export type SwarmMessageSeverity = 'info' | 'warn' | 'err' | 'done';
export type SwarmMessageType = 'direct' | 'broadcast' | 'channel';
export type EffortLevel = 'quick' | 'standard' | 'thorough' | 'max';
// Bridge during M1→M2 transition: include V3 values so V3 graphs are assignable
// to V2-typed parameters in shared/lib/db/swarm-v2-client. M2 deletes this file.
export type FlowNodeType = 'agent' | 'dynamic_pool' | 'spawn_pool' | 'lead_coordinator';
export type FlowEdgeType = 'standard' | 'conditional' | 'loop' | 'terminal';
export type FlowNodeStatus = 'pending' | 'ready' | 'running' | 'completed' | 'failed' | 'blocked';
export type CodeLanguage = 'python' | 'javascript' | 'shell';

// ---------------------
// Core Interfaces
// ---------------------

export interface RolePermissions {
    can_spawn_agents: boolean;
    can_adjust_effort: boolean;
    can_create_channels: boolean;
    can_reset_context: boolean;
}

export interface AgentRole {
    id: string;
    user_id: string | null;
    name: string;
    description: string | null;
    system_prompt: string;
    tool_ids: string[];
    /** V3 (M3b-2): MCP-Connections, deren Tools dieser Rolle verfügbar sein sollen. */
    mcp_connection_ids?: string[];
    icon_url: string | null;
    icon_emoji: string | null;
    color: string;
    gradient: string;
    permissions: RolePermissions;
    is_system: boolean;
    is_published: boolean;
    created_by: string | null;
    created_at: string;
    updated_at: string;
}

export interface Attachment {
    type: 'image' | 'file';
    url: string;
    name: string;
    mime_type?: string;
}

export interface AgentSkill {
    id: string;
    user_id: string | null;
    name: string;
    description: string | null;
    category: string | null;
    prompt_snippet: string;
    additional_tool_ids: string[];
    /** V3 (M3b-2): zusätzliche MCP-Connections, die mit dieser Skill aktiviert werden. */
    additional_mcp_ids?: string[];
    default_attachments: Attachment[];
    compatible_role_ids: string[] | null;
    is_published: boolean;
    created_by: string | null;
    created_at: string;
    updated_at: string;
}

// ---------------------
// Flow Graph Types
// ---------------------

export interface FlowNodeConfig {
    can_spawn_agents?: boolean;
    max_spawn?: number;
    can_adjust_effort?: boolean;
    can_create_channels?: boolean;
    effort_level?: EffortLevel;
    is_supervisor?: boolean;
    max_iterations?: number;
    dynamic_pool?: boolean;
    max_instances?: number;
    allowed_role_ids?: string[];
}

export interface FlowNode {
    id: string;
    type: FlowNodeType;
    role_id: string;
    skill_ids: string[];
    label: string;
    config: FlowNodeConfig;
    position: { x: number; y: number };
    context_images?: string[];
}

export interface FlowEdgeCondition {
    type: string;
    field: string;
    value: unknown;
}

export interface FlowEdge {
    id: string;
    source: string;
    target: string | null;
    condition: FlowEdgeCondition | null;
    edge_type?: FlowEdgeType;
    label?: string;
}

export interface FlowGraph {
    nodes: FlowNode[];
    edges: FlowEdge[];
}

// ---------------------
// Flow State (Runtime)
// ---------------------

export interface FlowNodeState {
    node_id: string;
    status: FlowNodeStatus;
    iteration: number;
    result: unknown | null;
    agent_ids: string[];
    started_at: string | null;
    completed_at: string | null;
}

export interface FlowState {
    node_states: Record<string, FlowNodeState>;
    current_iteration: number;
    started_at: string;
}

// ---------------------
// Flow Template
// ---------------------

export interface FlowTemplateSettings {
    effort_level: EffortLevel;
    max_spawnable_agents: number;
    max_iterations: number;
    model_id?: string;
    /**
     * V3 (M2b-2): mission-template string with `{{...}}` placeholders.
     * Resolved server-side against `input_values` on workspace creation
     * — see `features/swarm/lib/mission-resolver.ts`.
     */
    mission_template?: string;
}

export interface FlowTemplate {
    id: string;
    user_id: string | null;
    name: string;
    description: string | null;
    flow_graph: FlowGraph;
    default_settings: FlowTemplateSettings;
    is_published: boolean;
    /** V3 fields (Migration 032). Optional for V2 backwards-compat. */
    icon_emoji?: string | null;
    category?: string | null;
    template_version?: number;
    parent_template_id?: string | null;
    mcp_connection_ids?: string[];
    /** V3 (M2b-1): JSON-schema for the input-form renderer. */
    input_schema?: InputSchema | null;
    created_by: string | null;
    created_at: string;
    updated_at: string;
}

// ---------------------
// Execution Config
// ---------------------

export interface ExecutionConfig {
    vcpu: number;
    memory_gb: number;
    timeout_seconds: number;
    max_cost_per_execution_eur?: number;
    max_cost_per_swarm_eur?: number;
}

// ---------------------
// Extended Workspace
// ---------------------

export interface SwarmWorkspaceV2 {
    id: string;
    user_id: string;
    name: string;
    mission: string;
    status: SwarmStatus;
    /** V1 compat – team_config as simple role-count map */
    team_config?: Record<string, number>;
    /** V1 compat – freeform settings bag */
    settings?: Record<string, unknown>;
    flow_graph: FlowGraph | null;
    flow_state: FlowState | null;
    flow_template_id: string | null;
    /** V3 (M2b-1): payload from the team-library drawer's <InputForm>. */
    input_values?: Record<string, unknown> | null;
    effort_level: EffortLevel;
    max_spawnable_agents: number;
    max_iterations: number;
    current_iteration: number;
    git_repo_path: string | null;
    git_branch: string | null;
    execution_config: ExecutionConfig | null;
    total_execution_cost_eur: number;
    /** V3: Foundry-Token-Kosten, separat zur ACI-Code-Execution. */
    total_llm_cost_eur?: number;
    result_summary: string | null;
    started_at: string | null;
    finished_at: string | null;
    created_at: string;
    updated_at: string;
}

// ---------------------
// Extended Agent
// ---------------------

export interface SwarmAgentV2 {
    id: string;
    swarm_id: string;
    /** V1 compat – plain role string */
    role?: string;
    role_id: string;
    agent_name: string;
    agent_index: number;
    status: SwarmAgentStatus;
    current_task: string | null;
    assigned_files: string[];
    skill_ids: string[];
    spawned_by_agent_id: string | null;
    is_dynamic: boolean;
    context_summary: string | null;
    effort_level: EffortLevel;
    flow_node_id: string | null;
    message_count: number;
    runtime_seconds: number;
    last_output: string | null;
    last_activity: string | null;
    created_at: string;
    // Joined fields for display
    role_name?: string;
    role_color?: string;
    role_gradient?: string;
    role_icon_emoji?: string;
    role_icon_url?: string;
}

// ---------------------
// Extended Message
// ---------------------

export interface SwarmMessageV2 {
    id: string;
    swarm_id: string;
    from_agent_id: string | null;
    to_agent_id: string | null;
    channel_id: string | null;
    message_type: SwarmMessageType;
    severity: SwarmMessageSeverity;
    content: string;
    attachments: Attachment[] | null;
    created_at: string;
    // Joined fields for display
    from_agent_name?: string;
    from_agent_role_name?: string;
    from_agent_role_color?: string;
    to_agent_name?: string;
    channel_name?: string;
}

// ---------------------
// Extended Task
// ---------------------

export interface SwarmTaskV2 {
    id: string;
    swarm_id: string;
    agent_id: string | null;
    title: string;
    description: string | null;
    status: SwarmTaskStatus;
    file_ownership: string[];
    dependencies: string[];
    knowledge: string | null;
    result: string | null;
    iteration: number;
    git_commit_sha: string | null;
    created_at: string;
    updated_at: string;
}

// ---------------------
// Channel Types
// ---------------------

export interface CommChannel {
    id: string;
    swarm_id: string;
    name: string;
    description: string | null;
    created_by_agent_id: string | null;
    created_at: string;
    subscriber_count?: number;
}

export interface ChannelSubscription {
    id: string;
    channel_id: string;
    agent_id: string;
    subscribed_at: string;
}

// ---------------------
// Code Execution
// ---------------------

export interface CodeExecution {
    id: string;
    swarm_id: string;
    agent_id: string;
    task_id: string | null;
    language: CodeLanguage;
    source_code: string;
    input_files: { name: string; content: string }[] | null;
    stdout: string | null;
    stderr: string | null;
    exit_code: number | null;
    output_files: { name: string; content_url: string }[] | null;
    runtime_ms: number | null;
    resource_config: { vcpu: number; memory_gb: number } | null;
    estimated_cost_eur: number | null;
    created_at: string;
    // Joined fields for display
    agent_name?: string;
}

// ---------------------
// Execution Context
// ---------------------

export interface SwarmExecutionContextV2 {
    swarmId: string;
    userId: string;
    mission: string;
    flowGraph: FlowGraph;
    flowState: FlowState;
    effortLevel: EffortLevel;
    maxSpawnableAgents: number;
    maxIterations: number;
    executionConfig: ExecutionConfig;
    modelId: string;
    gitRepoPath: string | null;
    gitBranch: string | null;
    agents: SwarmAgentV2[];
    roles: AgentRole[];
    skills: AgentSkill[];
}

// ---------------------
// Full State (SSE / Polling)
// ---------------------

export interface SwarmFullStateV2 {
    workspace: SwarmWorkspaceV2;
    agents: SwarmAgentV2[];
    tasks: SwarmTaskV2[];
    messages: SwarmMessageV2[];
    channels: CommChannel[];
    executions: CodeExecution[];
}
