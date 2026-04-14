# Swarm V2 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform the hardcoded 5-phase swarm pipeline into a flexible, graph-based multi-agent orchestration system with custom roles, skills, visual flow editor, A2A communication, sandboxed code execution, and Git-based output management.

**Architecture:** Hybrid approach — new graph execution engine + extended MSSQL schema + reused/extended UI components. React Flow (`@xyflow/react`, already installed) for flow editor. Azure Container Instances for sandboxed code execution. Git (via `simple-git`) for output management.

**Tech Stack:** Next.js 15, TypeScript, MSSQL (Azure SQL), Vercel AI SDK, @xyflow/react v12, simple-git, @azure/arm-containerinstance, Tailwind CSS, Lucide icons

**Spec:** `docs/superpowers/specs/2026-04-14-swarm-v2-redesign.md`

**Note:** This project has no test framework. Verification is done via dev server, API calls, and manual testing. Each task includes verification steps.

---

## Phase 1: Data Model & Core Engine

Foundation that everything else depends on. New DB tables, extended existing tables, and the graph execution engine that replaces the hardcoded pipeline.

---

### Task 1: Database Migration — New Tables

**Files:**
- Create: `shared/lib/db/migrations/008_swarm_v2_roles_skills_flows.sql`

- [ ] **Step 1: Create the migration file with all new tables**

```sql
-- 008_swarm_v2_roles_skills_flows.sql
-- Swarm V2: Custom roles, skills, flow templates, channels, code executions

-- ============================================
-- 1. Agent Roles (user-definable)
-- ============================================
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'swarm_agent_roles')
CREATE TABLE swarm_agent_roles (
    id              UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    user_id         UNIQUEIDENTIFIER NULL,
    name            NVARCHAR(200)    NOT NULL,
    description     NVARCHAR(MAX)    NULL,
    system_prompt   NVARCHAR(MAX)    NOT NULL,
    tool_ids        NVARCHAR(MAX)    NOT NULL DEFAULT '[]',        -- JSON string[]
    icon_url        NVARCHAR(500)    NULL,
    icon_emoji      NVARCHAR(10)     NULL,
    color           NVARCHAR(50)     NOT NULL DEFAULT 'slate',
    gradient        NVARCHAR(100)    NOT NULL DEFAULT 'from-slate-600 to-slate-600',
    permissions     NVARCHAR(MAX)    NOT NULL DEFAULT '{}',        -- JSON object
    is_system       BIT              NOT NULL DEFAULT 0,
    is_published    BIT              NOT NULL DEFAULT 0,
    created_by      UNIQUEIDENTIFIER NULL,
    created_at      DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
    updated_at      DATETIME2        NOT NULL DEFAULT GETUTCDATE()
);
GO

-- ============================================
-- 2. Agent Skills (reusable prompt snippets)
-- ============================================
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'swarm_agent_skills')
CREATE TABLE swarm_agent_skills (
    id                   UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    user_id              UNIQUEIDENTIFIER NULL,
    name                 NVARCHAR(200)    NOT NULL,
    description          NVARCHAR(MAX)    NULL,
    category             NVARCHAR(100)    NULL,
    prompt_snippet       NVARCHAR(MAX)    NOT NULL,
    additional_tool_ids  NVARCHAR(MAX)    NOT NULL DEFAULT '[]',  -- JSON string[]
    default_attachments  NVARCHAR(MAX)    NOT NULL DEFAULT '[]',  -- JSON array
    compatible_role_ids  NVARCHAR(MAX)    NULL,                   -- JSON string[] or NULL = all
    is_published         BIT              NOT NULL DEFAULT 0,
    created_by           UNIQUEIDENTIFIER NULL,
    created_at           DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
    updated_at           DATETIME2        NOT NULL DEFAULT GETUTCDATE()
);
GO

-- ============================================
-- 3. Flow Templates (saved flow definitions)
-- ============================================
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'swarm_flow_templates')
CREATE TABLE swarm_flow_templates (
    id                UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    user_id           UNIQUEIDENTIFIER NULL,
    name              NVARCHAR(200)    NOT NULL,
    description       NVARCHAR(MAX)    NULL,
    flow_graph        NVARCHAR(MAX)    NOT NULL,                  -- JSON graph
    default_settings  NVARCHAR(MAX)    NOT NULL DEFAULT '{}',     -- JSON
    is_published      BIT              NOT NULL DEFAULT 0,
    created_by        UNIQUEIDENTIFIER NULL,
    created_at        DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
    updated_at        DATETIME2        NOT NULL DEFAULT GETUTCDATE()
);
GO

-- ============================================
-- 4. Communication Channels
-- ============================================
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'swarm_comm_channels')
CREATE TABLE swarm_comm_channels (
    id                  UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    swarm_id            UNIQUEIDENTIFIER NOT NULL,
    name                NVARCHAR(200)    NOT NULL,
    description         NVARCHAR(MAX)    NULL,
    created_by_agent_id UNIQUEIDENTIFIER NULL,
    created_at          DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
    CONSTRAINT FK_comm_channels_swarm FOREIGN KEY (swarm_id) REFERENCES swarm_workspaces(id) ON DELETE CASCADE
);
GO

IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'swarm_channel_subscriptions')
CREATE TABLE swarm_channel_subscriptions (
    id              UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    channel_id      UNIQUEIDENTIFIER NOT NULL,
    agent_id        UNIQUEIDENTIFIER NOT NULL,
    subscribed_at   DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
    CONSTRAINT FK_channel_sub_channel FOREIGN KEY (channel_id) REFERENCES swarm_comm_channels(id) ON DELETE CASCADE,
    CONSTRAINT FK_channel_sub_agent FOREIGN KEY (agent_id) REFERENCES swarm_agents(id),
    CONSTRAINT UQ_channel_agent UNIQUE (channel_id, agent_id)
);
GO

-- ============================================
-- 5. Code Executions (ACI result persistence)
-- ============================================
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'swarm_code_executions')
CREATE TABLE swarm_code_executions (
    id                  UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    swarm_id            UNIQUEIDENTIFIER NOT NULL,
    agent_id            UNIQUEIDENTIFIER NOT NULL,
    task_id             UNIQUEIDENTIFIER NULL,
    language            NVARCHAR(20)     NOT NULL,
    source_code         NVARCHAR(MAX)    NOT NULL,
    input_files         NVARCHAR(MAX)    NULL,        -- JSON
    stdout              NVARCHAR(MAX)    NULL,
    stderr              NVARCHAR(MAX)    NULL,
    exit_code           INT              NULL,
    output_files        NVARCHAR(MAX)    NULL,        -- JSON
    runtime_ms          INT              NULL,
    resource_config     NVARCHAR(MAX)    NULL,        -- JSON
    estimated_cost_eur  DECIMAL(10,6)    NULL,
    created_at          DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
    CONSTRAINT FK_code_exec_swarm FOREIGN KEY (swarm_id) REFERENCES swarm_workspaces(id) ON DELETE CASCADE
);
GO

-- ============================================
-- 6. Extend swarm_workspaces
-- ============================================
IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('swarm_workspaces') AND name = 'flow_graph')
BEGIN
    ALTER TABLE swarm_workspaces ADD flow_graph          NVARCHAR(MAX) NULL;
    ALTER TABLE swarm_workspaces ADD flow_state           NVARCHAR(MAX) NULL;
    ALTER TABLE swarm_workspaces ADD flow_template_id     UNIQUEIDENTIFIER NULL;
    ALTER TABLE swarm_workspaces ADD effort_level         NVARCHAR(20)  NOT NULL DEFAULT 'standard';
    ALTER TABLE swarm_workspaces ADD max_spawnable_agents INT           NOT NULL DEFAULT 10;
    ALTER TABLE swarm_workspaces ADD max_iterations       INT           NOT NULL DEFAULT 5;
    ALTER TABLE swarm_workspaces ADD current_iteration    INT           NOT NULL DEFAULT 0;
    ALTER TABLE swarm_workspaces ADD git_repo_path        NVARCHAR(500) NULL;
    ALTER TABLE swarm_workspaces ADD git_branch           NVARCHAR(200) NULL;
    ALTER TABLE swarm_workspaces ADD execution_config     NVARCHAR(MAX) NULL;
    ALTER TABLE swarm_workspaces ADD total_execution_cost_eur DECIMAL(10,4) NOT NULL DEFAULT 0;
END
GO

-- ============================================
-- 7. Extend swarm_agents
-- ============================================
IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('swarm_agents') AND name = 'role_id')
BEGIN
    ALTER TABLE swarm_agents ADD role_id              UNIQUEIDENTIFIER NULL;
    ALTER TABLE swarm_agents ADD skill_ids            NVARCHAR(MAX) NOT NULL DEFAULT '[]';
    ALTER TABLE swarm_agents ADD spawned_by_agent_id  UNIQUEIDENTIFIER NULL;
    ALTER TABLE swarm_agents ADD is_dynamic           BIT           NOT NULL DEFAULT 0;
    ALTER TABLE swarm_agents ADD context_summary      NVARCHAR(MAX) NULL;
    ALTER TABLE swarm_agents ADD effort_level         NVARCHAR(20)  NOT NULL DEFAULT 'standard';
    ALTER TABLE swarm_agents ADD flow_node_id         NVARCHAR(100) NULL;
END
GO

-- ============================================
-- 8. Extend swarm_messages
-- ============================================
IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('swarm_messages') AND name = 'channel_id')
BEGIN
    ALTER TABLE swarm_messages ADD channel_id    UNIQUEIDENTIFIER NULL;
    ALTER TABLE swarm_messages ADD message_type  NVARCHAR(20) NOT NULL DEFAULT 'broadcast';
    ALTER TABLE swarm_messages ADD attachments   NVARCHAR(MAX) NULL;
END
GO

-- ============================================
-- 9. Extend swarm_tasks
-- ============================================
IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('swarm_tasks') AND name = 'iteration')
BEGIN
    ALTER TABLE swarm_tasks ADD iteration       INT           NOT NULL DEFAULT 1;
    ALTER TABLE swarm_tasks ADD git_commit_sha  NVARCHAR(40)  NULL;
END
GO

-- ============================================
-- 10. Seed system roles
-- ============================================
IF NOT EXISTS (SELECT * FROM swarm_agent_roles WHERE is_system = 1)
BEGIN
    INSERT INTO swarm_agent_roles (name, description, system_prompt, tool_ids, icon_emoji, color, gradient, permissions, is_system, is_published)
    VALUES
    ('Coordinator',
     'Projektleiter - zerlegt Ziele in Aufgaben, verteilt Zustaendigkeiten, loest Blockaden, fasst Ergebnisse zusammen',
     'You are a Coordinator agent in a multi-agent swarm. You are the project lead. Decompose missions into tasks, assign work, monitor progress, and synthesize results.',
     '["generate_pdf","generate_markdown","web_search","web_read"]',
     N'🎯', 'purple', 'from-purple-600 to-indigo-600',
     '{"can_spawn_agents":true,"can_adjust_effort":true,"can_create_channels":true,"can_reset_context":true}',
     1, 1),

    ('Builder',
     'Umsetzer - erstellt Code, Dokumente, Reports oder Analysen je nach Mission',
     'You are a Builder agent in a multi-agent swarm. You are a senior software engineer and content creator. Use your tools to implement tasks assigned to you.',
     '["read_file","write_file","list_files","search_files","web_search","web_read","generate_pdf","generate_markdown","execute_code"]',
     N'⚡', 'cyan', 'from-cyan-600 to-blue-600',
     '{"can_spawn_agents":false,"can_adjust_effort":false,"can_create_channels":false,"can_reset_context":true}',
     1, 1),

    ('Scout',
     'Recherche-Spezialist - erkundet Codebasen, recherchiert im Web, sammelt Informationen und Kontext',
     'You are a Scout agent in a multi-agent swarm. You gather intelligence about codebases and research topics to help other agents work effectively.',
     '["read_file","list_files","search_files","web_search","web_read"]',
     N'🔍', 'amber', 'from-amber-600 to-orange-600',
     '{"can_spawn_agents":false,"can_adjust_effort":false,"can_create_channels":false,"can_reset_context":true}',
     1, 1),

    ('Reviewer',
     'Qualitaetspruefer - prueft Ergebnisse auf Korrektheit, Vollstaendigkeit und Konsistenz',
     'You are a Reviewer agent in a multi-agent swarm. You are a quality gate. Review work for correctness, completeness, security, and consistency.',
     '["read_file","list_files","search_files","web_search","web_read","read_execution"]',
     N'🛡️', 'emerald', 'from-emerald-600 to-green-600',
     '{"can_spawn_agents":false,"can_adjust_effort":false,"can_create_channels":false,"can_reset_context":false}',
     1, 1),

    ('Supervisor',
     'Uebergeordneter Pruefer - vergleicht Ergebnisse mit dem Ursprungsziel und entscheidet ob eine weitere Iteration noetig ist',
     'You are a Supervisor agent. You sit above the coordinator and verify that the swarm output matches the original mission goal. Approve or reject with specific feedback.',
     '["read_file","list_files","web_search","web_read","read_execution","git_diff","git_log"]',
     N'👁️', 'rose', 'from-rose-600 to-pink-600',
     '{"can_spawn_agents":false,"can_adjust_effort":true,"can_create_channels":false,"can_reset_context":false}',
     1, 1);
END
GO
```

