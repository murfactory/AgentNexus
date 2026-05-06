// =============================================
// Agent Swarm V3 – Type Definitions
// =============================================
// Standalone V3 types. Replaces V1 (`types.ts`) and V2 (`types-v2.ts`).
// See spec: docs/superpowers/specs/2026-04-27-swarm-v3-design.md
// =============================================

// ---------------------
// Literal / Enum Types
// ---------------------

export type SwarmStatus = 'setup' | 'running' | 'paused' | 'completed' | 'failed';
export type SwarmAgentStatus = 'idle' | 'running' | 'blocked' | 'done' | 'error';
export type SwarmTaskStatus = 'todo' | 'in_progress' | 'in_review' | 'complete' | 'cancelled';
export type SwarmMessageSeverity = 'info' | 'warn' | 'err' | 'done';
export type SwarmMessageType = 'direct' | 'broadcast' | 'channel';
export type SwarmMessageTargetType = 'broadcast' | 'lead' | 'direct' | 'channel';
export type EffortLevel = 'quick' | 'standard' | 'thorough' | 'max';
export type FlowNodeType = 'agent' | 'spawn_pool' | 'lead_coordinator';
export type FlowEdgeType = 'standard' | 'conditional' | 'loop' | 'terminal';
export type FlowNodeStatus = 'pending' | 'ready' | 'running' | 'completed' | 'failed' | 'blocked';
export type CodeLanguage = 'python' | 'javascript' | 'shell';
export type SkillVersionStatus = 'proposed' | 'active' | 'archived' | 'rejected';
export type SkillVersionSource = 'manual' | 'ai_proposal' | 'user_correction';
export type McpTransport = 'http' | 'sse' | 'stdio';
export type McpAuthType = 'none' | 'bearer' | 'api_key' | 'github_app';

// ---------------------
// Input-Schema Types (M2b-1 / M2b-2)
// ---------------------
// Discriminated union of input fields driving the dynamic <InputForm> renderer
// in the team-library detail-drawer. M2b-2 adds the four picker variants
// (customer / github_repo / project / knowledge_hub) whose values are
// PickerValue objects rather than plain strings, so mission-templating
// can reference nested paths like `{{customer.name}}`.

export type InputFieldType =
    | 'text'
    | 'long_string'
    | 'date'
    | 'enum'
    | 'customer_picker'
    | 'github_repo_picker'
    | 'project_picker'
    | 'knowledge_hub_picker';

export interface InputFieldBase {
    /** referenced in input_values + mission_template */
    key: string;
    /** German UI label */
    label: string;
    /** optional helper text under the label */
    description?: string;
    /** default false */
    required?: boolean;
    placeholder?: string;
}

/** Picker-variant: stored value is a full PickerValue object, not a string. */
export interface InputFieldPicker extends InputFieldBase {
    type:
        | 'customer_picker'
        | 'github_repo_picker'
        | 'project_picker'
        | 'knowledge_hub_picker';
}

export type InputField =
    | (InputFieldBase & { type: 'text' | 'long_string' | 'date' })
    | (InputFieldBase & {
          type: 'enum';
          options: { value: string; label: string }[];
          default?: string;
      })
    | InputFieldPicker;

export type InputSchema = InputField[];

/**
 * Picker-stored value. Always carries `id` + `name` for templating; arbitrary
 * extra display fields (e.g. `customer.color`, `repo.fullName`,
 * `project.customer_name`) live alongside under their original keys.
 */
export interface PickerValue {
    id: string;
    name: string;
    [extra: string]: unknown;
}

/**
 * Field-keyed payload from <InputForm>. M2b-1 only emitted strings;
 * M2b-2 widens to allow PickerValue objects for picker-variants.
 */
export type InputValues = Record<string, string | PickerValue | undefined>;

// ---------------------
// RolePermissions, AgentRole, AgentSkill + SkillVersion
// ---------------------

export interface RolePermissions {
    can_spawn_agents: boolean;
    can_adjust_effort: boolean;
    can_create_channels: boolean;
    can_reset_context: boolean;
    can_spawn_coordinators?: boolean;
    can_message_user?: boolean;
}

