# Swarm V2 — Multi-Agent Orchestration Redesign

**Date:** 2026-04-14
**Status:** Approved
**Approach:** Hybrid (new engine + extended DB + UI reuse)

---

## 1. Overview

Complete redesign of the Swarm feature from a hardcoded 5-phase pipeline to a flexible, graph-based multi-agent orchestration system. Users define custom agent roles, assign skills, build visual agent flows, and let agents collaborate autonomously with full A2A communication, sandboxed code execution, and Git-based output management.

### Key Design Decisions

| Decision | Choice |
|---|---|
| Agent Roles | Prompt + Tool-Set + Icon/Color, user-definable and persistable |
| Skills | Separate prompt snippets, assignable to roles additively |
| Flow Definition | Visual canvas-based editor (React Flow), custom-styled nodes |
| Supervisor | Standalone agent node with loop logic and iteration tracking |
| A2A Communication | Hybrid: Direct Messaging + thematic Channels |
| File Storage / Output | Git-based (branch per swarm, agent commits, iteration tags) |
| Context Reset | Agent-controlled via `reset_context` tool |
| Dynamic Spawning | Sub-Flow Expansion in Dynamic Pool containers |
| Effort Level | 4 tiers (quick/standard/thorough/max), user + coordinator steerable |
| Code Execution | Sandboxed via Azure Container Instances (ACI) |
| Scoping | Personal + shared libraries with publish mechanism |
| Architecture | Hybrid: new engine, extended DB schema, UI component reuse |
| Visual Hierarchy | Strict top-down: most powerful agent at top |
| Multimodal Inputs | Agents can receive images as context (Azure Blob Storage) |

---

## 2. Data Model

### 2.1 New Tables

#### `agent_roles` — User-definable roles

| Column | Type | Description |
|---|---|---|
| id | uuid PK | |
| user_id | uuid nullable | NULL = shared/system role |
| name | varchar(200) | Role display name |
| description | text | What this role does |
| system_prompt | text | System prompt template. Supports placeholders: `{mission}`, `{context}`, `{effort_level}` |
| tool_ids | json (string[]) | Available tool identifiers |
| icon_url | varchar(500) nullable | Custom icon (uploaded image URL) |
| icon_emoji | varchar(10) nullable | Emoji fallback if no icon_url |
| color | varchar(50) | Primary color (e.g. "purple") |
| gradient | varchar(100) | Tailwind gradient class (e.g. "from-purple-600 to-indigo-600") |
| permissions | json | `{ can_spawn_agents, can_adjust_effort, can_create_channels, can_reset_context }` |
| is_system | bit | System-provided default role (not deletable) |
| is_published | bit | Visible to other users |
| created_by | uuid | |
| created_at | datetime2 | |
| updated_at | datetime2 | |

#### `agent_skills` — Reusable skill snippets

| Column | Type | Description |
|---|---|---|
| id | uuid PK | |
| user_id | uuid nullable | NULL = shared/system skill |
| name | varchar(200) | |
| description | text | |
| category | varchar(100) | Grouping tag (e.g. "Code Review", "Research") |
| prompt_snippet | text | Injected into agent system prompt when skill is active |
| additional_tool_ids | json (string[]) | Extra tools this skill unlocks |
| default_attachments | json | Default images/files provided as context |
| compatible_role_ids | json (string[]) nullable | NULL = compatible with all roles |
| is_published | bit | |
| created_by | uuid | |
| created_at | datetime2 | |
| updated_at | datetime2 | |

#### `flow_templates` — Saved flow definitions

| Column | Type | Description |
|---|---|---|
| id | uuid PK | |
| user_id | uuid nullable | NULL = shared |
| name | varchar(200) | |
| description | text | |
| flow_graph | json | Full graph definition (see 2.3) |
| default_settings | json | `{ effort_level, max_spawnable_agents, max_iterations, model_id }` |
| is_published | bit | |
| created_by | uuid | |
| created_at | datetime2 | |
| updated_at | datetime2 | |

#### `comm_channels` — Thematic communication channels per swarm

