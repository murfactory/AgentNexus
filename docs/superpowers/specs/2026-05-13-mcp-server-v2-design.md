# MCP Server V2 — App-Wide Tool Surface

**Date:** 2026-05-13
**Status:** Brainstorming → Spec (awaiting user review)
**Builds on:** V1 (`feature/mcp-server` → merged 2026-04-17, live on prod 2026-04-20). V1 architecture is preserved; V2 extends the tool surface from the Knowledge tile to four additional feature tiles plus adds the security layers required for write operations.

## 1. Goal

Make the Solution Nexus app controllable and queryable from outside via MCP (Claude Desktop, MCP-Inspector, future Teams-Bot) **and** from a future in-app chat feature. Tools cover the workflows users do most frequently in five pilot features:

- **Workspace** — Todos, Notes, Projects, Time-Tracking
- **DevOps** — Work-Items (read + write)
- **Resource Planner** — Weekly allocations
- **Projektplaner** — Status, Phases, Risks/Decisions, Weekly-Status export
- **Diagram Generator** — AI → Mermaid + PNG

V1's Knowledge tools (`list_customers`, `get_customer_profile`, `search`, `get_source`, `ask`) remain unchanged.

## 2. Non-Goals

- **Dev Board, Doc Generator, Swarm, Agents, Leads, Projektscoping, Settings, Feedback** — out of V2 scope. Will follow the same pattern in V3+ once V2 is stable.
- **ChatGPT marketplace / public OpenAPI Actions** — same DPA concern as V1.
- **Dynamic Client Registration (MCP Flow A)** — postponed to V3.
- **Service Principals / machine-to-machine tokens** — user-context tokens only.
- **Team/Capacity tools in Workspace** — YAGNI until a use-case appears.
- **Step-up auth for destructive operations** — Audit-Log + tool descriptions ("destructive, irreversible") are deemed sufficient for an internal app.

## 3. Tool Inventory (29 V2 tools + 5 V1 = 34 total)

Naming convention: `<feature>_<verb>_<noun>`, snake_case. Each tool exists symmetrically as MCP tool and REST endpoint (`/api/public/v1/<feature>/...`).

### 3.1 Workspace (8 tools, tile `workspace`)

| Tool | Mutation | Purpose |
|---|---|---|
| `workspace_list_todos({status?, projectId?, range?})` | R | List todos, filterable by status / project / date range |
| `workspace_create_todo({title, dueDate?, visibility, projectId?})` | W | Create a todo |
| `workspace_update_todo({todoId, status?, dueDate?})` | W | Mark done / change due date |
| `workspace_list_notes({visibility?})` | R | List notes |
| `workspace_create_note({title, content, visibility})` | W | Create a note |
| `workspace_list_projects({filter?})` | R | List projects, filterable e.g. `over_budget` |
| `workspace_get_time_summary({customerSlug?\|projectId?, range})` | R | Hours summary for user × scope × range |
| `workspace_log_time({workPackageId, description, duration, date?})` | W | Log a time entry against a work-package |

### 3.2 DevOps (6 tools, tile `devops`)

| Tool | Mutation | Purpose |
|---|---|---|
| `devops_list_my_work_items({state?})` | R | Work-items assigned to caller |
| `devops_get_work_item({id})` | R | Full work-item + comments |
| `devops_create_work_item({type, title, parentId?, assignee?})` | W | Create a work-item |
| `devops_update_work_item({id, state?, assignee?})` | W | Change state/assignee |
| `devops_list_queries()` | R | Available shared queries |
| `devops_clone_work_item({id, targetProject?, options?})` | W | Clone (re-uses existing app feature) |

### 3.3 Resource Planner (5 tools, tile `resource-planner`)