- [ ] **Step 2: Run the migration**

```bash
cd Nexus-App && npx ts-node shared/lib/db/migrate.ts
```

Expected: Migration `008_swarm_v2_roles_skills_flows` applied successfully. Tables created, columns added, system roles seeded.

- [ ] **Step 3: Verify migration**

Check Azure SQL (via dev server or SQL client): confirm `swarm_agent_roles` has 5 system roles, `swarm_workspaces` has new columns, all new tables exist.

- [ ] **Step 4: Commit**

```bash
git add shared/lib/db/migrations/008_swarm_v2_roles_skills_flows.sql
git commit -m "feat(swarm-v2): add database migration for roles, skills, flows, channels, code executions"
```

---

### Task 2: TypeScript Types — V2 Type Definitions

**Files:**
- Create: `features/swarm/lib/types-v2.ts`

- [ ] **Step 1: Create the V2 type definitions file**

```typescript
// =============================================
// Swarm V2 — Type Definitions
// =============================================
// Extends and eventually replaces types.ts

// ── Enums & Literals ──────────────────────────

export type SwarmStatus = 'setup' | 'running' | 'paused' | 'completed' | 'failed';
export type SwarmAgentStatus = 'idle' | 'running' | 'blocked' | 'done' | 'error';
export type SwarmTaskStatus = 'todo' | 'in_progress' | 'in_review' | 'complete' | 'cancelled';
export type SwarmMessageSeverity = 'info' | 'warn' | 'err' | 'done';
export type SwarmMessageType = 'direct' | 'broadcast' | 'channel';
export type EffortLevel = 'quick' | 'standard' | 'thorough' | 'max';
export type FlowNodeType = 'agent' | 'dynamic_pool';
export type FlowEdgeType = 'standard' | 'conditional' | 'loop' | 'terminal';
export type FlowNodeStatus = 'pending' | 'ready' | 'running' | 'completed' | 'failed' | 'blocked';
export type CodeLanguage = 'python' | 'javascript' | 'shell';

// ── Agent Roles ───────────────────────────────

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

// ── Agent Skills ──────────────────────────────

export interface AgentSkill {
    id: string;
    user_id: string | null;
    name: string;
    description: string | null;
    category: string | null;
    prompt_snippet: string;
    additional_tool_ids: string[];
    default_attachments: Attachment[];
    compatible_role_ids: string[] | null;
    is_published: boolean;
    created_by: string | null;
    created_at: string;
    updated_at: string;
}

// ── Flow Graph ────────────────────────────────

export interface FlowNodeConfig {
    can_spawn_agents?: boolean;
    max_spawn?: number;
    can_adjust_effort?: boolean;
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
    type: string;       // e.g. 'approval', 'rejection'
    field: string;      // e.g. 'approved'
    value: unknown;     // e.g. true, false
}

export interface FlowEdge {
    id: string;
    source: string;
    target: string | null;  // null = terminal
    condition: FlowEdgeCondition | null;
    edge_type?: FlowEdgeType;
    label?: string;
}

export interface FlowGraph {
    nodes: FlowNode[];
    edges: FlowEdge[];
}

// ── Flow State (runtime) ──────────────────────

export interface FlowNodeState {
    node_id: string;
    status: FlowNodeStatus;
    iteration: number;
    result: unknown | null;
    agent_ids: string[];        // agents assigned to this node (includes dynamic)
    started_at: string | null;
    completed_at: string | null;
}

export interface FlowState {
    node_states: Record<string, FlowNodeState>;
    current_iteration: number;
    started_at: string;
}

// ── Flow Templates ────────────────────────────

export interface FlowTemplateSettings {
    effort_level: EffortLevel;
    max_spawnable_agents: number;
    max_iterations: number;
    model_id?: string;
}

export interface FlowTemplate {
    id: string;
    user_id: string | null;
    name: string;
    description: string | null;
    flow_graph: FlowGraph;
    default_settings: FlowTemplateSettings;
    is_published: boolean;
    created_by: string | null;
    created_at: string;
    updated_at: string;
}

// ── Workspace (V2 extended) ───────────────────

export interface ExecutionConfig {
    vcpu: number;
    memory_gb: number;
    timeout_seconds: number;
    max_cost_per_execution_eur?: number;
    max_cost_per_swarm_eur?: number;
}

export interface SwarmWorkspaceV2 {
    id: string;
    user_id: string;
    name: string;
    mission: string;
    status: SwarmStatus;
    // V1 compat
    team_config?: Record<string, number>;
    settings?: Record<string, unknown>;
    // V2 fields
    flow_graph: FlowGraph | null;
    flow_state: FlowState | null;
    flow_template_id: string | null;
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

// ── Agent (V2 extended) ───────────────────────

export interface SwarmAgentV2 {
    id: string;
    swarm_id: string;
    // V1 compat
    role?: string;
    // V2 fields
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

// ── Messages (V2 extended) ────────────────────

export interface Attachment {
    type: 'image' | 'file';
    url: string;
    name: string;
    mime_type?: string;
}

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
    // Joined fields
    from_agent_name?: string;
    from_agent_role_name?: string;
    from_agent_role_color?: string;
    to_agent_name?: string;
    channel_name?: string;
}

// ── Tasks (V2 extended) ───────────────────────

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

// ── Channels ──────────────────────────────────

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

// ── Code Executions ───────────────────────────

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
    // Joined fields
    agent_name?: string;
}

// ── Execution Context (passed to engine) ──────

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

// ── Full State (for SSE/polling) ──────────────

export interface SwarmFullStateV2 {
    workspace: SwarmWorkspaceV2;
    agents: SwarmAgentV2[];
    tasks: SwarmTaskV2[];
    messages: SwarmMessageV2[];
    channels: CommChannel[];
    executions: CodeExecution[];
}
```

- [ ] **Step 2: Verify types compile**

```bash
cd Nexus-App && npx tsc --noEmit features/swarm/lib/types-v2.ts
```

Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add features/swarm/lib/types-v2.ts
git commit -m "feat(swarm-v2): add comprehensive V2 type definitions"
```

---

### Task 3: Database Client — V2 CRUD Operations

**Files:**
- Create: `shared/lib/db/swarm-v2-client.ts`

- [ ] **Step 1: Create the V2 database client**

This is a large file. It provides all CRUD operations for the new and extended tables. Each function uses the existing `getPool()` / `getPoolWithContext()` from `sql-client.ts`.

```typescript
import { getPool } from './sql-client';
import type {
    AgentRole, AgentSkill, FlowTemplate, FlowGraph, FlowState,
    SwarmWorkspaceV2, SwarmAgentV2, SwarmMessageV2, SwarmTaskV2,
    CommChannel, ChannelSubscription, CodeExecution,
    EffortLevel, ExecutionConfig, SwarmMessageType, SwarmMessageSeverity,
    Attachment, SwarmFullStateV2,
} from '@/features/swarm/lib/types-v2';

// ── Helper: parse JSON columns safely ─────────
function parseJson<T>(val: unknown, fallback: T): T {
    if (!val) return fallback;
    if (typeof val === 'string') {
        try { return JSON.parse(val); } catch { return fallback; }
    }
    return val as T;
}

// ══════════════════════════════════════════════
// AGENT ROLES
// ══════════════════════════════════════════════

export async function getAgentRoles(userId?: string): Promise<AgentRole[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', userId || null)
        .query(`
            SELECT * FROM swarm_agent_roles
            WHERE is_system = 1
               OR is_published = 1
               OR user_id = @userId
               OR created_by = @userId
            ORDER BY is_system DESC, name ASC
        `);
    return result.recordset.map(mapRole);
}

export async function getAgentRole(id: string): Promise<AgentRole | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input('id', id)
        .query('SELECT * FROM swarm_agent_roles WHERE id = @id');
    return result.recordset[0] ? mapRole(result.recordset[0]) : null;
}