| Column | Type | Description |
|---|---|---|
| id | uuid PK | |
| swarm_id | uuid FK | |
| name | varchar(200) | Channel name (e.g. "research-findings") |
| description | text nullable | |
| created_by_agent_id | uuid nullable FK | Agent that created the channel |
| created_at | datetime2 | |

#### `channel_subscriptions` — Agent-channel membership

| Column | Type | Description |
|---|---|---|
| id | uuid PK | |
| channel_id | uuid FK | |
| agent_id | uuid FK | |
| subscribed_at | datetime2 | |

#### `code_executions` — Persisted code execution results

Defined in detail in section 7.5. Stores source code, stdout/stderr, exit code, output file references, and runtime metadata for every ACI sandbox execution. Enables cross-agent inspection of results without re-running containers.

### 2.2 Extended Existing Tables

#### `swarm_workspaces` — New columns

| Column | Type | Description |
|---|---|---|
| flow_template_id | uuid FK nullable | Source template (if created from template) |
| flow_graph | json | Active flow graph for this execution |
| flow_state | json | Current execution state: which nodes are pending/running/completed |
| effort_level | varchar(20) | 'quick' / 'standard' / 'thorough' / 'max' |
| max_spawnable_agents | int | Max dynamic agents the coordinator can spawn |
| max_iterations | int | Max supervisor loop iterations |
| current_iteration | int default 0 | Current loop iteration |
| git_repo_path | varchar(500) nullable | |
| git_branch | varchar(200) nullable | Branch name for this swarm |
| execution_config | json | ACI resource limits: `{ vcpu, memory_gb, timeout_seconds }` |

#### `swarm_agents` — New columns

| Column | Type | Description |
|---|---|---|
| role_id | uuid FK | References `agent_roles` (replaces hardcoded `role` enum) |
| skill_ids | json (string[]) | Assigned skill IDs |
| spawned_by_agent_id | uuid FK nullable | Parent agent (if dynamically spawned) |
| is_dynamic | bit default 0 | Spawned at runtime vs. defined in flow |
| context_summary | text nullable | Stored summary after context reset |
| effort_level | varchar(20) | Agent-specific effort level |
| flow_node_id | varchar(100) nullable | Corresponding node ID in flow graph |

Note: The existing `role` column (varchar enum) remains temporarily for backward compatibility during migration but is superseded by `role_id`.

#### `swarm_messages` — New columns

| Column | Type | Description |
|---|---|---|
| channel_id | uuid FK nullable | If this is a channel message |
| message_type | varchar(20) | 'direct' / 'broadcast' / 'channel' |
| attachments | json nullable | `[{ type: 'image'/'file', url, name, mime_type }]` |

#### `swarm_tasks` — New columns

| Column | Type | Description |
|---|---|---|
| iteration | int default 1 | Which supervisor loop iteration |
| git_commit_sha | varchar(40) nullable | Associated commit |

### 2.3 Flow Graph JSON Structure