| Tool | Mutation | Purpose |
|---|---|---|
| `resource_planner_list_customers_for_user({userEmail?})` | R | Which customers can the user be allocated to (resolves "what can I allocate to?") |
| `resource_planner_get_week({week, userEmail?})` | R | Allocations for a given ISO week |
| `resource_planner_allocate({week, customerSlug, hours, userEmail?})` | W | Create allocation |
| `resource_planner_update_allocation({allocationId, hours})` | W | Modify hours |
| `resource_planner_delete_allocation({allocationId})` | W | Remove allocation |

### 3.4 Projektplaner (6 tools, tile `projektplaner`)

| Tool | Mutation | Purpose |
|---|---|---|
| `projektplaner_list_projects()` | R | All projects user can see |
| `projektplaner_get_status({projectKey})` | R | Current phase + health |
| `projektplaner_list_phases({projectKey})` | R | 5-phase timeline with dates |
| `projektplaner_list_risks_decisions({projectKey})` | R | Risks + Decisions from ADO custom WITs |
| `projektplaner_create_snapshot({projectKey})` | W | Trigger weekly-status snapshot |
| `projektplaner_export_ppt({projectKey, snapshotId?})` | W (async) | Kick off PPT export; returns `{ jobId }` |

### 3.5 Diagram Generator (3 tools, tile `diagram-generator`)

| Tool | Mutation | Purpose |
|---|---|---|
| `diagram_generator_create({description, type})` | W | Generate Mermaid + preview-URL (sync) |
| `diagram_generator_list_recent({limit?})` | R | Last N generations for the user |
| `diagram_generator_export_png({mermaid\|generationId})` | W | Returns PNG-Blob-URL (sync, <5s) |

### 3.6 Generic (1 tool)

| Tool | Mutation | Purpose |
|---|---|---|
| `mcp_get_job({jobId})` | R | Poll any async job (`projektplaner_export_ppt`, future async tools). Returns `{ status: "pending"\|"done"\|"failed", result?, error? }` |

## 4. Architecture

### 4.1 Same as V1 (re-used unchanged)

```
Claude Desktop / Inspector / (future) In-App-Chat / Teams-Bot
                  │  HTTPS + Entra OAuth 2.1 Bearer (or in-process call)
                  ▼
/api/mcp (StreamableHTTP)         /api/public/v1/<feature>/* (REST)
              │                            │
              └──► shared/lib/mcp/handlers/* ◄──┘
                   pure-function tool implementations
                            │
        ┌──────────────────▼──────────────────┐
        │  Auth (Entra-JWT + Tile-Access)     │
        │  Rate Limiter / Audit Wrapper       │
        │  Scope Resolver / Ownership Check   │ ← extended in V2
        └──────────────────┬──────────────────┘
                           ▼
        Existing app services per feature
```

- **Transport:** `WebStandardStreamableHTTPServerTransport` from `@modelcontextprotocol/sdk@^1.29.0` (already in `package.json` from V1)
- **Handler-Layer:** `shared/lib/mcp/handlers/<feature>/<tool>.ts` — pure functions, no HTTP context, callable both from the MCP route and from in-process consumers (future in-app chat)
- **In-app chat** (future) calls handlers **in-process** — no HTTP, no token re-fetch. This is the entire point of the pure-function layer.

### 4.2 New in V2: Tool-Source-of-Truth split

V1 has a single `tool-descriptions.ts`. At 34 tools this becomes unmanageable. V2 splits per feature:

```
shared/lib/mcp/tools/
  knowledge.ts          (V1 — 5 tools)
  workspace.ts          (8)
  devops.ts             (6)
  resource-planner.ts   (5)
  projektplaner.ts      (6)
  diagram-generator.ts  (3)
  generic.ts            (1)
  index.ts              ← aggregates all into TOOLS[]
```

Each file exports:
- A **Zod schema** for the input
- The **MCP tool description** (name, description, inputSchema)
- A reference to the handler function

`shared/lib/mcp/tools/index.ts` aggregates everything into the `TOOLS` array consumed by the MCP route, the REST router, and the generator scripts (§7).

### 4.3 Migration of V1 tool definitions