export async function createAgentRole(role: Omit<AgentRole, 'id' | 'created_at' | 'updated_at'>): Promise<AgentRole> {
    const pool = await getPool();
    const result = await pool.request()
        .input('user_id', role.user_id)
        .input('name', role.name)
        .input('description', role.description)
        .input('system_prompt', role.system_prompt)
        .input('tool_ids', JSON.stringify(role.tool_ids))
        .input('icon_url', role.icon_url)
        .input('icon_emoji', role.icon_emoji)
        .input('color', role.color)
        .input('gradient', role.gradient)
        .input('permissions', JSON.stringify(role.permissions))
        .input('is_system', role.is_system)
        .input('is_published', role.is_published)
        .input('created_by', role.created_by)
        .query(`
            INSERT INTO swarm_agent_roles
                (user_id, name, description, system_prompt, tool_ids, icon_url, icon_emoji, color, gradient, permissions, is_system, is_published, created_by)
            OUTPUT INSERTED.*
            VALUES
                (@user_id, @name, @description, @system_prompt, @tool_ids, @icon_url, @icon_emoji, @color, @gradient, @permissions, @is_system, @is_published, @created_by)
        `);
    return mapRole(result.recordset[0]);
}

export async function updateAgentRole(id: string, updates: Partial<AgentRole>): Promise<void> {
    const pool = await getPool();
    const sets: string[] = [];
    const request = pool.request().input('id', id);

    if (updates.name !== undefined) { sets.push('name = @name'); request.input('name', updates.name); }
    if (updates.description !== undefined) { sets.push('description = @description'); request.input('description', updates.description); }
    if (updates.system_prompt !== undefined) { sets.push('system_prompt = @system_prompt'); request.input('system_prompt', updates.system_prompt); }
    if (updates.tool_ids !== undefined) { sets.push('tool_ids = @tool_ids'); request.input('tool_ids', JSON.stringify(updates.tool_ids)); }
    if (updates.icon_url !== undefined) { sets.push('icon_url = @icon_url'); request.input('icon_url', updates.icon_url); }
    if (updates.icon_emoji !== undefined) { sets.push('icon_emoji = @icon_emoji'); request.input('icon_emoji', updates.icon_emoji); }
    if (updates.color !== undefined) { sets.push('color = @color'); request.input('color', updates.color); }
    if (updates.gradient !== undefined) { sets.push('gradient = @gradient'); request.input('gradient', updates.gradient); }
    if (updates.permissions !== undefined) { sets.push('permissions = @permissions'); request.input('permissions', JSON.stringify(updates.permissions)); }
    if (updates.is_published !== undefined) { sets.push('is_published = @is_published'); request.input('is_published', updates.is_published); }

    if (sets.length === 0) return;
    sets.push('updated_at = GETUTCDATE()');

    await request.query(`UPDATE swarm_agent_roles SET ${sets.join(', ')} WHERE id = @id AND is_system = 0`);
}

export async function deleteAgentRole(id: string): Promise<void> {
    const pool = await getPool();
    await pool.request().input('id', id)
        .query('DELETE FROM swarm_agent_roles WHERE id = @id AND is_system = 0');
}

function mapRole(row: any): AgentRole {
    return {
        ...row,
        tool_ids: parseJson(row.tool_ids, []),
        permissions: parseJson(row.permissions, {
            can_spawn_agents: false, can_adjust_effort: false,
            can_create_channels: false, can_reset_context: false,
        }),
        is_system: !!row.is_system,
        is_published: !!row.is_published,
    };
}

// ══════════════════════════════════════════════
// AGENT SKILLS
// ══════════════════════════════════════════════

export async function getAgentSkills(userId?: string): Promise<AgentSkill[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', userId || null)
        .query(`
            SELECT * FROM swarm_agent_skills
            WHERE is_published = 1
               OR user_id = @userId
               OR created_by = @userId
            ORDER BY category ASC, name ASC
        `);
    return result.recordset.map(mapSkill);
}

export async function getAgentSkill(id: string): Promise<AgentSkill | null> {
    const pool = await getPool();
    const result = await pool.request().input('id', id)
        .query('SELECT * FROM swarm_agent_skills WHERE id = @id');
    return result.recordset[0] ? mapSkill(result.recordset[0]) : null;
}

export async function createAgentSkill(skill: Omit<AgentSkill, 'id' | 'created_at' | 'updated_at'>): Promise<AgentSkill> {
    const pool = await getPool();
    const result = await pool.request()
        .input('user_id', skill.user_id)
        .input('name', skill.name)
        .input('description', skill.description)
        .input('category', skill.category)
        .input('prompt_snippet', skill.prompt_snippet)
        .input('additional_tool_ids', JSON.stringify(skill.additional_tool_ids))
        .input('default_attachments', JSON.stringify(skill.default_attachments))
        .input('compatible_role_ids', skill.compatible_role_ids ? JSON.stringify(skill.compatible_role_ids) : null)
        .input('is_published', skill.is_published)
        .input('created_by', skill.created_by)
        .query(`
            INSERT INTO swarm_agent_skills
                (user_id, name, description, category, prompt_snippet, additional_tool_ids, default_attachments, compatible_role_ids, is_published, created_by)
            OUTPUT INSERTED.*
            VALUES
                (@user_id, @name, @description, @category, @prompt_snippet, @additional_tool_ids, @default_attachments, @compatible_role_ids, @is_published, @created_by)
        `);
    return mapSkill(result.recordset[0]);
}

export async function updateAgentSkill(id: string, updates: Partial<AgentSkill>): Promise<void> {
    const pool = await getPool();
    const sets: string[] = [];
    const request = pool.request().input('id', id);

    if (updates.name !== undefined) { sets.push('name = @name'); request.input('name', updates.name); }
    if (updates.description !== undefined) { sets.push('description = @description'); request.input('description', updates.description); }
    if (updates.category !== undefined) { sets.push('category = @category'); request.input('category', updates.category); }
    if (updates.prompt_snippet !== undefined) { sets.push('prompt_snippet = @prompt_snippet'); request.input('prompt_snippet', updates.prompt_snippet); }
    if (updates.additional_tool_ids !== undefined) { sets.push('additional_tool_ids = @tool_ids'); request.input('tool_ids', JSON.stringify(updates.additional_tool_ids)); }
    if (updates.default_attachments !== undefined) { sets.push('default_attachments = @attachments'); request.input('attachments', JSON.stringify(updates.default_attachments)); }
    if (updates.compatible_role_ids !== undefined) { sets.push('compatible_role_ids = @compat'); request.input('compat', updates.compatible_role_ids ? JSON.stringify(updates.compatible_role_ids) : null); }
    if (updates.is_published !== undefined) { sets.push('is_published = @is_published'); request.input('is_published', updates.is_published); }

    if (sets.length === 0) return;
    sets.push('updated_at = GETUTCDATE()');

    await request.query(`UPDATE swarm_agent_skills SET ${sets.join(', ')} WHERE id = @id`);
}

export async function deleteAgentSkill(id: string): Promise<void> {
    const pool = await getPool();
    await pool.request().input('id', id).query('DELETE FROM swarm_agent_skills WHERE id = @id');
}

function mapSkill(row: any): AgentSkill {
    return {
        ...row,
        additional_tool_ids: parseJson(row.additional_tool_ids, []),
        default_attachments: parseJson(row.default_attachments, []),
        compatible_role_ids: parseJson(row.compatible_role_ids, null),
        is_published: !!row.is_published,
    };
}

// ══════════════════════════════════════════════
// FLOW TEMPLATES
// ══════════════════════════════════════════════

export async function getFlowTemplates(userId?: string): Promise<FlowTemplate[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', userId || null)
        .query(`
            SELECT * FROM swarm_flow_templates
            WHERE is_published = 1 OR user_id = @userId OR created_by = @userId
            ORDER BY name ASC
        `);
    return result.recordset.map(mapFlowTemplate);
}

export async function createFlowTemplate(tpl: Omit<FlowTemplate, 'id' | 'created_at' | 'updated_at'>): Promise<FlowTemplate> {
    const pool = await getPool();
    const result = await pool.request()
        .input('user_id', tpl.user_id)
        .input('name', tpl.name)
        .input('description', tpl.description)
        .input('flow_graph', JSON.stringify(tpl.flow_graph))
        .input('default_settings', JSON.stringify(tpl.default_settings))
        .input('is_published', tpl.is_published)
        .input('created_by', tpl.created_by)
        .query(`
            INSERT INTO swarm_flow_templates
                (user_id, name, description, flow_graph, default_settings, is_published, created_by)
            OUTPUT INSERTED.*
            VALUES (@user_id, @name, @description, @flow_graph, @default_settings, @is_published, @created_by)
        `);
    return mapFlowTemplate(result.recordset[0]);
}

export async function deleteFlowTemplate(id: string): Promise<void> {
    const pool = await getPool();
    await pool.request().input('id', id).query('DELETE FROM swarm_flow_templates WHERE id = @id');
}

function mapFlowTemplate(row: any): FlowTemplate {
    return {
        ...row,
        flow_graph: parseJson(row.flow_graph, { nodes: [], edges: [] }),
        default_settings: parseJson(row.default_settings, {}),
        is_published: !!row.is_published,
    };
}

// ══════════════════════════════════════════════
// COMM CHANNELS
// ══════════════════════════════════════════════

export async function getChannels(swarmId: string): Promise<CommChannel[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('swarmId', swarmId)
        .query(`
            SELECT c.*, (SELECT COUNT(*) FROM swarm_channel_subscriptions WHERE channel_id = c.id) as subscriber_count
            FROM swarm_comm_channels c
            WHERE c.swarm_id = @swarmId
            ORDER BY c.created_at ASC
        `);
    return result.recordset;
}

export async function createChannel(swarmId: string, name: string, description: string | null, agentId: string | null): Promise<CommChannel> {
    const pool = await getPool();
    const result = await pool.request()
        .input('swarmId', swarmId)
        .input('name', name)
        .input('description', description)
        .input('agentId', agentId)
        .query(`
            INSERT INTO swarm_comm_channels (swarm_id, name, description, created_by_agent_id)
            OUTPUT INSERTED.*
            VALUES (@swarmId, @name, @description, @agentId)
        `);
    return result.recordset[0];
}

export async function subscribeChannel(channelId: string, agentId: string): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('channelId', channelId)
        .input('agentId', agentId)
        .query(`
            IF NOT EXISTS (SELECT 1 FROM swarm_channel_subscriptions WHERE channel_id = @channelId AND agent_id = @agentId)
            INSERT INTO swarm_channel_subscriptions (channel_id, agent_id) VALUES (@channelId, @agentId)
        `);
}