```json
{
  "nodes": [
    {
      "id": "node-1",
      "type": "agent",
      "role_id": "uuid-of-role",
      "skill_ids": ["skill-uuid-1", "skill-uuid-2"],
      "label": "Supervisor",
      "config": {
        "can_spawn_agents": false,
        "can_adjust_effort": true,
        "effort_level": "thorough",
        "is_supervisor": true,
        "max_iterations": 5
      },
      "position": { "x": 400, "y": 50 },
      "context_images": ["attachment-uuid-1"]
    },
    {
      "id": "node-2",
      "type": "agent",
      "role_id": "uuid-coordinator",
      "skill_ids": [],
      "label": "Coordinator",
      "config": {
        "can_spawn_agents": true,
        "max_spawn": 5,
        "can_adjust_effort": true,
        "effort_level": "standard"
      },
      "position": { "x": 400, "y": 200 }
    },
    {
      "id": "node-3",
      "type": "dynamic_pool",
      "role_id": "uuid-builder",
      "skill_ids": ["skill-code-review"],
      "label": "Builder Pool",
      "config": {
        "max_instances": 5,
        "allowed_role_ids": ["uuid-builder", "uuid-scout"]
      },
      "position": { "x": 300, "y": 400 }
    },
    {
      "id": "node-4",
      "type": "agent",
      "role_id": "uuid-reviewer",
      "label": "Reviewer",
      "config": {},
      "position": { "x": 500, "y": 400 }
    }
  ],
  "edges": [
    {
      "id": "edge-1",
      "source": "node-1",
      "target": "node-2",
      "condition": null,
      "label": null
    },
    {
      "id": "edge-2",
      "source": "node-2",
      "target": "node-3",
      "condition": null,
      "label": "Delegate tasks"
    },
    {
      "id": "edge-3",
      "source": "node-3",
      "target": "node-4",
      "condition": null,
      "label": "Ready for review"
    },
    {
      "id": "edge-4",
      "source": "node-4",
      "target": "node-1",
      "condition": null,
      "label": "Review complete"
    },
    {
      "id": "edge-5",
      "source": "node-1",
      "target": "node-2",
      "condition": { "type": "rejection", "field": "approved", "value": false },
      "edge_type": "loop",
      "label": "Rejected — iterate"
    },
    {
      "id": "edge-6",
      "source": "node-1",
      "target": null,
      "condition": { "type": "approval", "field": "approved", "value": true },
      "edge_type": "terminal",
      "label": "Approved — finalize"
    }
  ]
}
```

---

## 3. Graph Execution Engine

Replaces the hardcoded 5-phase pipeline in `swarm-engine.ts` with a generic graph walker.

### 3.1 Core Algorithm

```
1. Parse flow_graph from workspace
2. Initialize flow_state: all nodes → PENDING
3. Find start nodes (no incoming edges, or incoming only from terminal/loop edges)
4. Set start nodes → READY
5. LOOP:
   a. For each READY node:
      - Set → RUNNING
      - Execute agent (spawn LLM call with role prompt + skills + tools)
      - On completion: set → COMPLETED
      - Store result on node in flow_state
   b. For each COMPLETED node:
      - Evaluate outgoing edges:
        - No condition → activate target (set PENDING → READY)
        - Condition → evaluate against node result
        - Loop edge → increment iteration counter, check max
          - Under max: set target → READY (new iteration)
          - At max: skip (force-approve / proceed to terminal)
        - Terminal edge → mark flow path as complete
   c. Run READY nodes in parallel (respecting concurrency limits)
   d. If all nodes COMPLETED or no READY nodes → exit loop
   e. Check for pause, timeout
6. Finalize: tag Git branch, update workspace status
```

### 3.2 Node Lifecycle

```
PENDING → READY → RUNNING → COMPLETED
                     │
                  FAILED / BLOCKED

On loop edge: COMPLETED → PENDING (next iteration)
```

### 3.3 Effort Level Effects

| Level | Max Agent Steps | Review Rounds | Research Depth | Dynamic Spawn Bias |
|---|---|---|---|---|
| quick | 5 | 0 | Minimal | Fewer agents |
| standard | 15 | 1 | Normal | Default |
| thorough | 25 | 2+ | Deep, multi-source | More agents |
| max | Unlimited | Unlimited | Exhaustive | Up to max_spawnable_agents |

The coordinator can adjust effort level for spawned sub-agents if `can_adjust_effort: true`.

### 3.4 Dynamic Agent Spawning

When a node has `can_spawn_agents: true`:

1. Agent receives `spawn_agents` tool
2. Agent calls: `spawn_agents([{ role_id, skill_ids, task_description }, ...])`
3. Engine validates against `max_spawnable_agents` limit
4. New agent records created in DB with `is_dynamic: true`, `spawned_by_agent_id`
5. For `dynamic_pool` nodes: new agents appear as sub-agents within the pool
6. Engine waits for all sub-agents to complete before marking pool node as COMPLETED
7. Sub-agent results are aggregated and passed to the next node

### 3.5 Context Reset

Agents receive a `reset_context` tool:

1. Agent calls `reset_context({ summary: "Key findings so far..." })`
2. Engine stores summary in `swarm_agents.context_summary`
3. Next LLM call starts fresh with only: system prompt + context_summary + current task
4. Event logged in `swarm_messages` (visible in dashboard)
5. Previous conversation history is discarded