The existing `shared/lib/mcp/tool-descriptions.ts` becomes `shared/lib/mcp/tools/knowledge.ts` with no semantic change. The MCP route imports `TOOLS` from `tools/index.ts` instead. **No behavioral change for V1 consumers.**

## 5. Security

### 5.1 Layers (V1, all preserved)

| # | Layer | Behavior |
|---|---|---|
| 1 | **Entra OAuth 2.1 Bearer** | Every request needs a JWT signed by Entra ID, audience-checked against `MCP_ENTRA_AUDIENCE`. NextAuth tokens do NOT work — dedicated MCP audience. |
| 2 | **Tile-Permission Gating** | Route → Tile-Map: `/api/mcp` requires at least one allowed feature tile; otherwise HTTP 403. |
| 3 | **Per-Resource Scope** | Currently `customer:<slug>` for Knowledge. Pattern reusable in V2 (see §5.3). |
| 4 | **Audit-Log** | `KnowledgeApiAuditLog` (migration 020). Logs: user, tool, status, latency, query-hash (DSGVO — no plaintext). |
| 5 | **Rate-Limit** | Leaky-Bucket 60/min/user (configurable via `MCP_RATE_LIMIT_PER_MIN`). |
| 6 | **IP-Allowlist** | Azure App Service Access-Restrictions limit `/api/mcp` and `/api/public/v1` to corporate gateway + VPN. |

### 5.2 New layers in V2

| # | Layer | Behavior | Why needed |
|---|---|---|---|
| 7 | **Resource-Ownership Check** | Handlers for mutations validate caller owns the resource or it is explicitly `visibility=shared`. 403 otherwise. | Otherwise user A could update user B's todo. Trivial bypass without this. |
| 8 | **Explicit MCP Opt-In** | New per-user flag `mcp_enabled` (default `false`). User toggles in `/settings`. Tile-permission alone is no longer enough. | Audit-trail clarity + ability to revoke MCP without touching tile permissions. |
| 9 | **Split Rate-Limit by mutation class** | Read: 60/min, Write: 20/min (configurable). Counted separately. | Accidental write loops are more expensive (DB mutations). |

### 5.3 Tool-Tile Mapping

| Tool prefix | Required tile |
|---|---|
| `workspace_*` | `workspace` |
| `devops_*` | `devops` |
| `resource_planner_*` | `resource-planner` |
| `projektplaner_*` | `projektplaner` |
| `diagram_generator_*` | `diagram-generator` |
| `mcp_get_job` | any pilot tile + ownership on the job (`user_email = ctx.userEmail`) |
| `knowledge_*` (V1) | `knowledge` (+ `customer:<slug>` for per-customer scope) |

Enforcement: a new `TOOL_TILE_MAP: Record<ToolName, TileKey>` in `shared/lib/mcp/tool-tile-map.ts` — every dispatch goes through `requireTileAccess(toolTile)`.

### 5.4 Out-of-scope / accepted residual risk

- **Anyone with RSM account + corporate IP + MCP opt-in** can use the surface they have tile-access for. Insider threats are mitigated through audit + ownership-check but not eliminated.
- **Compromised user account** (phishing, stolen laptop) → attacker gets the user's MCP surface. Mitigation: 1h token lifetime + audit + opt-in toggle (admin can flip off).
- **No PII plaintext in audit-log** — DSGVO trade-off. Forensics rely on hash + tool name + timestamp.

## 6. Tool Schemas & Error Handling

### 6.1 Schema

Each tool defines its input as a **Zod schema** colocated with the tool definition. The schema is the single source for:
- MCP `inputSchema` (JSON-schema generated via `zod-to-json-schema`)
- REST request validation
- OpenAPI parameter description
- Skill markdown rendering

### 6.2 Error contract

**MCP:**
```json
{
  "isError": true,
  "content": [{"type": "text", "text": "<human-readable message>"}]
}
```

**REST:** HTTP 4xx with JSON
```json
{
  "error": "<short>",
  "code": "<machine code>",
  "hint": "<optional, e.g. list of valid values>"
}
```