export async function getChannelMessages(channelId: string): Promise<SwarmMessageV2[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('channelId', channelId)
        .query(`
            SELECT m.*,
                   fa.agent_name as from_agent_name,
                   fr.name as from_agent_role_name,
                   fr.color as from_agent_role_color,
                   ta.agent_name as to_agent_name,
                   ch.name as channel_name
            FROM swarm_messages m
            LEFT JOIN swarm_agents fa ON m.from_agent_id = fa.id
            LEFT JOIN swarm_agent_roles fr ON fa.role_id = fr.id
            LEFT JOIN swarm_agents ta ON m.to_agent_id = ta.id
            LEFT JOIN swarm_comm_channels ch ON m.channel_id = ch.id
            WHERE m.channel_id = @channelId
            ORDER BY m.created_at ASC
        `);
    return result.recordset.map(mapMessageV2);
}

// ══════════════════════════════════════════════
// CODE EXECUTIONS
// ══════════════════════════════════════════════

export async function createCodeExecution(exec: Omit<CodeExecution, 'id' | 'created_at'>): Promise<CodeExecution> {
    const pool = await getPool();
    const result = await pool.request()
        .input('swarm_id', exec.swarm_id)
        .input('agent_id', exec.agent_id)
        .input('task_id', exec.task_id)
        .input('language', exec.language)
        .input('source_code', exec.source_code)
        .input('input_files', exec.input_files ? JSON.stringify(exec.input_files) : null)
        .input('stdout', exec.stdout)
        .input('stderr', exec.stderr)
        .input('exit_code', exec.exit_code)
        .input('output_files', exec.output_files ? JSON.stringify(exec.output_files) : null)
        .input('runtime_ms', exec.runtime_ms)
        .input('resource_config', exec.resource_config ? JSON.stringify(exec.resource_config) : null)
        .input('estimated_cost_eur', exec.estimated_cost_eur)
        .query(`
            INSERT INTO swarm_code_executions
                (swarm_id, agent_id, task_id, language, source_code, input_files, stdout, stderr, exit_code, output_files, runtime_ms, resource_config, estimated_cost_eur)
            OUTPUT INSERTED.*
            VALUES
                (@swarm_id, @agent_id, @task_id, @language, @source_code, @input_files, @stdout, @stderr, @exit_code, @output_files, @runtime_ms, @resource_config, @estimated_cost_eur)
        `);
    return mapCodeExecution(result.recordset[0]);
}

export async function getCodeExecution(id: string): Promise<CodeExecution | null> {
    const pool = await getPool();
    const result = await pool.request().input('id', id)
        .query(`
            SELECT e.*, a.agent_name
            FROM swarm_code_executions e
            LEFT JOIN swarm_agents a ON e.agent_id = a.id
            WHERE e.id = @id
        `);
    return result.recordset[0] ? mapCodeExecution(result.recordset[0]) : null;
}

export async function getCodeExecutions(swarmId: string, filters?: { agent_id?: string; task_id?: string; language?: string }): Promise<CodeExecution[]> {
    const pool = await getPool();
    const request = pool.request().input('swarmId', swarmId);
    let where = 'e.swarm_id = @swarmId';
    if (filters?.agent_id) { where += ' AND e.agent_id = @agentId'; request.input('agentId', filters.agent_id); }
    if (filters?.task_id) { where += ' AND e.task_id = @taskId'; request.input('taskId', filters.task_id); }
    if (filters?.language) { where += ' AND e.language = @language'; request.input('language', filters.language); }

    const result = await request.query(`
        SELECT e.*, a.agent_name
        FROM swarm_code_executions e
        LEFT JOIN swarm_agents a ON e.agent_id = a.id
        WHERE ${where}
        ORDER BY e.created_at DESC
    `);
    return result.recordset.map(mapCodeExecution);
}

function mapCodeExecution(row: any): CodeExecution {
    return {
        ...row,
        input_files: parseJson(row.input_files, null),
        output_files: parseJson(row.output_files, null),
        resource_config: parseJson(row.resource_config, null),
    };
}

// ══════════════════════════════════════════════
// V2 WORKSPACE OPERATIONS
// ══════════════════════════════════════════════

export async function createSwarmWorkspaceV2(params: {
    userId: string;
    name: string;
    mission: string;
    flowGraph: FlowGraph;
    flowTemplateId?: string;
    effortLevel: EffortLevel;
    maxSpawnableAgents: number;
    maxIterations: number;
    executionConfig?: ExecutionConfig;
    gitRepoPath?: string;
    modelId?: string;
}): Promise<SwarmWorkspaceV2> {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', params.userId)
        .input('name', params.name)
        .input('mission', params.mission)
        .input('flowGraph', JSON.stringify(params.flowGraph))
        .input('flowTemplateId', params.flowTemplateId || null)
        .input('effortLevel', params.effortLevel)
        .input('maxSpawnableAgents', params.maxSpawnableAgents)
        .input('maxIterations', params.maxIterations)
        .input('executionConfig', params.executionConfig ? JSON.stringify(params.executionConfig) : null)
        .input('gitRepoPath', params.gitRepoPath || null)
        .input('settings', JSON.stringify({ modelId: params.modelId || 'gpt-4o' }))
        .query(`
            INSERT INTO swarm_workspaces
                (user_id, name, mission, status, team_config, settings, flow_graph, flow_template_id, effort_level, max_spawnable_agents, max_iterations, execution_config)
            OUTPUT INSERTED.*
            VALUES
                (@userId, @name, @mission, 'setup', '{}', @settings, @flowGraph, @flowTemplateId, @effortLevel, @maxSpawnableAgents, @maxIterations, @executionConfig)
        `);
    return mapWorkspaceV2(result.recordset[0]);
}

export async function updateFlowState(swarmId: string, flowState: FlowState): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('id', swarmId)
        .input('flowState', JSON.stringify(flowState))
        .input('iteration', flowState.current_iteration)
        .query(`
            UPDATE swarm_workspaces
            SET flow_state = @flowState, current_iteration = @iteration, updated_at = GETUTCDATE()
            WHERE id = @id
        `);
}

export async function updateSwarmCost(swarmId: string, additionalCost: number): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('id', swarmId)
        .input('cost', additionalCost)
        .query('UPDATE swarm_workspaces SET total_execution_cost_eur = total_execution_cost_eur + @cost WHERE id = @id');
}

export async function getSwarmFullStateV2(swarmId: string): Promise<SwarmFullStateV2 | null> {
    const pool = await getPool();

    const wsResult = await pool.request().input('id', swarmId)
        .query('SELECT * FROM swarm_workspaces WHERE id = @id');
    if (!wsResult.recordset[0]) return null;

    const [agentsResult, tasksResult, messagesResult, channelsResult, execResult] = await Promise.all([
        pool.request().input('swarmId', swarmId).query(`
            SELECT a.*, r.name as role_name, r.color as role_color, r.gradient as role_gradient, r.icon_emoji as role_icon_emoji, r.icon_url as role_icon_url
            FROM swarm_agents a
            LEFT JOIN swarm_agent_roles r ON a.role_id = r.id
            WHERE a.swarm_id = @swarmId
            ORDER BY a.agent_index ASC
        `),
        pool.request().input('swarmId', swarmId).query('SELECT * FROM swarm_tasks WHERE swarm_id = @swarmId ORDER BY created_at ASC'),
        pool.request().input('swarmId', swarmId).query(`
            SELECT m.*,
                   fa.agent_name as from_agent_name,
                   fr.name as from_agent_role_name,
                   fr.color as from_agent_role_color,
                   ta.agent_name as to_agent_name,
                   ch.name as channel_name
            FROM swarm_messages m
            LEFT JOIN swarm_agents fa ON m.from_agent_id = fa.id
            LEFT JOIN swarm_agent_roles fr ON fa.role_id = fr.id
            LEFT JOIN swarm_agents ta ON m.to_agent_id = ta.id
            LEFT JOIN swarm_comm_channels ch ON m.channel_id = ch.id
            WHERE m.swarm_id = @swarmId
            ORDER BY m.created_at ASC
        `),
        pool.request().input('swarmId', swarmId).query(`
            SELECT c.*, (SELECT COUNT(*) FROM swarm_channel_subscriptions WHERE channel_id = c.id) as subscriber_count
            FROM swarm_comm_channels c WHERE c.swarm_id = @swarmId ORDER BY c.created_at ASC
        `),
        pool.request().input('swarmId', swarmId).query(`
            SELECT e.*, a.agent_name FROM swarm_code_executions e
            LEFT JOIN swarm_agents a ON e.agent_id = a.id
            WHERE e.swarm_id = @swarmId ORDER BY e.created_at DESC
        `),
    ]);

    return {
        workspace: mapWorkspaceV2(wsResult.recordset[0]),
        agents: agentsResult.recordset.map(mapAgentV2),
        tasks: tasksResult.recordset.map(mapTaskV2),
        messages: messagesResult.recordset.map(mapMessageV2),
        channels: channelsResult.recordset,
        executions: execResult.recordset.map(mapCodeExecution),
    };
}

// ── V2 Agent Creation ─────────────────────────

export async function createSwarmAgentV2(params: {
    swarmId: string;
    roleId: string;
    agentName: string;
    agentIndex: number;
    skillIds?: string[];
    effortLevel?: EffortLevel;
    flowNodeId?: string;
    spawnedByAgentId?: string;
    isDynamic?: boolean;
}): Promise<SwarmAgentV2> {
    const pool = await getPool();
    const result = await pool.request()
        .input('swarmId', params.swarmId)
        .input('roleId', params.roleId)
        .input('agentName', params.agentName)
        .input('agentIndex', params.agentIndex)
        .input('skillIds', JSON.stringify(params.skillIds || []))
        .input('effortLevel', params.effortLevel || 'standard')
        .input('flowNodeId', params.flowNodeId || null)
        .input('spawnedBy', params.spawnedByAgentId || null)
        .input('isDynamic', params.isDynamic ? 1 : 0)
        .query(`
            INSERT INTO swarm_agents
                (swarm_id, role, role_id, agent_name, agent_index, status, assigned_files, skill_ids, effort_level, flow_node_id, spawned_by_agent_id, is_dynamic, message_count, runtime_seconds)
            OUTPUT INSERTED.*
            VALUES
                (@swarmId, '', @roleId, @agentName, @agentIndex, 'idle', '[]', @skillIds, @effortLevel, @flowNodeId, @spawnedBy, @isDynamic, 0, 0)
        `);
    return mapAgentV2(result.recordset[0]);
}