### 3.6 A2A Communication in Engine Loop

Before each agent LLM call:

1. Query `swarm_messages` for new direct messages to this agent (since last check)
2. Query `swarm_messages` for new channel messages in subscribed channels
3. Inject as system context: `"[New messages since your last step: ...]"`
4. After LLM call: process any outgoing messages the agent sent via tools

### 3.7 Pause / Resume

- `isSwarmPaused()` checked between node executions (not mid-execution)
- On resume: engine reads `flow_state`, finds RUNNING/READY nodes, continues
- Dynamic agents that were mid-execution are restarted with their context_summary

---

## 4. Agent Tools

### 4.1 Existing Tools (adapted)

All tools from `agent-tools.ts` remain but are now assigned per-role via `agent_roles.tool_ids` instead of `getToolsForRole()` hardcoding:

- `web_search` — Brave API + Jina fallback
- `web_read` — Jina page extraction
- `read_file` — Read file contents
- `write_file` — Write file (with Git commit)
- `list_files` — Directory listing
- `search_files` — Code pattern search
- `generate_pdf` — Puppeteer PDF generation
- `generate_markdown` — Markdown file creation

### 4.2 Existing Swarm Tools (adapted)

From `swarm-tools.ts`, extended:

- `swarm_post_message` — Now supports `message_type` (direct/broadcast/channel) and `attachments`
- `swarm_read_messages` — Now includes channel messages from subscribed channels
- `swarm_update_task` — Unchanged
- `swarm_claim_file` — Replaced by Git-based ownership (see section 6)
- `swarm_update_status` — Unchanged

### 4.3 New Swarm Coordination Tools

- `swarm_create_channel(name, description)` — Create a communication channel
- `swarm_subscribe_channel(channel_name)` — Subscribe to a channel
- `swarm_post_to_channel(channel_name, content, attachments?)` — Post to a channel
- `spawn_agents([{ role_id, skill_ids, task_description }])` — Spawn dynamic sub-agents (requires `can_spawn_agents` permission)
- `reset_context({ summary })` — Reset agent context with summary (requires `can_reset_context` permission)
- `set_effort_level(agent_id?, level)` — Adjust effort level for self or sub-agents (requires `can_adjust_effort` permission)

### 4.4 New Code Execution Tools

- `execute_code({ language, code, timeout_seconds?, files? })`
  - `language`: "python" | "javascript" | "shell"
  - `code`: Source code string
  - `timeout_seconds`: Max execution time (default: 30, max: 300)
  - `files`: Optional input files `[{ name, content }]`
  - Returns: `{ execution_id, stdout, stderr, exit_code, output_files: [{ name, content_url }] }`
  - Results persisted in `code_executions` table + output files committed to Git

- `read_execution(execution_id)`
  - Returns full execution record: source code, stdout, stderr, exit_code, output files
  - Any agent in the same swarm can read any execution result
  - Primary use: Reviewers inspecting builder computation results without re-running

- `re_execute(execution_id, { code_modifications? })`
  - Re-runs a previous execution, optionally with modified code
  - Creates new ACI container + new `code_executions` record
  - Returns same shape as `execute_code`
  - Use case: Reviewers testing edge cases, supervisors verifying fixes

- `list_executions({ agent_id?, task_id?, language? })`
  - Lists execution history for the swarm with optional filters
  - Returns: `[{ execution_id, agent_name, language, exit_code, runtime_ms, created_at }]`

Implementation: Azure Container Instances (see section 7).

### 4.5 New Git Tools

- `git_commit({ message, files })` — Commit specific files with message
- `git_read_file({ path, ref? })` — Read file from any commit/branch
- `git_diff({ from_ref, to_ref })` — Get diff between refs
- `git_log({ max_entries? })` — Recent commit log

---

## 5. UI Components

### 5.1 Flow Editor (NEW)

Replaces the Setup Wizard steps 1-3. Built on React Flow with custom-styled components matching the existing dark theme.

#### Layout