export interface AgentRole {
    id: string;
    user_id: string | null;
    name: string;
    description: string | null;
    system_prompt: string;
    tool_ids: string[];
    /** Optional during M1→M2 transition (V2-mapped roles don't include this). */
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
    /** Resolved active version snippet (joined at read time). */
    prompt_snippet: string;
    additional_tool_ids: string[];
    /** Optional during M1→M2 transition (V2-mapped skills don't include this). */
    additional_mcp_ids?: string[];
    default_attachments: Attachment[];
    compatible_role_ids: string[] | null;
    /** Optional during M1→M2 transition (V2-mapped skills don't expose version pointer). */
    active_version_id?: string | null;
    total_versions?: number;
    last_learned_at?: string | null;
    is_published: boolean;
    created_by: string | null;
    created_at: string;
    updated_at: string;
}

export interface AgentSkillVersion {
    id: string;
    skill_id: string;
    version_number: number;
    prompt_snippet: string;
    additional_tool_ids: string[] | null;
    status: SkillVersionStatus;
    source: SkillVersionSource;
    source_swarm_id: string | null;
    diff_explanation: string | null;
    signal_summary: string[] | null;
    confidence: number | null;
    approved_by: string | null;
    approved_at: string | null;
    created_at: string;
}

/**
 * M4-1 SkillVersion: Approval-Inbox-friendly shape used by the
 * skill-learning-loop. Mirrors the DB row 1:1 (no array-coercion on
 * `signal_summary` — it is a free-text string written by the
 * learning-capture LLM, not a list).
 */
export interface SkillVersion {
    id: string;
    skill_id: string;
    version_number: number;
    prompt_snippet: string;
    additional_tool_ids: string[];
    status: SkillVersionStatus;
    source: SkillVersionSource;
    source_swarm_id: string | null;
    diff_explanation: string | null;
    signal_summary: string | null;
    confidence: number | null;
    approved_by: string | null;
    approved_at: string | null;
    created_at: string;
    /** Joined: parent skill name (for the inbox card label). */
    skill_name?: string;
    /** Joined: currently active prompt_snippet (for the diff view). */
    current_active_snippet?: string | null;
}

// ---------------------
// FlowNode, FlowEdge, FlowGraph, FlowState (V3-erweitert)
// ---------------------