// ── V2 Message Creation ───────────────────────

export async function addSwarmMessageV2(
    swarmId: string,
    fromAgentId: string | null,
    toAgentId: string | null,
    severity: SwarmMessageSeverity,
    content: string,
    options?: { channelId?: string; messageType?: SwarmMessageType; attachments?: Attachment[] }
): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('swarmId', swarmId)
        .input('fromAgentId', fromAgentId)
        .input('toAgentId', toAgentId)
        .input('severity', severity)
        .input('content', content)
        .input('channelId', options?.channelId || null)
        .input('messageType', options?.messageType || (toAgentId ? 'direct' : 'broadcast'))
        .input('attachments', options?.attachments ? JSON.stringify(options.attachments) : null)
        .query(`
            INSERT INTO swarm_messages
                (swarm_id, from_agent_id, to_agent_id, severity, content, channel_id, message_type, attachments)
            VALUES
                (@swarmId, @fromAgentId, @toAgentId, @severity, @content, @channelId, @messageType, @attachments)
        `);
}

// ── Mappers ───────────────────────────────────

function mapWorkspaceV2(row: any): SwarmWorkspaceV2 {
    return {
        ...row,
        team_config: parseJson(row.team_config, {}),
        settings: parseJson(row.settings, {}),
        flow_graph: parseJson(row.flow_graph, null),
        flow_state: parseJson(row.flow_state, null),
        execution_config: parseJson(row.execution_config, null),
        total_execution_cost_eur: parseFloat(row.total_execution_cost_eur) || 0,
    };
}

function mapAgentV2(row: any): SwarmAgentV2 {
    return {
        ...row,
        assigned_files: parseJson(row.assigned_files, []),
        skill_ids: parseJson(row.skill_ids, []),
        is_dynamic: !!row.is_dynamic,
    };
}

function mapTaskV2(row: any): SwarmTaskV2 {
    return {
        ...row,
        file_ownership: parseJson(row.file_ownership, []),
        dependencies: parseJson(row.dependencies, []),
    };
}

function mapMessageV2(row: any): SwarmMessageV2 {
    return {
        ...row,
        attachments: parseJson(row.attachments, null),
        message_type: row.message_type || 'broadcast',
    };
}
```

- [ ] **Step 2: Verify the file compiles**

```bash
cd Nexus-App && npx tsc --noEmit shared/lib/db/swarm-v2-client.ts
```

Expected: No type errors.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/db/swarm-v2-client.ts
git commit -m "feat(swarm-v2): add V2 database client with CRUD for roles, skills, templates, channels, executions"
```

---

### Task 4: Graph Execution Engine — Core

**Files:**
- Create: `features/swarm/lib/graph-engine.ts`

- [ ] **Step 1: Create the graph execution engine**

```typescript
import pLimit from 'p-limit';
import {
    getSwarmFullStateV2,
    updateFlowState,
    addSwarmMessageV2,
    createSwarmAgentV2,
} from '@/shared/lib/db/swarm-v2-client';
import {
    updateSwarmStatus,
    updateSwarmAgent,
    getSwarmWorkspace,
} from '@/shared/lib/db/swarm-client';
import type {
    SwarmExecutionContextV2,
    FlowGraph, FlowState, FlowNodeState, FlowNode, FlowEdge,
    FlowNodeStatus, SwarmAgentV2, AgentRole,
} from './types-v2';
import { runAgentNode } from './agent-executor';

const DEFAULT_CONCURRENCY = 3;

/**
 * V2 Graph Execution Engine.
 * Walks a flow graph, executing agent nodes in topological order
 * with support for parallel execution, loops, and dynamic spawning.
 */
export async function runSwarmV2(ctx: SwarmExecutionContextV2): Promise<void> {
    const startTime = Date.now();
    const maxRuntimeMs = 60 * 60 * 1000; // 1 hour hard cap

    const checkTimeout = () => {
        if (Date.now() - startTime > maxRuntimeMs) {
            throw new Error('Swarm exceeded maximum runtime of 60 minutes');
        }
    };

    try {
        await updateSwarmStatus(ctx.swarmId, 'running', { started_at: new Date() });
        await addSwarmMessageV2(ctx.swarmId, null, null, 'info', `Swarm started. Mission: "${ctx.mission}"`);

        // Initialize flow state if not already set
        if (!ctx.flowState || !ctx.flowState.node_states || Object.keys(ctx.flowState.node_states).length === 0) {
            ctx.flowState = initializeFlowState(ctx.flowGraph);
            await updateFlowState(ctx.swarmId, ctx.flowState);
        }

        // Create agents for each flow node (if not already created)
        if (ctx.agents.length === 0) {
            ctx.agents = await createAgentsFromFlow(ctx);
        }

        // Main execution loop
        const limit = pLimit(DEFAULT_CONCURRENCY);
        let stallCount = 0;
        const maxStalls = 100;

        while (stallCount < maxStalls) {
            if (await isSwarmPaused(ctx.swarmId)) return;
            checkTimeout();

            // Refresh flow state from DB
            const state = await getSwarmFullStateV2(ctx.swarmId);
            if (!state) throw new Error('Workspace not found');
            ctx.flowState = state.workspace.flow_state || ctx.flowState;
            ctx.agents = state.agents;

            // Find ready nodes
            const readyNodeIds = findReadyNodes(ctx.flowGraph, ctx.flowState);

            if (readyNodeIds.length === 0) {
                // Check if everything is done
                const allDone = Object.values(ctx.flowState.node_states).every(
                    ns => ns.status === 'completed' || ns.status === 'failed'
                );
                if (allDone) break;

                // Check for active nodes
                const hasRunning = Object.values(ctx.flowState.node_states).some(
                    ns => ns.status === 'running'
                );
                if (!hasRunning) {
                    // Deadlock — force-complete pending nodes
                    await addSwarmMessageV2(ctx.swarmId, null, null, 'warn', 'Deadlock detected. Force-completing pending nodes.');
                    for (const [nodeId, ns] of Object.entries(ctx.flowState.node_states)) {
                        if (ns.status === 'pending' || ns.status === 'ready') {
                            ctx.flowState.node_states[nodeId] = { ...ns, status: 'completed' };
                        }
                    }
                    await updateFlowState(ctx.swarmId, ctx.flowState);
                    break;
                }

                await sleep(2000);
                stallCount++;
                continue;
            }

            stallCount = 0;

            // Execute ready nodes in parallel
            const executions = readyNodeIds.map(nodeId => {
                return limit(async () => {
                    const node = ctx.flowGraph.nodes.find(n => n.id === nodeId);
                    if (!node) return;

                    // Mark as running
                    ctx.flowState.node_states[nodeId] = {
                        ...ctx.flowState.node_states[nodeId],
                        status: 'running' as FlowNodeStatus,
                        started_at: new Date().toISOString(),
                    };
                    await updateFlowState(ctx.swarmId, ctx.flowState);

                    try {
                        // Find agents for this node
                        const nodeAgents = ctx.agents.filter(a => a.flow_node_id === nodeId);
                        if (nodeAgents.length === 0) {
                            throw new Error(`No agents assigned to node ${nodeId}`);
                        }

                        // Execute the agent(s) for this node
                        const result = await runAgentNode(ctx, node, nodeAgents);

                        // Mark as completed
                        ctx.flowState.node_states[nodeId] = {
                            ...ctx.flowState.node_states[nodeId],
                            status: 'completed',
                            result,
                            completed_at: new Date().toISOString(),
                        };

                        // Process outgoing edges
                        await processCompletedNode(ctx, nodeId, result);

                    } catch (error: any) {
                        ctx.flowState.node_states[nodeId] = {
                            ...ctx.flowState.node_states[nodeId],
                            status: 'failed',
                            result: { error: error?.message },
                            completed_at: new Date().toISOString(),
                        };
                        await addSwarmMessageV2(ctx.swarmId, null, null, 'err', `Node ${node.label} failed: ${error?.message}`);
                    }

                    await updateFlowState(ctx.swarmId, ctx.flowState);
                });
            });

            await Promise.all(executions);
        }

        // Finalize
        const runtimeSeconds = Math.floor((Date.now() - startTime) / 1000);
        await updateSwarmStatus(ctx.swarmId, 'completed', {
            result_summary: 'Swarm V2 completed.',
            finished_at: new Date(),
        });
        await addSwarmMessageV2(ctx.swarmId, null, null, 'done',
            `Swarm completed in ${formatRuntime(runtimeSeconds)}.`
        );

    } catch (error: any) {
        console.error(`[Swarm V2 ${ctx.swarmId}] Fatal error:`, error);
        await updateSwarmStatus(ctx.swarmId, 'failed', {
            result_summary: `Error: ${error?.message}`,
            finished_at: new Date(),
        });
        await addSwarmMessageV2(ctx.swarmId, null, null, 'err', `Swarm failed: ${error?.message}`);
    }
}

// ── Flow State Initialization ─────────────────

function initializeFlowState(graph: FlowGraph): FlowState {
    const nodeStates: Record<string, FlowNodeState> = {};

    for (const node of graph.nodes) {
        const hasIncoming = graph.edges.some(
            e => e.target === node.id && e.edge_type !== 'loop'
        );
        nodeStates[node.id] = {
            node_id: node.id,
            status: hasIncoming ? 'pending' : 'ready',
            iteration: 0,
            result: null,
            agent_ids: [],
            started_at: null,
            completed_at: null,
        };
    }

    return {
        node_states: nodeStates,
        current_iteration: 0,
        started_at: new Date().toISOString(),
    };
}

// ── Find Ready Nodes ──────────────────────────

function findReadyNodes(graph: FlowGraph, state: FlowState): string[] {
    return Object.entries(state.node_states)
        .filter(([_, ns]) => ns.status === 'ready')
        .map(([nodeId]) => nodeId);
}

// ── Process Completed Node (edge evaluation) ──

async function processCompletedNode(
    ctx: SwarmExecutionContextV2,
    nodeId: string,
    result: unknown
): Promise<void> {
    const outgoingEdges = ctx.flowGraph.edges.filter(e => e.source === nodeId);

    for (const edge of outgoingEdges) {
        // Terminal edge — no target
        if (!edge.target) continue;

        const targetState = ctx.flowState.node_states[edge.target];
        if (!targetState) continue;

        // Evaluate condition
        if (edge.condition) {
            const fieldValue = (result as any)?.[edge.condition.field];
            if (fieldValue !== edge.condition.value) continue;
        }

        // Loop edge — check iteration limit
        if (edge.edge_type === 'loop') {
            const sourceNode = ctx.flowGraph.nodes.find(n => n.id === nodeId);
            const maxIter = sourceNode?.config.max_iterations || ctx.maxIterations;

            ctx.flowState.current_iteration++;

            if (ctx.flowState.current_iteration >= maxIter) {
                await addSwarmMessageV2(ctx.swarmId, null, null, 'warn',
                    `Max iterations (${maxIter}) reached. Force-approving.`
                );
                continue;
            }

            await addSwarmMessageV2(ctx.swarmId, null, null, 'info',
                `Loop iteration ${ctx.flowState.current_iteration}/${maxIter}. Re-running from ${ctx.flowGraph.nodes.find(n => n.id === edge.target)?.label || edge.target}.`
            );

            // Reset target and all downstream nodes for new iteration
            resetNodeChain(ctx.flowGraph, ctx.flowState, edge.target);
        }

        // Activate target node
        ctx.flowState.node_states[edge.target] = {
            ...targetState,
            status: 'ready',
            result: null,
            started_at: null,
            completed_at: null,
        };
    }
}

// ── Reset Node Chain (for loops) ──────────────

function resetNodeChain(graph: FlowGraph, state: FlowState, startNodeId: string): void {
    const visited = new Set<string>();
    const queue = [startNodeId];

    while (queue.length > 0) {
        const nodeId = queue.shift()!;
        if (visited.has(nodeId)) continue;
        visited.add(nodeId);

        const ns = state.node_states[nodeId];
        if (ns && ns.status !== 'ready') {
            state.node_states[nodeId] = {
                ...ns,
                status: 'pending',
                result: null,
                started_at: null,
                completed_at: null,
                iteration: ns.iteration + 1,
            };
        }

        // Follow non-loop outgoing edges
        for (const edge of graph.edges) {
            if (edge.source === nodeId && edge.target && edge.edge_type !== 'loop') {
                queue.push(edge.target);
            }
        }
    }

    // Mark the start node as ready
    if (state.node_states[startNodeId]) {
        state.node_states[startNodeId].status = 'ready';
    }
}

// ── Create Agents from Flow ───────────────────

async function createAgentsFromFlow(ctx: SwarmExecutionContextV2): Promise<SwarmAgentV2[]> {
    const agents: SwarmAgentV2[] = [];
    let agentIndex = 0;

    for (const node of ctx.flowGraph.nodes) {
        const role = ctx.roles.find(r => r.id === node.role_id);
        if (!role) {
            await addSwarmMessageV2(ctx.swarmId, null, null, 'warn', `Role not found for node ${node.label}. Skipping.`);
            continue;
        }

        if (node.type === 'dynamic_pool') {
            // Dynamic pools start empty — agents are spawned at runtime
            continue;
        }

        const agent = await createSwarmAgentV2({
            swarmId: ctx.swarmId,
            roleId: node.role_id,
            agentName: node.label || `${role.name}-${agentIndex}`,
            agentIndex,
            skillIds: node.skill_ids,
            effortLevel: node.config.effort_level || ctx.effortLevel,
            flowNodeId: node.id,
        });

        ctx.flowState.node_states[node.id] = {
            ...ctx.flowState.node_states[node.id],
            agent_ids: [agent.id],
        };

        agents.push(agent);
        agentIndex++;
    }

    await updateFlowState(ctx.swarmId, ctx.flowState);
    return agents;
}

// ── Helpers ───────────────────────────────────

async function isSwarmPaused(swarmId: string): Promise<boolean> {
    const ws = await getSwarmWorkspace(swarmId);
    return ws?.status === 'paused';
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function formatRuntime(seconds: number): string {
    if (seconds < 60) return `${seconds}s`;
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}m ${s}s`;
}
```

- [ ] **Step 2: Verify compilation**

```bash
cd Nexus-App && npx tsc --noEmit features/swarm/lib/graph-engine.ts
```

Expected: May show error for missing `agent-executor.ts` — that's created in the next task.

- [ ] **Step 3: Commit**

```bash
git add features/swarm/lib/graph-engine.ts
git commit -m "feat(swarm-v2): add graph execution engine with node lifecycle, loop handling, and dynamic spawning"
```

---

### Task 5: Agent Executor — Node Execution Logic

**Files:**
- Create: `features/swarm/lib/agent-executor.ts`

- [ ] **Step 1: Create the agent executor**

This module handles the actual execution of a single agent node — constructing the system prompt from role + skills, assembling tools, calling the LLM, and handling A2A message injection.

```typescript
import { generateCompletionWithTools } from '@/shared/lib/ai/ai-service';
import { DEFAULT_AGENT_MODEL } from '@/shared/config/defaults';
import {
    updateSwarmAgent,
    updateSwarmTask,
} from '@/shared/lib/db/swarm-client';
import {
    addSwarmMessageV2,
    getAgentRole,
    getAgentSkill,
} from '@/shared/lib/db/swarm-v2-client';
import { buildToolsForAgent } from './tool-registry';
import type {
    SwarmExecutionContextV2, FlowNode, SwarmAgentV2, AgentRole, AgentSkill,
    EffortLevel,
} from './types-v2';