```
+----------+------------------------------+-----------+
| Sidebar  |        React Flow Canvas     | Detail    |
|          |                              | Panel     |
| [Roles]  |     (top-down hierarchy:     |           |
| [Skills] |      most powerful on top)   | (shows    |
| [Templ.] |                              |  config   |
|          |                              |  of       |
|          |                              |  selected |
|          |                              |  node)    |
+----------+------------------------------+-----------+
|  Bottom Bar: Effort, Max Agents, Max Iter, Git, Model |
+-------------------------------------------------------+
```

#### Sidebar (left)

- **Roles section**: Draggable role items. Click to create/edit. Shows personal + shared roles.
- **Skills section**: Draggable skill items. Drag onto a node to assign. Click to create/edit.
- **Templates section**: Load saved flow template. Save current flow as template.

#### Custom React Flow Node Types

**AgentNode** — Styled like existing AgentCard:
- Gradient top stripe in role color
- Role badge, agent label, icon (image or emoji)
- Assigned skills as small chips
- Connection handles (top input, bottom output)
- Config summary (effort level, permissions)
- In live mode: status indicator, current task, runtime

**DynamicPoolNode** — Container node:
- Dashed border, expandable area
- Label: "Dynamic Pool (max: N)"
- Shows allowed role types as pills
- In live mode: expands to show spawned sub-agents as mini-cards
- Connection handles on container (not on individual sub-agents)

**SupervisorNode** — AgentNode variant:
- Loop icon (counterclockwise arrow) on the node
- Iteration badge: "Iteration 2/5" in live mode
- Two distinct output handles: "Approved" (green) and "Rejected" (orange/red)

#### Custom Edge Types

- **StandardEdge**: Solid line with arrow, colored by source node role
- **ConditionalEdge**: Dashed line, small label on edge ("if approved", "if rejected")
- **LoopEdge**: Orange/red dashed line with loop icon, curves back upward

#### Detail Panel (right, shown when node selected)

- **Role Config**: View/override system prompt, toggle tools
- **Skills**: Assigned skills list, add/remove
- **Agent Settings**: `can_spawn_agents`, `can_adjust_effort`, `effort_level`, `max_spawn`
- **Context Images**: Upload area for images to provide as agent context. Images uploaded to Azure Blob Storage, referenced by URL in flow graph JSON. Injected as image content parts in LLM calls.
- **Edge Conditions**: Configure conditions on outgoing edges

#### Bottom Bar

Global swarm settings:
- **Swarm Name** + **Mission** (text fields — replaces old Setup Wizard step 0)
- Effort Level slider (quick → standard → thorough → max)
- Max Spawnable Agents (number input)
- Max Loop Iterations (number input)
- Git Repo Path / Branch
- AI Model selector
- ACI Resource Config (vCPU, RAM, Timeout)

Note: The mission and name fields that were in the old Setup Wizard now live in the Bottom Bar of the Flow Editor, keeping everything on one screen.

### 5.2 Live Dashboard (EXTENDED)

Reuses existing SwarmDashboard structure with extensions.

#### Main Area: Live Flow Graph

React Flow canvas in **read-only mode**:
- Nodes show live status (running/done/error with existing animations)
- DynamicPoolNodes expand when agents spawn
- Edges pulse when messages flow (particle animations from existing SwarmGraph)
- SupervisorNode shows current iteration counter
- Click node → shows agent details in right panel
- Strict top-down hierarchy maintained

#### Right Panel: Three Tabs

**Tab 1: Console** (extended existing OperatorConsole)
- All existing functionality (severity filter, agent quick-select, send)
- New: Channel messages visible inline with channel badge
- New: Image attachments shown as inline thumbnails
- New: Channel-post option in send area

**Tab 2: Channels**
- List of active channels with subscriber count
- Click channel → shows message history
- User can post to channels
- Auto-created when agents create them
- Subscriber list per channel

**Tab 3: Files / Git**
- Git commit log (newest first) with agent-authored commits
- File tree of current branch state
- Click commit → show diff
- Click file → show content
- Iteration tags visible (e.g. "iteration-1", "iteration-2")
- Diff between iterations
- Download: single file, full branch as ZIP
- Final tag indicator when supervisor approves