Standard error codes:

| Code | HTTP | When |
|---|---|---|
| `unauthorized` | 401 | Missing/invalid bearer |
| `tile_forbidden` | 403 | User missing the required tile |
| `mcp_opt_in_required` | 403 | User has tile but `mcp_enabled=false` |
| `resource_not_owned` | 403 | Mutation on a resource user doesn't own |
| `not_found` | 404 | Unknown ID/slug. Response includes `hint` with valid values when feasible. |
| `validation_failed` | 422 | Zod failure |
| `rate_limited` | 429 | Bucket empty (read or write) |
| `internal_error` | 500 | Unexpected; logged with stack |

## 7. Skill Auto-Sync (Code → Skill)

Single source of truth = code (`shared/lib/mcp/tools/*.ts`). Two skills are generated/derived from it:

### 7.1 Consumer-Skill — generated

**File:** `.claude/skills/mcp-nexus/SKILL.md`

**Generated by:** `scripts/mcp/generate-docs.ts` — reads `tools/index.ts` and renders:
- `.claude/skills/mcp-nexus/SKILL.md` — for KI consumers (Claude Desktop, in-app chat, etc.)
- `docs/mcp-tools.md` — human reference
- `app/api/public/v1/openapi.json` — OpenAPI 3.1 spec

**Trigger:** Stop-hook in `.claude/settings.json`. After every Claude session:
1. Check if `shared/lib/mcp/tools/**` changed since last commit
2. If yes: run `npm run mcp:generate-docs`
3. If output files dirty: auto-commit as `chore(mcp): regenerate tool docs`

This mirrors the existing graphify Stop-hook pattern (see `scripts/claude-stop-hook-graphify.sh`).

**Belt-and-braces:** `pre-push` git-hook checks for dirty generated files and blocks push. Onboarding step `npm run mcp:install-hooks`.

**Content sketch of the Consumer-Skill:**
- High-level intent ("you have tools to read and modify Solution Nexus state")
- Tool inventory grouped by feature (auto-rendered)
- Per-tool: name, description, parameter table, example call, common follow-up tools
- Workflows (e.g. "Track time for today: first `workspace_list_projects`, then `workspace_log_time`")
- Error handling notes (e.g. "Mutation tools return `resource_not_owned` if user lacks ownership — surface that to user, do not retry")
- Important: **`destructive: true` flag** in tool descriptions — for delete/clone operations, instruct the consumer model to confirm before calling

### 7.2 Dev-Skill — hand-maintained

**File:** `.claude/skills/mcp-extending/SKILL.md`

**Adressed at:** Claude Code (this repo) when adding/changing MCP tools.

**Hand-maintained**, not generated. Contains the convention:

1. Create handler at `shared/lib/mcp/handlers/<feature>/<tool>.ts`
2. Pure function: `(input: ToolInput, ctx: McpContext) => Promise<ToolOutput>`
3. Define Zod schema + tool description at `shared/lib/mcp/tools/<feature>.ts`
4. Register in `TOOL_TILE_MAP` (`shared/lib/mcp/tool-tile-map.ts`)
5. Wrap with `withAudit()` and rate-limit (`withRateLimit("read" | "write")`)
6. Add REST mirror at `app/api/public/v1/<feature>/<tool>/route.ts`
7. For ownership-relevant mutations: explicit `assertOwnership(ctx, resource)` call
8. Run `npm run mcp:generate-docs` (or let the Stop-hook do it)
9. Verify with `npx tsc --noEmit` and MCP Inspector

This skill is the gate that prevents drift — new tools added without it will be missing tile-map entry, missing audit-wrap, missing REST mirror.

## 8. Async Tools

Only `projektplaner_export_ppt` is async in V2 (PPT generation can exceed 10s).

**Pattern:**
1. Tool call returns immediately with `{ jobId, status: "pending" }`
2. Consumer polls `mcp_get_job({jobId})` every ~5s (interval suggested in tool description)
3. When `status: "done"`, `result` contains `{ blobUrl: "..." }`
4. On failure: `status: "failed"`, `error: "<message>"`