export interface FlowNodeConfig {
    can_spawn_agents?: boolean;
    can_spawn_coordinators?: boolean;
    allowed_spawn_role_ids?: string[];
    max_spawn_depth?: number;
    max_spawn_per_node?: number;
    scope_paths?: string[];
    scope_label?: string;
    requires_inputs?: string[];
    auto_subscribe_channels?: string[];
    can_create_channels?: boolean;
    can_message_user?: boolean;
    can_adjust_effort?: boolean;
    effort_level?: EffortLevel;
    is_supervisor?: boolean;
    max_iterations?: number;
    dynamic_pool?: boolean;
    max_instances?: number;
    max_spawn?: number;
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
// TeamTemplate, Workspace, Agent, Message, Schedule, McpConnection, ExecutionContext, FullState
// ---------------------

export type TemplateInputType =
    | 'string' | 'long_string' | 'number' | 'boolean'
    | 'date' | 'date_range'
    | 'customer_picker' | 'github_repo_picker' | 'project_picker' | 'knowledge_hub_picker'
    | 'enum';

export interface TemplateInput {
    key: string;
    type: TemplateInputType;
    label: string;
    description?: string;
    required: boolean;
    default?: unknown;
    picker_config?: Record<string, unknown>;
}

export interface TeamTemplateSettings {
    effort_level: EffortLevel;
    max_spawnable_agents: number;
    max_iterations: number;
    model_id?: string;
}

export interface TeamTemplate {
    id: string;
    user_id: string | null;
    name: string;
    description: string | null;
    flow_graph: FlowGraph;
    default_settings: TeamTemplateSettings;
    input_schema: TemplateInput[];
    mcp_connection_ids: string[];
    template_version: number;
    parent_template_id: string | null;
    icon_emoji: string | null;
    category: string | null;
    is_published: boolean;
    created_by: string | null;
    created_at: string;
    updated_at: string;
}

export interface ExecutionConfig {
    vcpu: number;
    memory_gb: number;
    timeout_seconds: number;
    max_cost_per_execution_eur?: number;
    max_cost_per_swarm_eur?: number;
}

export interface SwarmWorkspace {
    id: string;
    user_id: string;
    name: string;
    mission: string;
    status: SwarmStatus;
    template_id: string | null;
    flow_graph: FlowGraph | null;
    flow_state: FlowState | null;
    input_values: Record<string, unknown> | null;
    schedule_id: string | null;
    parent_run_id: string | null;
    engine_version: 'v3';
    effort_level: EffortLevel;
    max_spawnable_agents: number;
    max_iterations: number;
    current_iteration: number;
    git_repo_path: string | null;
    git_branch: string | null;
    execution_config: ExecutionConfig | null;
    total_execution_cost_eur: number;
    result_summary: string | null;
    started_at: string | null;
    finished_at: string | null;
    created_at: string;
    updated_at: string;
}

export interface SwarmAgent {
    id: string;
    swarm_id: string;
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
    /** V3 spawn-tracking columns; optional during M1→M2 transition. */
    spawn_reason?: string | null;
    allowed_spawn_role_ids?: string[] | null;
    scope_label?: string | null;
    scope_paths?: string[] | null;
    message_count: number;
    runtime_seconds: number;
    last_output: string | null;
    last_activity: string | null;
    created_at: string;
    role_name?: string;
    role_color?: string;
    role_gradient?: string;
    role_icon_emoji?: string;
    role_icon_url?: string;
}

export interface SwarmMessage {
    id: string;
    swarm_id: string;
    from_agent_id: string | null;
    /** V3 user-as-sender column; optional during M1→M2 transition. */
    from_user_id?: string | null;
    to_agent_id: string | null;
    channel_id: string | null;
    message_type: SwarmMessageType;
    /** V3 targeting column; optional during M1→M2 transition. */
    target_type?: SwarmMessageTargetType;
    severity: SwarmMessageSeverity;
    content: string;
    attachments: Attachment[] | null;
    created_at: string;
    from_agent_name?: string;
    from_agent_role_name?: string;
    from_agent_role_color?: string;
    to_agent_name?: string;
    channel_name?: string;
}

export interface CommChannel {
    id: string;
    swarm_id: string;
    name: string;
    description: string | null;
    created_by_agent_id: string | null;
    created_at: string;
    subscriber_count?: number;
}

export interface McpConnection {
    id: string;
    name: string;
    description: string | null;
    transport: McpTransport;
    endpoint: string | null;
    command: string | null;
    auth_type: McpAuthType;
    auth_secret_ref: string | null;
    icon_emoji: string | null;
    is_enabled: boolean;
    is_system: boolean;
    created_at: string;
    updated_at: string;
}

export interface SwarmSchedule {
    id: string;
    user_id: string;
    template_id: string;
    name: string;
    cron_expression: string;
    input_values: InputValues | null;
    enabled: boolean;
    last_run_at: string | null;
    next_run_at: string | null;
    created_at: string;
}

export interface SwarmExecutionContext {
    swarmId: string;
    userId: string;
    mission: string;
    flowGraph: FlowGraph;
    flowState: FlowState;
    inputValues: Record<string, unknown>;
    effortLevel: EffortLevel;
    maxSpawnableAgents: number;
    maxIterations: number;
    executionConfig: ExecutionConfig;
    modelId: string;
    gitRepoPath: string | null;
    gitBranch: string | null;
    agents: SwarmAgent[];
    roles: AgentRole[];
    skills: AgentSkill[];
    leadAgentId: string | null;
}

export interface SwarmFullState {
    workspace: SwarmWorkspace;
    agents: SwarmAgent[];
    messages: SwarmMessage[];
    channels: CommChannel[];
}