#### Bottom: Live Activity Feed (extended)

- Existing horizontal ticker
- Now includes channel messages with channel badge
- Shows context reset events
- Shows spawn events ("Coordinator spawned Builder-3")

### 5.3 Role Management Page (NEW)

Route: `/swarm/roles`

- Grid of role cards (similar to existing workspace-list style)
- Sections: "Meine Rollen" (personal), "System-Rollen" (defaults), "Geteilte Rollen" (published by others)
- Each card: icon, name, tool count, edit/publish/delete actions
- "Neue Rolle" button → opens Role Editor

**Role Editor** (modal or dedicated page):
- Name, description
- Icon: image upload OR emoji picker
- Color picker + gradient preview
- System prompt: large textarea with placeholder hints
- Tool selection: categorized checkbox list (File, Web, Document, Swarm, Code Execution)
- Internet access toggle (convenience for web_search + web_read)
- Permissions: toggles for can_spawn_agents, can_adjust_effort, can_create_channels, can_reset_context
- Preview: shows how the node will look in the flow editor
- Save / Publish button

### 5.4 Skill Management Page (NEW)

Route: `/swarm/skills`

Same structure as Role Management.

**Skill Editor:**
- Name, description, category tag
- Prompt snippet: textarea
- Additional tools: checkbox list
- Default attachments: file/image upload
- Compatible roles: optional multi-select
- Save / Publish button

---

## 6. Git Integration

### 6.1 Branch-per-Swarm

On swarm start:
1. Clone/checkout configured repo (or init new if no repo configured)
2. Create branch: `swarm/{swarm-id}/{swarm-name-slug}` from base branch
3. Store branch name in `swarm_workspaces.git_branch`

### 6.2 Agent Commits

Every `write_file` operation by an agent:
1. Write file to working directory
2. Stage + commit with structured message:
   ```
   [{agent-name}] {task-title}

   Task: {task-description}
   Swarm: {swarm-name}
   Iteration: {current-iteration}
   ```
3. Store commit SHA in `swarm_tasks.git_commit_sha`
4. Author set to agent name for Git log traceability

### 6.3 Iteration Tags

After each supervisor loop iteration:
- Tag: `swarm/{swarm-id}/iteration-{n}`
- Supervisor receives diff between current and previous iteration tag as context

### 6.4 Finalization

When supervisor approves (or max iterations reached):
- Final tag: `swarm/{swarm-id}/final`
- User can: merge branch, create PR (via UI button), download as ZIP
- For non-code output: Markdown/PDF files in branch are directly readable

### 6.5 File Ownership

Replaces the DB-based `validateFileOwnership()`:
- Git handles concurrent file access naturally (merge conflicts)
- Each agent commits to their own files
- If conflict: engine detects and routes to coordinator for resolution

---

## 7. Azure Container Instances — Code Execution

### 7.1 Architecture

```
Agent calls execute_code tool
  → Engine creates ACI container (Azure SDK)
  → Container runs code with input files mounted
  → stdout/stderr + output files captured
  → Results persisted (DB + Git)
  → Container deleted
```

**Containers are ephemeral, results are persistent.** Every execution is archived so other agents (e.g. Reviewers) can inspect results without re-running.

### 7.2 Pre-built Container Images

Stored in Azure Container Registry (ACR):

- `swarm-sandbox-python:latest` — Python 3.12, numpy, pandas, matplotlib, scipy, requests
- `swarm-sandbox-node:latest` — Node.js 22, common npm packages
- `swarm-sandbox-shell:latest` — Ubuntu with standard CLI tools

### 7.3 Resource Configuration

Per-swarm configurable (stored in `swarm_workspaces.execution_config`):

| Setting | Default | Range |
|---|---|---|
| vCPU | 1 | 0.5 - 4 |
| Memory (GB) | 1 | 0.5 - 16 |
| Timeout (seconds) | 30 | 5 - 300 |

### 7.4 Security

- No network access by default (configurable per-swarm)
- Read-only filesystem except designated output directory
- Resource limits enforced by ACI
- Timeout enforced: container killed after limit
- No access to host filesystem or Azure credentials