const EFFORT_MAX_STEPS: Record<EffortLevel, number> = {
    quick: 5,
    standard: 15,
    thorough: 25,
    max: 50,
};

/**
 * Execute all agents assigned to a flow node.
 * For regular agent nodes: runs 1 agent.
 * For dynamic pool nodes: runs multiple agents in parallel.
 * Returns the aggregated result.
 */
export async function runAgentNode(
    ctx: SwarmExecutionContextV2,
    node: FlowNode,
    agents: SwarmAgentV2[]
): Promise<unknown> {
    if (agents.length === 1) {
        return runSingleAgent(ctx, node, agents[0]);
    }

    // Multiple agents (dynamic pool) — run in parallel
    const results = await Promise.all(
        agents.map(agent => runSingleAgent(ctx, node, agent))
    );

    return {
        aggregated: true,
        agent_results: results,
        summary: results.map((r: any) => r?.summary || r?.text || '').join('\n\n---\n\n'),
    };
}

async function runSingleAgent(
    ctx: SwarmExecutionContextV2,
    node: FlowNode,
    agent: SwarmAgentV2
): Promise<unknown> {
    const startTime = Date.now();

    // Resolve role
    const role = ctx.roles.find(r => r.id === agent.role_id)
        || await getAgentRole(agent.role_id);
    if (!role) throw new Error(`Role not found: ${agent.role_id}`);

    // Resolve skills
    const skills: AgentSkill[] = [];
    for (const skillId of agent.skill_ids) {
        const skill = ctx.skills.find(s => s.id === skillId)
            || await getAgentSkill(skillId);
        if (skill) skills.push(skill);
    }

    // Build system prompt
    const systemPrompt = buildSystemPrompt(ctx, role, skills, agent);

    // Build tools
    const tools = buildToolsForAgent(ctx, agent, role, node);

    // Build user prompt (mission + context)
    const userPrompt = buildUserPrompt(ctx, node, agent);

    // Determine max steps from effort level
    const effortLevel = agent.effort_level || ctx.effortLevel;
    const maxSteps = EFFORT_MAX_STEPS[effortLevel] || 15;
    const modelId = (ctx as any).modelId || DEFAULT_AGENT_MODEL;

    await updateSwarmAgent(agent.id, {
        status: 'running',
        current_task: `Executing: ${node.label}`,
        last_activity: new Date().toISOString(),
    });

    await addSwarmMessageV2(ctx.swarmId, agent.id, null, 'info',
        `Starting execution: ${node.label}`
    );

    try {
        // Build messages array — include context summary if available
        const messages: { role: 'user' | 'assistant'; content: string }[] = [];

        if (agent.context_summary) {
            messages.push({
                role: 'user',
                content: `[PREVIOUS CONTEXT SUMMARY]\n${agent.context_summary}\n[END SUMMARY]`,
            });
            messages.push({
                role: 'assistant',
                content: 'Understood. I have the context from my previous work. Continuing.',
            });
        }

        messages.push({ role: 'user', content: userPrompt });

        const result = await generateCompletionWithTools(
            modelId,
            messages,
            systemPrompt,
            tools,
            {
                maxSteps,
                onStepFinish: async (step) => {
                    const toolNames = (step as any).toolCalls?.map((tc: any) => tc.toolName) || [];
                    if (toolNames.length > 0) {
                        await updateSwarmAgent(agent.id, {
                            current_task: `${node.label} — ${toolNames.join(', ')}`,
                            last_activity: new Date().toISOString(),
                        });
                    }
                },
            },
        );

        const runtimeSeconds = Math.floor((Date.now() - startTime) / 1000);

        await updateSwarmAgent(agent.id, {
            status: 'done',
            current_task: null,
            last_output: `Done (${result.steps} steps, ${result.toolCalls.length} tools)`,
            runtime_seconds: (agent.runtime_seconds || 0) + runtimeSeconds,
            last_activity: new Date().toISOString(),
        });

        await addSwarmMessageV2(ctx.swarmId, agent.id, null, 'done',
            `${node.label} completed. ${result.toolCalls.length} tool calls.`
        );

        // Parse structured result if agent is a supervisor
        if (node.config.is_supervisor) {
            return parseSupervisorResult(result.text);
        }

        return { text: result.text, steps: result.steps, toolCalls: result.toolCalls };

    } catch (error: any) {
        const runtimeSeconds = Math.floor((Date.now() - startTime) / 1000);

        await updateSwarmAgent(agent.id, {
            status: 'error',
            last_output: `Error: ${error?.message}`,
            runtime_seconds: (agent.runtime_seconds || 0) + runtimeSeconds,
            last_activity: new Date().toISOString(),
        });

        await addSwarmMessageV2(ctx.swarmId, agent.id, null, 'err',
            `${node.label} failed: ${error?.message}`
        );

        throw error;
    }
}

// ── System Prompt Construction ────────────────

function buildSystemPrompt(
    ctx: SwarmExecutionContextV2,
    role: AgentRole,
    skills: AgentSkill[],
    agent: SwarmAgentV2
): string {
    let prompt = role.system_prompt;

    // Replace placeholders
    prompt = prompt
        .replace(/\{mission\}/g, ctx.mission)
        .replace(/\{effort_level\}/g, agent.effort_level || ctx.effortLevel)
        .replace(/\{context\}/g, '');

    // Append skill snippets
    if (skills.length > 0) {
        prompt += '\n\n--- ACTIVE SKILLS ---\n';
        for (const skill of skills) {
            prompt += `\n### ${skill.name}\n${skill.prompt_snippet}\n`;
        }
    }

    // Append A2A communication instructions
    prompt += `\n\n--- COMMUNICATION ---
You can communicate with other agents:
- swarm_post_message: Send a direct message to another agent or broadcast
- swarm_read_messages: Check for messages from other agents
- swarm_create_channel: Create a topic channel for sharing information
- swarm_subscribe_channel: Subscribe to a channel
- swarm_post_to_channel: Post to a channel

Check for messages regularly, especially at the start of your execution.`;

    return prompt;
}