Jobs are stored in a new table `McpJobs` (migration 048):
```
McpJobs:
  id            UNIQUEIDENTIFIER PK
  user_email    NVARCHAR(255)
  tool          NVARCHAR(100)
  status        VARCHAR(10)  -- pending|done|failed
  input_json    NVARCHAR(MAX)
  result_json   NVARCHAR(MAX) NULL
  error_text    NVARCHAR(MAX) NULL
  created_at    DATETIME2
  completed_at  DATETIME2 NULL
```

`mcp_get_job` is the only tool not tied to a single tile — the helper allows any tile-holder to read jobs they themselves created (ownership-checked on `user_email`).

## 9. Per-Resource Scope (cross-cutting)

Some tools naturally constrain to the calling user; some are project- or customer-scoped. The handlers enforce this consistently:

| Tool family | Scoping rule |
|---|---|
| `workspace_*todos\|notes` | `user_email = ctx.userEmail` OR `visibility = 'shared'` |
| `workspace_log_time` | Must reference work-package the user is on the project team for |
| `workspace_get_time_summary` | Caller can see own hours; admins see team summary if scope given |
| `devops_list_my_work_items` | Assigned-to filter = `ctx.userEmail` |
| `devops_get_work_item` / `update` / `clone` | Subject to existing DevOps project visibility (handled by upstream ADO API) |
| `resource_planner_*` | Default `userEmail = ctx.userEmail`. Setting `userEmail = <other>` requires admin role. |
| `projektplaner_*` | All read-only access subject to project visibility (existing rule). `create_snapshot` / `export_ppt` requires being on the project. |
| `diagram_generator_*` | All scoped to `ctx.userEmail`. |

**Reads vs Mutations:** Reads in Workspace are scoped to `own + shared` (i.e. visibility = 'shared' rows are readable by everyone with the tile). Mutations are stricter — `own` only, even on `shared` rows the author keeps exclusive write permission. This avoids the "anyone can edit anyone's shared note" footgun.

Implemented via reusable helpers in `shared/lib/mcp/scope/`:
- `assertReadAccess(ctx, table, rowId)` — own + shared
- `assertOwnership(ctx, table, rowId)` — own only
- `requireAdmin(ctx)` — for cross-user operations (e.g. `resource_planner_*` with foreign `userEmail`)

## 10. Testing & Verification

No test suite (per repo CLAUDE.md). Verification:

1. **`npx tsc --noEmit`** — must stay green per task
2. **MCP Inspector** — initialize → `tools/list` must return 34 tools → call sample tools per feature (1 read + 1 write each)
3. **`scripts/mcp/smoke-tools.sh`** — calls every tool with sensible default args and verifies HTTP 200 or expected 4xx
4. **Manual ownership-bypass test** — try to update another user's todo with a valid token → must return `resource_not_owned`
5. **Rate-limit test** — set `MCP_WRITE_RATE_LIMIT_PER_MIN=3`, call 5 writes → 4th should fail with `rate_limited`
6. **Audit-log spot-check** — `SELECT TOP 50 * FROM KnowledgeApiAuditLog WHERE created_at > DATEADD(MINUTE, -10, GETUTCDATE())`

## 11. Database Changes

| Migration | Purpose |
|---|---|
| `048_mcp_jobs.sql` | New `McpJobs` table for async tool results (see §8) |
| `049_mcp_user_settings.sql` | New dedicated table `McpUserSettings(user_email PK, mcp_enabled BIT NOT NULL DEFAULT 0, updated_at)`. **Backfill:** rows for all existing users that hold the `knowledge` tile get `mcp_enabled = 1` so V1 access is preserved without manual flip. |
| `050_audit_log_v2.sql` | Rename `KnowledgeApiAuditLog` → `McpAuditLog` via `sp_rename` + create view `KnowledgeApiAuditLog` as alias for read-only backward compat. Add columns: `mutation_class` ('read'\|'write'), `resource_type`, `resource_id_hash`. |