### 7.5 Execution Persistence

Containers are deleted after execution, but all results are archived:

#### `code_executions` table

| Column | Type | Description |
|---|---|---|
| id | uuid PK | |
| swarm_id | uuid FK | |
| agent_id | uuid FK | Agent that triggered the execution |
| task_id | uuid FK nullable | Associated task |
| language | varchar(20) | python / javascript / shell |
| source_code | text | The code that was executed |
| input_files | json nullable | `[{ name, content }]` |
| stdout | text | Captured standard output |
| stderr | text | Captured standard error |
| exit_code | int | Process exit code |
| output_files | json nullable | `[{ name, content_url }]` — references to files in Git |
| runtime_ms | int | Actual execution duration |
| resource_config | json | `{ vcpu, memory_gb }` used for this execution |
| created_at | datetime2 | |

#### Persistence flow

1. Agent calls `execute_code({ language, code, files })`
2. ACI container runs, captures stdout/stderr/output files
3. Results stored in `code_executions` table
4. Output files (plots, CSVs, generated data) automatically committed to swarm Git branch
5. Container deleted
6. Agent receives: `{ execution_id, stdout, stderr, exit_code, output_files }`

#### Cross-agent access tools

- `read_execution(execution_id)` — Any agent can read the full result (code, stdout, stderr, output files) of any execution in the same swarm. Reviewers use this to inspect builder work without re-running.
- `re_execute(execution_id, { code_modifications? })` — Re-run a previous execution, optionally with modified code. Creates a new ACI container and a new `code_executions` record. Useful for reviewers testing edge cases or supervisors verifying fixes.
- `list_executions({ agent_id?, task_id?, language? })` — List execution history with filters. Useful for supervisors reviewing what computations were performed.

### 7.6 Cost Tracking & Transparency

#### Real-time Cost Display in Dashboard

The Live Dashboard top bar shows a **Cost Indicator** alongside existing stats (active agents, tasks, runtime):

```
⚡ 3/7 active  |  ✓ 5/12 tasks  |  🕐 4m 32s  |  🔲 2 ACI active  |  💰 ~€0.012
```

Components:
- **ACI Active Count**: Number of currently running containers (live counter)
- **Estimated Cost**: Running total calculated from: `sum(container_runtime_seconds * cost_per_second_for_config)`
- Cost per second based on configured vCPU + RAM: `(vcpu * €0.0000125) + (memory_gb * €0.0000055)`
- Updates in real-time as containers start/stop
- Color-coded: green (< €0.10), amber (€0.10 - €1.00), red (> €1.00)

#### Cost Tracking in DB

Add to `code_executions` table:

| Column | Type | Description |
|---|---|---|
| estimated_cost_eur | decimal(10,6) | Calculated cost for this execution |

Add to `swarm_workspaces` table:

| Column | Type | Description |
|---|---|---|
| total_execution_cost_eur | decimal(10,4) default 0 | Running total of all ACI costs |

#### Cost Limits

Configurable per swarm in the Flow Editor Bottom Bar:
- **Max Cost per Execution**: Default €0.50 — single execution aborted if exceeded
- **Max Cost per Swarm**: Default €5.00 — swarm paused if total cost exceeds limit
- When limit is hit: swarm pauses with a clear message ("Cost limit reached: €5.02 / €5.00. Resume to continue or increase limit.")

#### Cost Summary

After swarm completion, the result summary includes:
- Total ACI executions count
- Total compute time
- Total estimated cost
- Breakdown by agent (which agent caused how much cost)

### 7.7 General Cost Estimate

Typical swarm with 10 code executions at 30s each, 1 vCPU + 1GB RAM:
- Compute: ~€0.005
- Negligible for normal usage

Heavy swarm with 100 executions at 60s each, 2 vCPU + 4GB RAM:
- Compute: ~€0.37
- Still well under €1

---

## 8. Backward Compatibility & Migration

### 8.1 System Roles

The four existing hardcoded roles become system roles in `agent_roles`:
- Coordinator, Builder, Scout, Reviewer
- Marked `is_system: true`, pre-populated on first migration
- Existing swarms continue to work with these roles