// ── User Prompt Construction ──────────────────

function buildUserPrompt(
    ctx: SwarmExecutionContextV2,
    node: FlowNode,
    agent: SwarmAgentV2
): string {
    const parts: string[] = [];

    parts.push(`MISSION: ${ctx.mission}`);
    parts.push(`YOUR ROLE: ${node.label}`);
    parts.push(`EFFORT LEVEL: ${agent.effort_level || ctx.effortLevel}`);

    if (ctx.flowState.current_iteration > 0) {
        parts.push(`ITERATION: ${ctx.flowState.current_iteration + 1}/${ctx.maxIterations}`);
        parts.push('This is a re-run after supervisor feedback. Check messages for feedback and address the issues.');
    }

    if (ctx.gitRepoPath) {
        parts.push(`WORKING DIRECTORY: ${ctx.gitRepoPath}`);
    }

    if (ctx.gitBranch) {
        parts.push(`GIT BRANCH: ${ctx.gitBranch}`);
    }

    parts.push('\nExecute your role to the best of your abilities. Use your tools. Communicate with other agents if needed.');

    return parts.join('\n');
}

// ── Supervisor Result Parsing ─────────────────

function parseSupervisorResult(text: string): { approved: boolean; feedback: string; text: string } {
    let approved = true;
    let feedback = text;

    try {
        const jsonMatch = text.match(/\{[\s\S]*"(?:verdict|approved)"[\s\S]*\}/);
        if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]);
            if (parsed.verdict) {
                approved = parsed.verdict === 'approve' || parsed.verdict === 'approved';
            } else if (typeof parsed.approved === 'boolean') {
                approved = parsed.approved;
            }
            feedback = parsed.feedback || parsed.summary || text;
        }
    } catch {
        // If parsing fails, look for simple keywords
        const lower = text.toLowerCase();
        if (lower.includes('reject') || lower.includes('not approved') || lower.includes('request_changes')) {
            approved = false;
        }
    }

    return { approved, feedback, text };
}
```

- [ ] **Step 2: Verify compilation (may show missing tool-registry — created next)**

```bash
cd Nexus-App && npx tsc --noEmit features/swarm/lib/agent-executor.ts 2>&1 | head -5
```

- [ ] **Step 3: Commit**

```bash
git add features/swarm/lib/agent-executor.ts
git commit -m "feat(swarm-v2): add agent executor with role/skill prompt construction and supervisor parsing"
```

---

### Task 6: Tool Registry — Dynamic Tool Assembly

**Files:**
- Create: `features/swarm/lib/tool-registry.ts`

- [ ] **Step 1: Create the tool registry**

This module dynamically assembles the tool set for each agent based on their role's `tool_ids`, skill `additional_tool_ids`, and node permissions. Replaces the hardcoded `getToolsForRole()`.

```typescript
import { getToolsForRole } from '@/shared/lib/tools/agent-tools';
import { createSwarmTools } from '@/shared/lib/tools/swarm-tools';
import type {
    SwarmExecutionContextV2, SwarmAgentV2, AgentRole, FlowNode,
} from './types-v2';

/**
 * All available tools indexed by ID.
 * Each tool follows the Vercel AI SDK ToolSet shape.
 */
const ALL_TOOLS_REGISTRY: Record<string, () => Record<string, unknown>> = {
    // File tools
    read_file: () => getToolsForRole('scout'),       // contains read_file
    write_file: () => getToolsForRole('builder'),     // contains write_file
    list_files: () => getToolsForRole('scout'),
    search_files: () => getToolsForRole('scout'),
    // Web tools
    web_search: () => getToolsForRole('scout'),
    web_read: () => getToolsForRole('scout'),
    // Document tools
    generate_pdf: () => getToolsForRole('coordinator'),
    generate_markdown: () => getToolsForRole('coordinator'),
};

// Cache for resolved tool sets by role
const roleToolCache = new Map<string, Record<string, unknown>>();

function getToolsByRole(roleName: string): Record<string, unknown> {
    if (roleToolCache.has(roleName)) return roleToolCache.get(roleName)!;
    const tools = getToolsForRole(roleName as any);
    roleToolCache.set(roleName, tools);
    return tools;
}

/**
 * Build the complete tool set for an agent based on:
 * 1. Role's tool_ids
 * 2. Skills' additional_tool_ids
 * 3. Swarm coordination tools
 * 4. Node-specific permissions (spawn, etc.)
 */
export function buildToolsForAgent(
    ctx: SwarmExecutionContextV2,
    agent: SwarmAgentV2,
    role: AgentRole,
    node: FlowNode
): Record<string, unknown> {
    // Start with all available tools from existing roles (to get the actual tool implementations)
    const allBaseTools: Record<string, unknown> = {
        ...getToolsByRole('scout'),
        ...getToolsByRole('builder'),
        ...getToolsByRole('coordinator'),
    };

    // Filter to only the tools this role is allowed
    const allowedToolIds = new Set([
        ...role.tool_ids,
        // Add tools from assigned skills
        ...ctx.skills
            .filter(s => agent.skill_ids.includes(s.id))
            .flatMap(s => s.additional_tool_ids),
    ]);

    const tools: Record<string, unknown> = {};

    // Pick only allowed tools from the base set
    for (const toolId of allowedToolIds) {
        if (allBaseTools[toolId]) {
            tools[toolId] = allBaseTools[toolId];
        }
    }

    // Always add swarm coordination tools
    const swarmTools = createSwarmTools(ctx.swarmId, agent.id);
    Object.assign(tools, swarmTools);

    // Add context-reset tool if permitted
    if (role.permissions.can_reset_context) {
        tools['reset_context'] = createResetContextTool(ctx, agent);
    }

    // Add spawn tool if permitted
    if (role.permissions.can_spawn_agents && node.config.can_spawn_agents) {
        tools['spawn_agents'] = createSpawnAgentsTool(ctx, agent, node);
    }

    // Add effort adjustment tool if permitted
    if (role.permissions.can_adjust_effort && node.config.can_adjust_effort) {
        tools['set_effort_level'] = createSetEffortTool(ctx, agent);
    }

    return tools;
}

// ── Custom Tool Factories ─────────────────────

function createResetContextTool(ctx: SwarmExecutionContextV2, agent: SwarmAgentV2) {
    // Returns a Vercel AI SDK compatible tool definition
    const { z } = require('zod');
    const { tool } = require('ai');

    return tool({
        description: 'Reset your context. Provide a summary of your key findings so far. Your conversation will be cleared and restarted with just this summary.',
        parameters: z.object({
            summary: z.string().describe('Summary of your key findings, decisions, and progress so far'),
        }),
        execute: async ({ summary }: { summary: string }) => {
            const { updateSwarmAgent } = require('@/shared/lib/db/swarm-client');
            await updateSwarmAgent(agent.id, { context_summary: summary });
            await addSwarmMessageV2(ctx.swarmId, agent.id, null, 'info',
                `Context reset. Summary: ${summary.slice(0, 200)}...`
            );
            return { success: true, message: 'Context will be reset on next execution step.' };
        },
    });
}

function createSpawnAgentsTool(ctx: SwarmExecutionContextV2, agent: SwarmAgentV2, node: FlowNode) {
    const { z } = require('zod');
    const { tool } = require('ai');
    const { createSwarmAgentV2 } = require('@/shared/lib/db/swarm-v2-client');

    return tool({
        description: `Spawn new sub-agents to help with your task. Max ${node.config.max_spawn || ctx.maxSpawnableAgents} agents.`,
        parameters: z.object({
            agents: z.array(z.object({
                role_id: z.string().describe('Role ID for the new agent'),
                skill_ids: z.array(z.string()).optional().describe('Skill IDs to assign to the agent'),
                task_description: z.string().describe('What this agent should do'),
            })).describe('Array of agents to spawn'),
        }),
        execute: async ({ agents: agentSpecs }: { agents: { role_id: string; skill_ids?: string[]; task_description: string }[] }) => {
            const maxSpawn = node.config.max_spawn || ctx.maxSpawnableAgents;
            const currentDynamic = ctx.agents.filter(a => a.spawned_by_agent_id === agent.id).length;
            const remaining = maxSpawn - currentDynamic;

            if (agentSpecs.length > remaining) {
                return { success: false, error: `Can only spawn ${remaining} more agents (limit: ${maxSpawn})` };
            }

            const spawned = [];
            for (let i = 0; i < agentSpecs.length; i++) {
                const spec = agentSpecs[i];
                const role = ctx.roles.find(r => r.id === spec.role_id);
                const newAgent = await createSwarmAgentV2({
                    swarmId: ctx.swarmId,
                    roleId: spec.role_id,
                    agentName: `${role?.name || 'Agent'}-dyn-${currentDynamic + i + 1}`,
                    agentIndex: ctx.agents.length + i,
                    skillIds: spec.skill_ids || [],
                    flowNodeId: node.id,
                    spawnedByAgentId: agent.id,
                    isDynamic: true,
                });
                spawned.push({ id: newAgent.id, name: newAgent.agent_name });
            }

            await addSwarmMessageV2(ctx.swarmId, agent.id, null, 'info',
                `Spawned ${spawned.length} agent(s): ${spawned.map(s => s.name).join(', ')}`
            );

            return { success: true, spawned };
        },
    });
}

function createSetEffortTool(ctx: SwarmExecutionContextV2, agent: SwarmAgentV2) {
    const { z } = require('zod');
    const { tool } = require('ai');

    return tool({
        description: 'Adjust the effort level for yourself or a sub-agent.',
        parameters: z.object({
            level: z.enum(['quick', 'standard', 'thorough', 'max']),
            agent_id: z.string().optional().describe('Target agent ID. Omit to change your own effort level.'),
        }),
        execute: async ({ level, agent_id }: { level: string; agent_id?: string }) => {
            const { updateSwarmAgent } = require('@/shared/lib/db/swarm-client');
            const targetId = agent_id || agent.id;
            await updateSwarmAgent(targetId, { effort_level: level });
            return { success: true, agent_id: targetId, new_level: level };
        },
    });
}