Migrations are forward-only; each is idempotent (V1 convention).

**Why a dedicated `McpUserSettings` table rather than a column on a user table:** NextAuth-based apps often don't maintain a first-party `Users` table (auth state is session-managed). A dedicated table keyed by `user_email` is the cleanest place to land per-user MCP flags and any future MCP-specific user prefs (e.g. per-tool opt-outs in V3).

## 12. New / Changed Env-Vars

```
MCP_ENTRA_AUDIENCE              (V1; existing)
MCP_RATE_LIMIT_PER_MIN          (V1; rename → MCP_READ_RATE_LIMIT_PER_MIN, default 60)
MCP_WRITE_RATE_LIMIT_PER_MIN    (V2; default 20)
MCP_JOB_RETENTION_DAYS          (V2; default 7, for McpJobs cleanup)
ENABLE_OPENAPI_SPEC             (V1; existing)
```

Backward-compat: if `MCP_RATE_LIMIT_PER_MIN` is set and `MCP_READ_RATE_LIMIT_PER_MIN` is not, the former is used as read-limit.

## 13. Implementation Milestones (pilot order)

| M | Scope | Tools added | Notes |
|---|---|---|---|
| **M0** | Infrastructure refactor | 0 | Split `tool-descriptions.ts` → `tools/<feature>.ts`, add `TOOL_TILE_MAP`, add ownership helpers, add `mcp_enabled` opt-in flag UI + check. **No behavior change for V1.** |
| **M1** | Workspace | +8 | Highest daily usage, clean CRUD, lowest risk |
| **M2** | DevOps | +6 | Builds on M1 ownership pattern; ADO integration well-understood from existing app |
| **M3** | Resource Planner | +5 | Cross-user (admin) path implemented here |
| **M4** | Projektplaner + async pattern + `mcp_get_job` | +7 | Introduces async job table + polling |
| **M5** | Diagram Generator | +3 | Sync; closes pilot |
| **M6** | Skill auto-sync infra | 0 | Generator script, Stop-hook, pre-push hook, Consumer-Skill rendered, Dev-Skill hand-written |

Each milestone is independently shippable. V1 stays live throughout.

## 14. Open Questions

None blocking. Two non-blockers documented for V3:

1. **Per-tool granular scope** (e.g. `workspace.write` vs `workspace.read` as separate Entra scopes) — useful if external clients want least-privilege tokens. V3 work, requires Entra-side rework.
2. **Redis-based rate-limit + job store** — needed once App Service scales out beyond 1 instance. V3 work, currently no scaling pressure.

## 15. Setup Checklist (post-merge, before live)

1. Run migrations 048, 049, 050 against prod DB via `/api/migrate`
2. Set env-vars `MCP_WRITE_RATE_LIMIT_PER_MIN`, `MCP_JOB_RETENTION_DAYS` on prod App Service
3. Trigger Stop-hook generator once to populate `.claude/skills/mcp-nexus/SKILL.md` + `docs/mcp-tools.md` + OpenAPI
4. Smoke-test each pilot feature via MCP Inspector against prod
5. Update `docs/mcp-client-setup.md` with V2 tool list
6. Notify *new* pilot users (anyone without the `knowledge` tile pre-V2) to flip `mcp_enabled = true` in `/settings`. Existing V1 users are auto-enabled by the backfill in migration 049.

## 16. References

- **V1 spec:** `docs/superpowers/specs/2026-04-17-mcp-server.md`
- **V1 implementation plan:** `docs/superpowers/plans/2026-04-17-mcp-server.md`
- **V1 client setup:** `docs/mcp-client-setup.md`
- **Tile-permission model:** `shared/lib/auth/tile-access.ts`, `WorkspaceTilePermissions` table
- **MCP SDK:** `@modelcontextprotocol/sdk@^1.29.0` — `WebStandardStreamableHTTPServerTransport`