### 8.2 Legacy Support

- Existing `swarm_workspaces` without `flow_graph` are treated as legacy (old pipeline)
- Existing `swarm_agents` with `role` varchar but no `role_id` are auto-mapped to system roles
- Old API routes continue to function during migration period
- New features only available for V2 swarms (created with flow editor)

### 8.3 Migration Steps

1. Run DB migration: add new tables + new columns (nullable)
2. Seed system roles from `SWARM_ROLES` constant
3. Backfill `role_id` on existing agents from role name
4. Generate `flow_graph` for existing workspaces from `team_config` (auto-convert old pipeline structure to equivalent graph)
5. Deploy new UI alongside old (feature flag or route-based)
6. Once stable: deprecate old routes, remove legacy code, drop `team_config` and `role` (varchar) columns

---

## 9. API Routes

### 9.1 New Routes

| Route | Method | Purpose |
|---|---|---|
| `/api/swarm/roles` | GET, POST | List/create roles |
| `/api/swarm/roles/[id]` | GET, PUT, DELETE | CRUD single role |
| `/api/swarm/skills` | GET, POST | List/create skills |
| `/api/swarm/skills/[id]` | GET, PUT, DELETE | CRUD single skill |
| `/api/swarm/templates` | GET, POST | List/create flow templates |
| `/api/swarm/templates/[id]` | GET, PUT, DELETE | CRUD single template |
| `/api/swarm/[id]/channels` | GET | List channels for swarm |
| `/api/swarm/[id]/channels/[channelId]/messages` | GET | Channel message history |
| `/api/swarm/[id]/git/log` | GET | Commit log for swarm branch |
| `/api/swarm/[id]/git/diff` | GET | Diff between refs |
| `/api/swarm/[id]/git/files` | GET | File tree of current state |
| `/api/swarm/[id]/git/files/[path]` | GET | Read single file content |
| `/api/swarm/[id]/git/download` | GET | Download branch as ZIP |
| `/api/swarm/[id]/executions` | GET | List code executions for swarm |
| `/api/swarm/[id]/executions/[execId]` | GET | Get single execution result (code, stdout, stderr, files) |
| `/api/swarm/[id]/execute` | POST | Trigger code execution (ACI) |

### 9.2 Modified Routes

| Route | Changes |
|---|---|
| `POST /api/swarm` | Accepts `flow_graph` instead of `teamConfig`. Creates agents from flow nodes. |
| `GET /api/swarm/[id]/stream` | SSE events now include channel messages, spawn events, context resets, git commits |
| `POST /api/swarm/[id]/message` | Supports `channel_id`, `message_type`, `attachments` |

---

## 10. Component Reuse Plan

### Keep & Extend
- `AgentCard` → becomes base for React Flow AgentNode (add handles, skill chips)
- `OperatorConsole` → add channel tab, image attachments
- `LiveActivityFeed` → add channel/spawn/reset events
- `TaskBoard` → add iteration column
- `SwarmDashboard` → restructure for three-tab right panel

### Replace
- `SetupWizard` → replaced by Flow Editor + Bottom Bar settings
- `SwarmGraph` (SVG) → replaced by React Flow live graph (reuse animation concepts)
- `ControlLayer` / `ExecutionLayer` → replaced by React Flow node hierarchy

### New
- Flow Editor (React Flow canvas + sidebar + detail panel)
- Role Management page + Role Editor
- Skill Management page + Skill Editor
- Channels panel
- Git panel (commit log, file tree, diff viewer)
- DynamicPoolNode, SupervisorNode (React Flow custom nodes)

---

## 11. Dependencies

### New NPM Packages
- `reactflow` (or `@xyflow/react`) — Flow editor canvas
- `@azure/arm-containerinstance` — ACI management SDK
- `@azure/identity` — Azure authentication for ACI
- `simple-git` — Git operations from Node.js

### Existing (already in use)
- `p-limit` — Concurrency control
- `mssql` — Database
- `ai` (Vercel AI SDK) — LLM tool calling
- `puppeteer` — PDF generation
- `lucide-react` — Icons
- `zod` — Validation