// Re-export for convenience
import { addSwarmMessageV2 as _addMsg } from '@/shared/lib/db/swarm-v2-client';
```

- [ ] **Step 2: Verify compilation**

```bash
cd Nexus-App && npx tsc --noEmit features/swarm/lib/tool-registry.ts
```

- [ ] **Step 3: Commit**

```bash
git add features/swarm/lib/tool-registry.ts
git commit -m "feat(swarm-v2): add dynamic tool registry with spawn, context reset, and effort tools"
```

---

### Task 7: API Route — V2 Swarm Creation

**Files:**
- Create: `app/api/swarm/v2/route.ts`

- [ ] **Step 1: Create the V2 swarm API route**

```typescript
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import {
    createSwarmWorkspaceV2,
    getAgentRoles,
    getAgentSkills,
} from '@/shared/lib/db/swarm-v2-client';
import { runSwarmV2 } from '@/features/swarm/lib/graph-engine';
import type { FlowGraph, EffortLevel, ExecutionConfig, SwarmExecutionContextV2 } from '@/features/swarm/lib/types-v2';

export async function POST(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const body = await req.json();
        const {
            name, mission, flow_graph, effort_level, max_spawnable_agents,
            max_iterations, execution_config, git_repo_path, model_id,
            flow_template_id,
        } = body;

        // Validation
        if (!name || name.length > 200) {
            return NextResponse.json({ error: 'Name required (max 200 chars)' }, { status: 400 });
        }
        if (!mission || mission.length > 10000) {
            return NextResponse.json({ error: 'Mission required (max 10000 chars)' }, { status: 400 });
        }
        if (!flow_graph?.nodes?.length) {
            return NextResponse.json({ error: 'Flow graph with at least one node required' }, { status: 400 });
        }

        // Create workspace
        const workspace = await createSwarmWorkspaceV2({
            userId: session.user.email,
            name,
            mission,
            flowGraph: flow_graph as FlowGraph,
            flowTemplateId: flow_template_id,
            effortLevel: (effort_level || 'standard') as EffortLevel,
            maxSpawnableAgents: max_spawnable_agents || 10,
            maxIterations: max_iterations || 5,
            executionConfig: execution_config as ExecutionConfig | undefined,
            gitRepoPath: git_repo_path,
            modelId: model_id,
        });

        // Load roles and skills for context
        const [roles, skills] = await Promise.all([
            getAgentRoles(session.user.email),
            getAgentSkills(session.user.email),
        ]);

        // Build execution context
        const ctx: SwarmExecutionContextV2 = {
            swarmId: workspace.id,
            userId: session.user.email,
            mission,
            flowGraph: flow_graph,
            flowState: workspace.flow_state || {
                node_states: {},
                current_iteration: 0,
                started_at: new Date().toISOString(),
            },
            effortLevel: workspace.effort_level,
            maxSpawnableAgents: workspace.max_spawnable_agents,
            maxIterations: workspace.max_iterations,
            executionConfig: workspace.execution_config || { vcpu: 1, memory_gb: 1, timeout_seconds: 30 },
            modelId: model_id || 'gpt-4o',
            gitRepoPath: git_repo_path || null,
            gitBranch: null,
            agents: [],
            roles,
            skills,
        };

        // Fire and forget — swarm runs in background
        runSwarmV2(ctx).catch(err => {
            console.error(`[Swarm V2 ${workspace.id}] Background error:`, err);
        });

        return NextResponse.json({ workspace });

    } catch (error: any) {
        console.error('Failed to create V2 swarm:', error);
        return NextResponse.json(
            { error: 'Failed to create swarm', details: error?.message },
            { status: 500 }
        );
    }
}
```

- [ ] **Step 2: Verify the route compiles**

```bash
cd Nexus-App && npx tsc --noEmit app/api/swarm/v2/route.ts
```

- [ ] **Step 3: Verify via dev server**

```bash
cd Nexus-App && npm run dev
```

Test with curl or Postman:
```bash
curl -X POST http://localhost:3000/api/swarm/v2 \
  -H "Content-Type: application/json" \
  -d '{"name":"Test Swarm","mission":"Test mission","flow_graph":{"nodes":[{"id":"n1","type":"agent","role_id":"...","skill_ids":[],"label":"Test","config":{},"position":{"x":0,"y":0}}],"edges":[]},"effort_level":"standard"}'
```

Expected: 200 with workspace object (or 401 if not authenticated — that's fine, proves the route loads).

- [ ] **Step 4: Commit**

```bash
git add app/api/swarm/v2/route.ts
git commit -m "feat(swarm-v2): add V2 swarm creation API route with flow graph validation"
```

---

### Task 8: API Routes — Roles & Skills CRUD

**Files:**
- Create: `app/api/swarm/roles/route.ts`
- Create: `app/api/swarm/roles/[id]/route.ts`
- Create: `app/api/swarm/skills/route.ts`
- Create: `app/api/swarm/skills/[id]/route.ts`

- [ ] **Step 1: Create roles list/create route**

```typescript
// app/api/swarm/roles/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getAgentRoles, createAgentRole } from '@/shared/lib/db/swarm-v2-client';

export async function GET() {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const roles = await getAgentRoles(session.user.email);
    return NextResponse.json({ roles });
}

export async function POST(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    if (!body.name || !body.system_prompt) {
        return NextResponse.json({ error: 'name and system_prompt required' }, { status: 400 });
    }

    const role = await createAgentRole({
        user_id: session.user.email,
        name: body.name,
        description: body.description || null,
        system_prompt: body.system_prompt,
        tool_ids: body.tool_ids || [],
        icon_url: body.icon_url || null,
        icon_emoji: body.icon_emoji || null,
        color: body.color || 'slate',
        gradient: body.gradient || 'from-slate-600 to-slate-600',
        permissions: body.permissions || {
            can_spawn_agents: false, can_adjust_effort: false,
            can_create_channels: false, can_reset_context: false,
        },
        is_system: false,
        is_published: body.is_published || false,
        created_by: session.user.email,
    });

    return NextResponse.json({ role }, { status: 201 });
}
```

- [ ] **Step 2: Create roles [id] route**

```typescript
// app/api/swarm/roles/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getAgentRole, updateAgentRole, deleteAgentRole } from '@/shared/lib/db/swarm-v2-client';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const role = await getAgentRole(id);
    if (!role) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    return NextResponse.json({ role });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const body = await req.json();
    await updateAgentRole(id, body);
    return NextResponse.json({ success: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    await deleteAgentRole(id);
    return NextResponse.json({ success: true });
}
```

- [ ] **Step 3: Create skills list/create route**

```typescript
// app/api/swarm/skills/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getAgentSkills, createAgentSkill } from '@/shared/lib/db/swarm-v2-client';

export async function GET() {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const skills = await getAgentSkills(session.user.email);
    return NextResponse.json({ skills });
}

export async function POST(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    if (!body.name || !body.prompt_snippet) {
        return NextResponse.json({ error: 'name and prompt_snippet required' }, { status: 400 });
    }

    const skill = await createAgentSkill({
        user_id: session.user.email,
        name: body.name,
        description: body.description || null,
        category: body.category || null,
        prompt_snippet: body.prompt_snippet,
        additional_tool_ids: body.additional_tool_ids || [],
        default_attachments: body.default_attachments || [],
        compatible_role_ids: body.compatible_role_ids || null,
        is_published: body.is_published || false,
        created_by: session.user.email,
    });

    return NextResponse.json({ skill }, { status: 201 });
}
```

- [ ] **Step 4: Create skills [id] route**

```typescript
// app/api/swarm/skills/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getAgentSkill, updateAgentSkill, deleteAgentSkill } from '@/shared/lib/db/swarm-v2-client';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const skill = await getAgentSkill(id);
    if (!skill) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    return NextResponse.json({ skill });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const body = await req.json();
    await updateAgentSkill(id, body);
    return NextResponse.json({ success: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    await deleteAgentSkill(id);
    return NextResponse.json({ success: true });
}
```

- [ ] **Step 5: Verify all routes compile**

```bash
cd Nexus-App && npx tsc --noEmit app/api/swarm/roles/route.ts app/api/swarm/roles/\[id\]/route.ts app/api/swarm/skills/route.ts app/api/swarm/skills/\[id\]/route.ts
```

- [ ] **Step 6: Commit**

```bash
git add app/api/swarm/roles/ app/api/swarm/skills/
git commit -m "feat(swarm-v2): add CRUD API routes for roles and skills"
```

---

## Phase 1 Complete Checkpoint

At this point we have:
- Database schema with all new tables and columns (migration 008)
- Complete V2 type definitions
- V2 database client with CRUD for roles, skills, templates, channels, executions
- Graph execution engine with node lifecycle, loop handling, deadlock detection
- Agent executor with dynamic prompt construction from roles + skills
- Tool registry with spawn, context reset, and effort tools
- API routes for swarm creation (V2), roles CRUD, skills CRUD

**Verify:** Start dev server (`npm run dev`), call `GET /api/swarm/roles` — should return the 5 system roles seeded by the migration.

---

## Phase 2: Flow Editor UI

Builds the visual flow editor using @xyflow/react. This is where users design their agent pipelines.

**Detailed in next plan iteration** — depends on Phase 1 being stable.

Key tasks:
- Task 9: Custom React Flow Node Types (AgentNode, DynamicPoolNode, SupervisorNode)
- Task 10: Custom Edge Types (StandardEdge, ConditionalEdge, LoopEdge)
- Task 11: Flow Editor Layout (Sidebar + Canvas + Detail Panel + Bottom Bar)
- Task 12: Flow Editor State Management (save/load flows, drag & drop roles)
- Task 13: Role Management Page + Role Editor
- Task 14: Skill Management Page + Skill Editor

## Phase 3: Live Dashboard Extensions

Extends the existing dashboard for V2 features.

Key tasks:
- Task 15: Live Flow Graph (React Flow in read-only mode with status animations)
- Task 16: Right Panel Tabs (Console, Channels, Git/Files)
- Task 17: Cost Indicator in Top Bar
- Task 18: Dynamic Pool Node Expansion (live sub-agent display)
- Task 19: Extended SSE Stream for V2 events

## Phase 4: ACI Code Execution + Git Integration

Key tasks:
- Task 20: Install dependencies (`simple-git`, `@azure/arm-containerinstance`, `@azure/identity`)
- Task 21: Git Service (branch creation, agent commits, iteration tags)
- Task 22: ACI Execution Service (container lifecycle, result capture)
- Task 23: Code Execution Tools (`execute_code`, `read_execution`, `re_execute`, `list_executions`)
- Task 24: Git Tools (`git_commit`, `git_read_file`, `git_diff`, `git_log`)
- Task 25: Cost Tracking (real-time cost calculation, limits, UI display)
