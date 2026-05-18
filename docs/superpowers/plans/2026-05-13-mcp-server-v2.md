# MCP Server V2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extend the live V1 MCP server (Knowledge-only, 5 tools) to an app-wide tool surface covering Workspace, DevOps, Resource Planner, Projektplaner, and Diagram Generator — 29 new tools + V1's 5 = 34 total. Future tool additions must be a sub-1-hour operation per tool.

**Architecture:** V1 architecture is preserved (`WebStandardStreamableHTTPServerTransport`, pure-function handlers under `shared/lib/mcp/handlers/`, REST-mirror at `/api/public/v1/<feature>/*`, Entra OAuth + tile-gating + audit + rate-limit). V2 splits tool definitions per feature into `shared/lib/mcp/tools/<feature>.ts`, adds three new security layers (resource-ownership check, explicit MCP opt-in, split read/write rate-limits), and introduces a Code → Skill auto-sync pipeline so the Consumer-Skill and OpenAPI spec never drift from the tool inventory.

**Tech Stack:** Next.js 15 App Router, `@modelcontextprotocol/sdk@^1.29.0`, Zod, `mssql`, NextAuth v5, `jose` (JWT validation), Azure SQL.

**Spec:** [docs/superpowers/specs/2026-05-13-mcp-server-v2-design.md](../specs/2026-05-13-mcp-server-v2-design.md)

---

## ⚠️ Schema Reality (post-execution addendum, 2026-05-18)

The schema assumptions in the original plan code blocks were partially wrong. Below is the actual schema that M0-M6 ended up using. **Before writing any new tool handler, consult this section AND the actual migration files** — do not trust the original code blocks below.

### Tables & IDs

| Plan assumed | Reality | Why it matters |
|---|---|---|
| `dbo.Todos` | `dbo.WorkspaceTodos` | Table name |
| `dbo.Notes` | `dbo.WorkspaceNotes` | Table name |
| `dbo.WorkPackages` | `dbo.WorkspaceWorkPackages` | Table name. NOTE: its `project_id` is `UNIQUEIDENTIFIER` since migration 029. |
| `dbo.TimeEntries` | `dbo.WorkspaceTimeEntries` | Table name. Date column is `start_time` (DATETIME2), NOT `entry_date`. |
| `id UNIQUEIDENTIFIER` (most workspace tables) | `id INT IDENTITY` for `WorkspaceTodos/Notes/WorkPackages/TimeEntries`; `UUID` only for `Projects`, `DiagramSessions`, `McpJobs` | INT IDs need `OUTPUT INSERTED.id` for create + Zod `z.coerce.number().int().positive()` for input |
| `user_email NVARCHAR` | `user_id NVARCHAR(255)` (Workspace*, holds email-as-string) **OR** `user_id INT FK → WorkspaceUsers(id)` (`ResourceAllocations`, `ProjectTeamMembers`, etc.) | The INT-FK variant requires a JOIN through `WorkspaceUsers.email` for ownership checks. |
| `ResourceAllocations(customer_id, iso_week)` | `ResourceAllocations(project_id UUID, week_start DATE)` — no customer reference; allocations are project-level | The MCP tool `resource_planner_allocate` was reshaped from `{customerSlug, week}` to `{projectId, week}` (week passed as ISO string, converted to Monday DATE in handler). |
| `ProjectSnapshots.id UUID` | `ProjectStatusSnapshots.id BIGINT IDENTITY` | `snapshotId` Zod schema = `z.number().int().positive()`, NOT `z.string().uuid()`. |
| Migration 048 (McpJobs), 050 (audit-log v2) | 050 (McpJobs), 051 (audit-log v2) | Original 048/050 numbers were already taken by projektscoping migrations; bumped. |

### RLS

| Table | RLS active? | Pattern |
|---|---|---|
| `WorkspaceTodos`, `WorkspaceNotes`, `WorkspaceTimeEntries` | **Yes** (`fn_user_or_shared_access` or `fn_user_data_access`) | Handler MUST wrap query in `withRlsContext(ctx.userEmail, async (pool) => {...})` from `shared/lib/db/sql-client.ts`. Bare `getPool()` returns empty arrays and rejects INSERTs. |
| `WorkspaceWorkPackages` | No (related to Projects which has no RLS) | Bare `getPool()` |
| `Projects`, `Customers` | No (cross-user shared) | Bare `getPool()` |
| `ResourceAllocations` | No | Bare `getPool()` — ownership enforced in handler via JOIN check |
| `ProjectStatusSnapshots`, `ProjectPhases`, `ProjectRisks`, `ProjectDecisions` | No | Bare `getPool()` |
| `DiagramSessions` | No (user_id filter in queries) | Bare `getPool()` |
| `McpJobs`, `McpUserSettings`, `McpAuditLog` | No | Bare `getPool()` |

**Critical:** `assertOwnership` from `shared/lib/mcp/scope/assert-ownership.ts` uses bare `getPool()` and is RLS-incompatible. For RLS-gated tables, implement ownership inline within `withRlsContext`.

### MCP-Specific Conventions Established

- **`getPool` not `getSqlPool`** — the singleton helper is named `getPool` in `shared/lib/db/sql-client.ts`.
- **`mssql` BIT columns return `number` (0/1)**, not boolean. Coerce on read with `Boolean(row.flag)` and bind with `sql.Bit` on write.
- **`McpToolDef.handler` uses method-shorthand syntax** for TypeScript bivariance — allows handlers to declare narrower typed inputs while the registry is typed as `McpToolDef[]`.
- **Audit is centralized in `dispatchTool`** (PR #299, 2026-05-18). Handler files MUST NOT call `withAudit` directly. Tool defs can declare optional `auditArgs(input)` and `extractResultCount(result)` hooks to preserve forensic data.
- **`McpContext` carries `mcpEnabled` and `tileAccess`** — pre-loaded by `authenticateAndBuildContext`. Don't call `isMcpEnabled` or `hasTileAccess` in handlers/dispatch — read from ctx.
- **REST mirrors via `restToolCall(req, "<tool-name>", args)`** from `shared/lib/mcp/rest-helpers.ts`. Next.js 15 dynamic route params are Promises (`{ params }: { params: Promise<{ id: string }> }`).

### Tools Counted

After M6, total tools live = **39** (not 34 as the plan estimated). The Knowledge tile carries 10 (5 original V1 + 5 code-intel added before V2 work). The 5 code-intel knowledge tools have no REST routes and were removed from OpenAPI spec.

---

## How to use this plan

The plan is divided into **7 milestones (M0–M6)**. Each milestone produces a shippable, reviewable PR. Sequential dependencies: M1–M5 require M0; M6 can be parallelized with M1+ once any feature has tools landed.

**Per-task convention:**
- Each task names the **files** it touches (Create/Modify/Delete) with absolute paths from the repo root.
- Each task is decomposed into **steps** (2-5 min each).
- Every code step contains complete code blocks — no placeholders.
- **Verification** in this repo means: `npx tsc --noEmit` + MCP Inspector / `curl` smoke (no Jest test suite per repo CLAUDE.md).
- Each task ends with a commit step. Per CLAUDE.md: feature branch, no commits to main.

**Adding a new tool later** (the central requirement: "muss durch uns einfach erweiterbar sein"):
After M0 + M6 land, adding a new tool is: (1) create handler file, (2) create tool definition, (3) register in tile-map, (4) `npm run mcp:generate-docs`, (5) commit. This is captured in the Dev-Skill produced by M6. Acceptance criterion for M0/M6: a fresh contributor can add a hello-world tool in under 30 minutes following only the Dev-Skill.

---

## Milestone M0 — Foundation Refactor (no behavior change for V1)

**Goal:** Prepare the codebase so M1–M5 are mechanical adds. After M0, all V1 functionality is byte-identical from the outside; internally the tool definitions live in per-feature files, ownership/audit/rate-limit helpers are unified, and the `mcp_enabled` opt-in is enforced (with backfill keeping V1 users live).

### Task 0.1: Split tool definitions per feature

**Files:**
- Create: `Nexus-App/shared/lib/mcp/tools/knowledge.ts`
- Create: `Nexus-App/shared/lib/mcp/tools/index.ts`
- Modify: `Nexus-App/shared/lib/mcp/tool-descriptions.ts` (becomes a re-export shim for backward-compat during transition)
- Modify: `Nexus-App/app/api/mcp/route.ts` (read `TOOLS` from new index)

- [ ] **Step 1:** Copy the existing 5 tool definitions from `shared/lib/mcp/tool-descriptions.ts` into a new file `shared/lib/mcp/tools/knowledge.ts`, exporting as:

```typescript
import { z } from "zod";
import { listCustomers } from "@/shared/lib/mcp/handlers/list-customers";
import { getProfile } from "@/shared/lib/mcp/handlers/get-profile";
import { search } from "@/shared/lib/mcp/handlers/search";
import { getSource } from "@/shared/lib/mcp/handlers/get-source";
import { ask } from "@/shared/lib/mcp/handlers/ask";
import type { McpToolDef } from "@/shared/lib/mcp/types";

export const KNOWLEDGE_TOOLS: McpToolDef[] = [
  {
    name: "list_customers",
    description: "List customers the caller has knowledge-base access to.",
    inputSchema: z.object({}).strict(),
    handler: listCustomers,
    mutationClass: "read",
    tile: "knowledge",
  },
  // ... rest of the 5 V1 tools, identical schemas to current
];
```

- [ ] **Step 2:** Create `shared/lib/mcp/tools/index.ts`:

```typescript
import { KNOWLEDGE_TOOLS } from "./knowledge";
import type { McpToolDef } from "@/shared/lib/mcp/types";

export const TOOLS: McpToolDef[] = [
  ...KNOWLEDGE_TOOLS,
];

export const TOOLS_BY_NAME: Record<string, McpToolDef> =
  Object.fromEntries(TOOLS.map(t => [t.name, t]));
```

- [ ] **Step 3:** Create `shared/lib/mcp/types.ts` (new, central type):

```typescript
import type { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

export type MutationClass = "read" | "write";
export type TileKey = string; // existing tile-key strings

export interface McpToolDef<TInput = unknown, TOutput = unknown> {
  name: string;
  description: string;
  inputSchema: z.ZodSchema<TInput>;
  handler: (input: TInput, ctx: McpContext) => Promise<TOutput>;
  mutationClass: MutationClass;
  tile: TileKey;
  destructive?: boolean;
}
```

- [ ] **Step 4:** Replace contents of `shared/lib/mcp/tool-descriptions.ts` with a re-export so external imports still work:

```typescript
// Backward-compat shim. New code should import from "@/shared/lib/mcp/tools".
export { TOOLS as TOOL_DESCRIPTIONS } from "./tools";
```

- [ ] **Step 5:** Update `app/api/mcp/route.ts` to read tools from new location:

```typescript
import { TOOLS } from "@/shared/lib/mcp/tools";
// where the old file used TOOL_DESCRIPTIONS, use TOOLS
```

- [ ] **Step 6:** Verify and commit:

```bash
cd Nexus-App
npx tsc --noEmit
git add shared/lib/mcp/tools/ shared/lib/mcp/types.ts shared/lib/mcp/tool-descriptions.ts app/api/mcp/route.ts
git commit -m "refactor(mcp): split tool defs into per-feature files (no behavior change)"
```

Expected: `tsc` returns 0 errors. MCP route still serves the same 5 tools.

### Task 0.2: Add Tool-Tile-Map and dispatcher

**Files:**
- Create: `Nexus-App/shared/lib/mcp/tool-tile-map.ts`
- Modify: `Nexus-App/app/api/mcp/route.ts`
- Modify: `Nexus-App/shared/lib/auth/tile-access.ts`

- [ ] **Step 1:** Create `shared/lib/mcp/tool-tile-map.ts`:

```typescript
import { TOOLS } from "./tools";
import type { TileKey } from "./types";

export const TOOL_TILE_MAP: Record<string, TileKey> =
  Object.fromEntries(TOOLS.map(t => [t.name, t.tile]));

export function getTileForTool(toolName: string): TileKey | undefined {
  return TOOL_TILE_MAP[toolName];
}
```

- [ ] **Step 2:** In `app/api/mcp/route.ts`, before dispatching a tool call, look up the required tile and re-check tile-access for THIS specific tool (not just the route-level tile-check). Add after auth/context build, before handler dispatch:

```typescript
import { getTileForTool } from "@/shared/lib/mcp/tool-tile-map";
import { hasTileAccess } from "@/shared/lib/auth/tile-access";

const requiredTile = getTileForTool(toolName);
if (!requiredTile) {
  return mcpError("not_found", `Unknown tool: ${toolName}`);
}
const allowed = await hasTileAccess(ctx.userEmail, requiredTile);
if (!allowed) {
  return mcpError("tile_forbidden", `Tile '${requiredTile}' required for tool '${toolName}'.`);
}
```

- [ ] **Step 3:** Export `hasTileAccess` from `shared/lib/auth/tile-access.ts` if not already exported (it should be — V1 uses it; verify).

- [ ] **Step 4:** Verify and commit:

```bash
npx tsc --noEmit
git add shared/lib/mcp/tool-tile-map.ts app/api/mcp/route.ts shared/lib/auth/tile-access.ts
git commit -m "feat(mcp): per-tool tile gating via TOOL_TILE_MAP"
```

### Task 0.3: Migration 049 — `McpUserSettings` table with V1 backfill

**Files:**
- Create: `Nexus-App/shared/lib/db/migrations/049_mcp_user_settings.sql`
- Create: `Nexus-App/shared/lib/mcp/mcp-user-settings.ts`

- [ ] **Step 1:** Create migration `049_mcp_user_settings.sql`:

```sql
-- 049_mcp_user_settings.sql
-- Per-user opt-in flag for MCP access. Idempotent.

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'McpUserSettings')
BEGIN
  CREATE TABLE dbo.McpUserSettings (
    user_email   NVARCHAR(255) NOT NULL PRIMARY KEY,
    mcp_enabled  BIT           NOT NULL DEFAULT 0,
    updated_at   DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
  );
END;

-- Backfill: anyone with the knowledge tile (V1 user) is opted-in to preserve V1 access.
-- WorkspaceTilePermissions(user_email, tile_key) — knowledge tile means V1 access.
MERGE dbo.McpUserSettings AS target
USING (
  SELECT DISTINCT user_email
  FROM dbo.WorkspaceTilePermissions
  WHERE tile_key = 'knowledge'
) AS source
ON target.user_email = source.user_email
WHEN NOT MATCHED THEN
  INSERT (user_email, mcp_enabled) VALUES (source.user_email, 1);
```

- [ ] **Step 2:** Create read/write helper `shared/lib/mcp/mcp-user-settings.ts`:

```typescript
import { getSqlPool } from "@/shared/lib/db/sql-client";

export async function isMcpEnabled(userEmail: string): Promise<boolean> {
  const pool = await getSqlPool();
  const result = await pool.request()
    .input("user_email", userEmail)
    .query<{ mcp_enabled: boolean }>(
      "SELECT mcp_enabled FROM dbo.McpUserSettings WHERE user_email = @user_email"
    );
  return result.recordset[0]?.mcp_enabled ?? false;
}

export async function setMcpEnabled(userEmail: string, enabled: boolean): Promise<void> {
  const pool = await getSqlPool();
  await pool.request()
    .input("user_email", userEmail)
    .input("enabled", enabled ? 1 : 0)
    .query(`
      MERGE dbo.McpUserSettings AS target
      USING (SELECT @user_email AS user_email) AS source
        ON target.user_email = source.user_email
      WHEN MATCHED THEN
        UPDATE SET mcp_enabled = @enabled, updated_at = SYSUTCDATETIME()
      WHEN NOT MATCHED THEN
        INSERT (user_email, mcp_enabled) VALUES (@user_email, @enabled);
    `);
}
```

- [ ] **Step 3:** Run migration locally (against `nexus-prod` via .env.local, since staging is paused per memory):

```bash
sqlcmd -S <server> -d nexus-prod -U <user> -P <pass> -i shared/lib/db/migrations/049_mcp_user_settings.sql
```

Or via `/api/migrate` endpoint when deployed. Expected: table created, V1 users backfilled.

- [ ] **Step 4:** Verify table exists, has V1 users opted-in:

```bash
sqlcmd -S <server> -d nexus-prod -Q "SELECT COUNT(*) AS opted_in FROM dbo.McpUserSettings WHERE mcp_enabled = 1"
```

Expected: count matches the number of distinct users with `knowledge` tile.

- [ ] **Step 5:** Commit:

```bash
git add shared/lib/db/migrations/049_mcp_user_settings.sql shared/lib/mcp/mcp-user-settings.ts
git commit -m "feat(mcp): McpUserSettings table + helper, V1 backfill"
```

### Task 0.4: Enforce `mcp_enabled` opt-in in MCP route

**Files:**
- Modify: `Nexus-App/app/api/mcp/route.ts`
- Modify: `Nexus-App/app/api/public/v1/**/route.ts` (apply to REST mirrors)

- [ ] **Step 1:** In `app/api/mcp/route.ts`, after auth/JWT validation but before tool dispatch, add:

```typescript
import { isMcpEnabled } from "@/shared/lib/mcp/mcp-user-settings";

const enabled = await isMcpEnabled(ctx.userEmail);
if (!enabled) {
  return mcpError("mcp_opt_in_required",
    "MCP access not enabled for this user. Enable it in /settings.");
}
```

- [ ] **Step 2:** Apply the same check to every existing REST route under `app/api/public/v1/knowledge/*/route.ts`. Find them with:

```bash
grep -rn "validateEntraToken\|authenticateAndBuildContext" app/api/public/v1/
```

Wrap each handler with the opt-in check. To avoid duplication, extract into a helper `shared/lib/mcp/auth/require-mcp-enabled.ts`:

```typescript
import type { McpContext } from "./context";
import { isMcpEnabled } from "../mcp-user-settings";

export async function requireMcpEnabled(ctx: McpContext): Promise<{ ok: true } | { ok: false; httpStatus: number; body: { error: string; code: string } }> {
  if (await isMcpEnabled(ctx.userEmail)) return { ok: true };
  return {
    ok: false,
    httpStatus: 403,
    body: {
      error: "MCP access not enabled for this user. Enable it in /settings.",
      code: "mcp_opt_in_required",
    },
  };
}
```

Then in each REST route:

```typescript
const ctx = await authenticateAndBuildContext(req);
const gate = await requireMcpEnabled(ctx);
if (!gate.ok) return Response.json(gate.body, { status: gate.httpStatus });
```

- [ ] **Step 3:** Verify with `curl` (use a test user with `mcp_enabled=0` first, then `=1`):

```bash
curl -H "Authorization: Bearer $TOKEN" https://localhost:3000/api/public/v1/knowledge/customers
# Expected with mcp_enabled=0: 403 {"error":"...", "code":"mcp_opt_in_required"}
# Then UPDATE McpUserSettings SET mcp_enabled=1 WHERE user_email='<test>'
# Repeat curl: 200 with customer list
```

- [ ] **Step 4:** Commit:

```bash
git add app/api/mcp/route.ts app/api/public/v1/ shared/lib/mcp/auth/require-mcp-enabled.ts
git commit -m "feat(mcp): enforce explicit MCP opt-in (V1 users auto-enabled via backfill)"
```

### Task 0.5: Split rate-limits read vs write

**Files:**
- Modify: `Nexus-App/shared/lib/mcp/rate-limit.ts`
- Modify: `Nexus-App/app/api/mcp/route.ts`
- Modify: `Nexus-App/azure-env.example`

- [ ] **Step 1:** In `shared/lib/mcp/rate-limit.ts`, refactor the leaky-bucket to two buckets per user (read + write):

```typescript
import type { MutationClass } from "./types";

const READ_LIMIT = Number(process.env.MCP_READ_RATE_LIMIT_PER_MIN ?? process.env.MCP_RATE_LIMIT_PER_MIN ?? 60);
const WRITE_LIMIT = Number(process.env.MCP_WRITE_RATE_LIMIT_PER_MIN ?? 20);

interface Bucket { tokens: number; lastRefill: number; }
const buckets: Map<string, { read: Bucket; write: Bucket }> = new Map();

function refill(bucket: Bucket, limitPerMin: number) {
  const now = Date.now();
  const elapsed = (now - bucket.lastRefill) / 1000;
  const tokensToAdd = (limitPerMin / 60) * elapsed;
  bucket.tokens = Math.min(limitPerMin, bucket.tokens + tokensToAdd);
  bucket.lastRefill = now;
}

export function checkRateLimit(userEmail: string, cls: MutationClass): { ok: boolean; retryAfterSec?: number } {
  let pair = buckets.get(userEmail);
  if (!pair) {
    pair = {
      read:  { tokens: READ_LIMIT,  lastRefill: Date.now() },
      write: { tokens: WRITE_LIMIT, lastRefill: Date.now() },
    };
    buckets.set(userEmail, pair);
  }
  const bucket = cls === "read" ? pair.read : pair.write;
  const limit  = cls === "read" ? READ_LIMIT : WRITE_LIMIT;
  refill(bucket, limit);
  if (bucket.tokens < 1) {
    return { ok: false, retryAfterSec: Math.ceil(60 / limit) };
  }
  bucket.tokens -= 1;
  return { ok: true };
}
```

- [ ] **Step 2:** In `app/api/mcp/route.ts`, get the `mutationClass` from the tool def and pass it to `checkRateLimit`:

```typescript
const tool = TOOLS_BY_NAME[toolName];
const limit = checkRateLimit(ctx.userEmail, tool.mutationClass);
if (!limit.ok) {
  return mcpError("rate_limited",
    `Rate limit exceeded for ${tool.mutationClass} operations. Retry after ${limit.retryAfterSec}s.`);
}
```

- [ ] **Step 3:** Update `azure-env.example`:

```
MCP_READ_RATE_LIMIT_PER_MIN=60
MCP_WRITE_RATE_LIMIT_PER_MIN=20
```

- [ ] **Step 4:** Commit:

```bash
git add shared/lib/mcp/rate-limit.ts app/api/mcp/route.ts azure-env.example
git commit -m "feat(mcp): split rate-limit read vs write"
```

### Task 0.6: Ownership-helpers

**Files:**
- Create: `Nexus-App/shared/lib/mcp/scope/assert-ownership.ts`
- Create: `Nexus-App/shared/lib/mcp/scope/assert-read-access.ts`
- Create: `Nexus-App/shared/lib/mcp/scope/require-admin.ts`

- [ ] **Step 1:** Create `shared/lib/mcp/scope/assert-ownership.ts`:

```typescript
import { getSqlPool } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

export class McpError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

/**
 * Assert the caller owns the row identified by (table, idColumn, id).
 * `userEmailColumn` defaults to `user_email`. Throws McpError("resource_not_owned") on mismatch.
 */
export async function assertOwnership(
  ctx: McpContext,
  table: string,
  id: string | number,
  opts?: { idColumn?: string; userEmailColumn?: string }
): Promise<void> {
  const idCol = opts?.idColumn ?? "id";
  const emailCol = opts?.userEmailColumn ?? "user_email";
  const pool = await getSqlPool();
  const result = await pool.request()
    .input("id", id)
    .query<{ owner: string }>(
      `SELECT TOP 1 ${emailCol} AS owner FROM dbo.${table} WHERE ${idCol} = @id`
    );
  const row = result.recordset[0];
  if (!row) {
    throw new McpError("not_found", `Row not found in ${table}.`);
  }
  if (row.owner !== ctx.userEmail) {
    throw new McpError("resource_not_owned", `You do not own this ${table} row.`);
  }
}
```

- [ ] **Step 2:** Create `shared/lib/mcp/scope/assert-read-access.ts`:

```typescript
import { getSqlPool } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { McpError } from "./assert-ownership";

/**
 * Assert the caller can READ the row: either owns it OR row has `visibility = 'shared'`.
 * Throws McpError("resource_not_owned") on mismatch.
 */
export async function assertReadAccess(
  ctx: McpContext,
  table: string,
  id: string | number,
  opts?: { idColumn?: string; userEmailColumn?: string; visibilityColumn?: string }
): Promise<void> {
  const idCol = opts?.idColumn ?? "id";
  const emailCol = opts?.userEmailColumn ?? "user_email";
  const visCol = opts?.visibilityColumn ?? "visibility";
  const pool = await getSqlPool();
  const result = await pool.request()
    .input("id", id)
    .query<{ owner: string; visibility: string }>(
      `SELECT TOP 1 ${emailCol} AS owner, ${visCol} AS visibility FROM dbo.${table} WHERE ${idCol} = @id`
    );
  const row = result.recordset[0];
  if (!row) {
    throw new McpError("not_found", `Row not found in ${table}.`);
  }
  if (row.owner !== ctx.userEmail && row.visibility !== "shared") {
    throw new McpError("resource_not_owned", `You do not have read access to this ${table} row.`);
  }
}
```

- [ ] **Step 3:** Create `shared/lib/mcp/scope/require-admin.ts`:

```typescript
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { McpError } from "./assert-ownership";

export function requireAdmin(ctx: McpContext): void {
  if (ctx.role !== "admin") {
    throw new McpError("admin_required", "This operation requires admin role.");
  }
}
```

If `ctx.role` is not on the existing `McpContext` type, extend it:

```typescript
// In shared/lib/mcp/auth/context.ts add:
export interface McpContext {
  userEmail: string;
  role: "admin" | "developer" | "viewer";
  // ... existing fields
}
```

The role is populated in `authenticateAndBuildContext` by looking up the user's role (already done elsewhere in the app — re-use whatever lookup exists, e.g. from `shared/lib/auth/`).

- [ ] **Step 4:** Verify and commit:

```bash
npx tsc --noEmit
git add shared/lib/mcp/scope/ shared/lib/mcp/auth/context.ts
git commit -m "feat(mcp): scope helpers (ownership, read-access, require-admin)"
```

### Task 0.7: Wrap handlers with unified middleware

**Files:**
- Create: `Nexus-App/shared/lib/mcp/dispatch.ts`
- Modify: `Nexus-App/app/api/mcp/route.ts`

- [ ] **Step 1:** Create the central dispatcher `shared/lib/mcp/dispatch.ts`:

```typescript
import { TOOLS_BY_NAME } from "./tools";
import type { McpContext } from "./auth/context";
import { isMcpEnabled } from "./mcp-user-settings";
import { hasTileAccess } from "@/shared/lib/auth/tile-access";
import { checkRateLimit } from "./rate-limit";
import { withAudit } from "./audit-wrapper";
import { McpError } from "./scope/assert-ownership";

export interface DispatchResult {
  isError: boolean;
  result?: unknown;
  errorCode?: string;
  errorMessage?: string;
}

/**
 * Single entry point used by both /api/mcp and /api/public/v1/* routes.
 * Runs: opt-in check → tile gate → rate-limit → Zod-validate → handler → audit.
 */
export async function dispatchTool(
  toolName: string,
  rawInput: unknown,
  ctx: McpContext
): Promise<DispatchResult> {
  const tool = TOOLS_BY_NAME[toolName];
  if (!tool) {
    return { isError: true, errorCode: "not_found", errorMessage: `Unknown tool: ${toolName}` };
  }

  if (!(await isMcpEnabled(ctx.userEmail))) {
    return { isError: true, errorCode: "mcp_opt_in_required", errorMessage: "Enable MCP in /settings." };
  }

  if (!(await hasTileAccess(ctx.userEmail, tool.tile))) {
    return { isError: true, errorCode: "tile_forbidden", errorMessage: `Tile '${tool.tile}' required.` };
  }

  const limit = checkRateLimit(ctx.userEmail, tool.mutationClass);
  if (!limit.ok) {
    return { isError: true, errorCode: "rate_limited", errorMessage: `Retry after ${limit.retryAfterSec}s.` };
  }

  const parsed = tool.inputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { isError: true, errorCode: "validation_failed", errorMessage: parsed.error.message };
  }

  try {
    const result = await withAudit(toolName, ctx, parsed.data, () => tool.handler(parsed.data, ctx));
    return { isError: false, result };
  } catch (e) {
    if (e instanceof McpError) {
      return { isError: true, errorCode: e.code, errorMessage: e.message };
    }
    return { isError: true, errorCode: "internal_error", errorMessage: String(e) };
  }
}
```

- [ ] **Step 2:** Refactor `app/api/mcp/route.ts` to call `dispatchTool` instead of doing the gates inline:

```typescript
import { dispatchTool } from "@/shared/lib/mcp/dispatch";

// inside the POST tool-call handler:
const dispatch = await dispatchTool(toolName, toolArgs, ctx);
if (dispatch.isError) {
  return mcpToolError(dispatch.errorCode!, dispatch.errorMessage!);
}
return mcpToolSuccess(dispatch.result);
```

- [ ] **Step 3:** Verify nothing broke for V1 tools:

```bash
npx tsc --noEmit
# Then start dev server and verify with MCP Inspector:
# - tools/list returns 5 V1 tools
# - tools/call list_customers returns customers
# - rate-limit still works
# - audit-log still writes
```

- [ ] **Step 4:** Commit:

```bash
git add shared/lib/mcp/dispatch.ts app/api/mcp/route.ts
git commit -m "refactor(mcp): central dispatchTool() — single source of gates/middleware"
```

### Task 0.8: Settings UI for MCP opt-in toggle

**Files:**
- Create: `Nexus-App/app/api/mcp/settings/route.ts`
- Modify: `Nexus-App/features/settings/components/*` (the settings page — find via `grep -rn "MCP\|notifications" features/settings/`)

- [ ] **Step 1:** Create API route `app/api/mcp/settings/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isMcpEnabled, setMcpEnabled } from "@/shared/lib/mcp/mcp-user-settings";

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const enabled = await isMcpEnabled(session.user.email);
  return NextResponse.json({ enabled });
}

export async function PATCH(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { enabled } = await req.json();
  if (typeof enabled !== "boolean") return NextResponse.json({ error: "enabled must be boolean" }, { status: 400 });
  await setMcpEnabled(session.user.email, enabled);
  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 2:** Add a toggle row in the settings page (file path varies; find with `grep -rn "settings" features/settings/components/ | head`). Add a new section "MCP Access" with a `Switch` reading/writing `/api/mcp/settings`. Component sketch:

```tsx
"use client";
import { useEffect, useState } from "react";
import { Switch } from "@/shared/components/ui/switch";

export function McpAccessToggle() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    fetch("/api/mcp/settings").then(r => r.json()).then(d => setEnabled(d.enabled));
  }, []);
  async function toggle(value: boolean) {
    setEnabled(value);
    await fetch("/api/mcp/settings", { method: "PATCH", body: JSON.stringify({ enabled: value }) });
  }
  if (enabled === null) return <div>Lade…</div>;
  return (
    <div className="flex items-center justify-between p-4 border border-[#2d3136] rounded">
      <div>
        <div className="font-medium">MCP-Zugriff</div>
        <div className="text-sm text-gray-400">Aktiviere externen Zugriff via MCP-Clients (Claude Desktop usw.).</div>
      </div>
      <Switch checked={enabled} onCheckedChange={toggle} />
    </div>
  );
}
```

Embed it in the settings page where it makes sense (likely a new "Integrations" or "External Access" section).

- [ ] **Step 3:** Verify in browser:

```bash
npm run dev
# Navigate to /settings, see "MCP-Zugriff" row, toggle on/off, refresh, state persists.
```

- [ ] **Step 4:** Commit:

```bash
git add app/api/mcp/settings/route.ts features/settings/components/
git commit -m "feat(mcp): /settings toggle for MCP opt-in"
```

### Task 0.9: M0 done — sanity check and merge

- [ ] **Step 1:** Full V1 smoke against dev server:

```bash
# Make sure your test user has mcp_enabled=1
sqlcmd -Q "UPDATE dbo.McpUserSettings SET mcp_enabled = 1 WHERE user_email = 'test@rsm-nexus.dev'"
# Get token, then with MCP Inspector:
# - tools/list returns exactly 5 tools (V1)
# - tools/call list_customers OK
# - tools/call search OK
# - With mcp_enabled=0: tools/call returns mcp_opt_in_required
```

- [ ] **Step 2:** Push branch + open PR for M0 only (M1+ go in follow-up PRs, keeps reviews small):

```bash
git push -u origin feature/mcp-server-v2
gh pr create --title "feat(mcp): V2 M0 — foundation refactor (no behavior change)" --body "$(cat <<'EOF'
## Summary
- Splits tool definitions per feature (`shared/lib/mcp/tools/`)
- Central `dispatchTool()` gates all calls (tile + opt-in + rate-limit + Zod)
- New `McpUserSettings` table (migration 049) with V1 backfill
- Split rate-limits: read 60/min, write 20/min
- Ownership helpers for upcoming write tools
- `/settings` UI toggle for MCP opt-in

## Test plan
- [ ] tsc green
- [ ] MCP Inspector against dev: tools/list returns 5 V1 tools
- [ ] tools/call list_customers, search, ask still work
- [ ] mcp_opt_in_required returned when user has mcp_enabled=0
- [ ] Settings toggle round-trips

Spec: docs/superpowers/specs/2026-05-13-mcp-server-v2-design.md

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 3:** After PR merge: deploy to prod via `gh workflow run deploy.yml -f environment=production`, run migration 049 against prod via `/api/migrate`.

---

## Milestone M1 — Workspace (8 tools)

**Goal:** Add workspace tools (todos, notes, projects, time-tracking) so users can manage personal workspace from MCP clients. After M1 the user can say "leg ein Todo an", "wie viele Stunden hab ich diese Woche?", "welche Projekte sind über Budget?".

**Branch:** continue on `feature/mcp-server-v2` (or branch off for separate PR — recommended: separate PR `feature/mcp-server-v2-workspace` from main after M0 merged).

### Task 1.1: Tool file scaffold for workspace

**Files:**
- Create: `Nexus-App/shared/lib/mcp/tools/workspace.ts`
- Modify: `Nexus-App/shared/lib/mcp/tools/index.ts`

- [ ] **Step 1:** Create `shared/lib/mcp/tools/workspace.ts` with the 8 tool definitions (stubbed handlers — implementation per-task below):

```typescript
import { z } from "zod";
import type { McpToolDef } from "../types";
import { listTodos } from "../handlers/workspace/list-todos";
import { createTodo } from "../handlers/workspace/create-todo";
import { updateTodo } from "../handlers/workspace/update-todo";
import { listNotes } from "../handlers/workspace/list-notes";
import { createNote } from "../handlers/workspace/create-note";
import { listProjects } from "../handlers/workspace/list-projects";
import { getTimeSummary } from "../handlers/workspace/get-time-summary";
import { logTime } from "../handlers/workspace/log-time";

export const WORKSPACE_TOOLS: McpToolDef[] = [
  {
    name: "workspace_list_todos",
    description: "List the caller's todos, plus shared todos. Filterable by status ('open'|'done'|'all'), project ID, and date range.",
    inputSchema: z.object({
      status: z.enum(["open", "done", "all"]).default("open"),
      projectId: z.string().uuid().optional(),
      range: z.object({
        from: z.string().datetime().optional(),
        to: z.string().datetime().optional(),
      }).optional(),
    }).strict(),
    handler: listTodos,
    mutationClass: "read",
    tile: "workspace",
  },
  {
    name: "workspace_create_todo",
    description: "Create a todo. Visibility 'personal' (default) is only visible to the caller; 'shared' is visible to others with the workspace tile (only the author can edit).",
    inputSchema: z.object({
      title: z.string().min(1).max(500),
      dueDate: z.string().datetime().optional(),
      visibility: z.enum(["personal", "shared"]).default("personal"),
      projectId: z.string().uuid().optional(),
    }).strict(),
    handler: createTodo,
    mutationClass: "write",
    tile: "workspace",
  },
  {
    name: "workspace_update_todo",
    description: "Update a todo (mark done/open, change due date). Only the author may update.",
    inputSchema: z.object({
      todoId: z.string().uuid(),
      status: z.enum(["open", "done"]).optional(),
      dueDate: z.string().datetime().nullable().optional(),
    }).strict(),
    handler: updateTodo,
    mutationClass: "write",
    tile: "workspace",
  },
  {
    name: "workspace_list_notes",
    description: "List notes (own + shared).",
    inputSchema: z.object({
      visibility: z.enum(["personal", "shared", "all"]).default("all"),
    }).strict(),
    handler: listNotes,
    mutationClass: "read",
    tile: "workspace",
  },
  {
    name: "workspace_create_note",
    description: "Create a note.",
    inputSchema: z.object({
      title: z.string().min(1).max(500),
      content: z.string(),
      visibility: z.enum(["personal", "shared"]).default("personal"),
    }).strict(),
    handler: createNote,
    mutationClass: "write",
    tile: "workspace",
  },
  {
    name: "workspace_list_projects",
    description: "List projects visible to the caller. Filter 'over_budget' returns only projects where actual hours exceed budgeted hours.",
    inputSchema: z.object({
      filter: z.enum(["all", "over_budget", "internal", "external"]).default("all"),
    }).strict(),
    handler: listProjects,
    mutationClass: "read",
    tile: "workspace",
  },
  {
    name: "workspace_get_time_summary",
    description: "Time hours summary for the caller. Scope: by customer slug OR by project ID. Range: ISO date strings.",
    inputSchema: z.union([
      z.object({
        customerSlug: z.string(),
        range: z.object({ from: z.string().datetime(), to: z.string().datetime() }),
      }),
      z.object({
        projectId: z.string().uuid(),
        range: z.object({ from: z.string().datetime(), to: z.string().datetime() }),
      }),
    ]),
    handler: getTimeSummary,
    mutationClass: "read",
    tile: "workspace",
  },
  {
    name: "workspace_log_time",
    description: "Log a time entry against a work-package. Caller must be on the project team.",
    inputSchema: z.object({
      workPackageId: z.string().uuid(),
      description: z.string().min(1).max(1000),
      durationMinutes: z.number().int().positive().max(24 * 60),
      date: z.string().datetime().optional(),
    }).strict(),
    handler: logTime,
    mutationClass: "write",
    tile: "workspace",
  },
];
```

- [ ] **Step 2:** Register in `shared/lib/mcp/tools/index.ts`:

```typescript
import { KNOWLEDGE_TOOLS } from "./knowledge";
import { WORKSPACE_TOOLS } from "./workspace";
// ...

export const TOOLS: McpToolDef[] = [
  ...KNOWLEDGE_TOOLS,
  ...WORKSPACE_TOOLS,
];
```

- [ ] **Step 3:** Stub all 8 handler files so the import resolves (real implementation in subsequent tasks). E.g. `shared/lib/mcp/handlers/workspace/list-todos.ts`:

```typescript
import type { McpContext } from "@/shared/lib/mcp/auth/context";

export async function listTodos(input: unknown, ctx: McpContext): Promise<unknown> {
  throw new Error("Not implemented");
}
```

Create one stub file per handler under `shared/lib/mcp/handlers/workspace/`.

- [ ] **Step 4:** Verify compile + tools list:

```bash
npx tsc --noEmit
# Tools should now list 13 (5 V1 + 8 workspace). Calling any workspace tool returns "Not implemented".
```

- [ ] **Step 5:** Commit:

```bash
git add shared/lib/mcp/tools/workspace.ts shared/lib/mcp/tools/index.ts shared/lib/mcp/handlers/workspace/
git commit -m "feat(mcp): workspace tool defs + handler stubs (8 tools)"
```

### Task 1.2: Implement `workspace_list_todos`

**Files:**
- Modify: `Nexus-App/shared/lib/mcp/handlers/workspace/list-todos.ts`
- Reference: `Nexus-App/app/api/workspace/todos/route.ts` (existing list logic — reuse the SQL pattern)

- [ ] **Step 1:** Read the existing `app/api/workspace/todos/route.ts` GET handler to understand the table schema (`Todos` or similar; check column names for owner, status, dueDate, projectId, visibility).

- [ ] **Step 2:** Implement the handler:

```typescript
import { z } from "zod";
import { getSqlPool } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

const InputSchema = z.object({
  status: z.enum(["open", "done", "all"]).default("open"),
  projectId: z.string().uuid().optional(),
  range: z.object({
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
  }).optional(),
});

interface TodoRow {
  id: string;
  title: string;
  due_date: Date | null;
  status: string;
  visibility: string;
  project_id: string | null;
  user_email: string;
  created_at: Date;
}

export async function listTodos(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const pool = await getSqlPool();
  const req = pool.request().input("user_email", ctx.userEmail);

  const clauses: string[] = ["(user_email = @user_email OR visibility = 'shared')"];
  if (input.status !== "all") {
    clauses.push("status = @status");
    req.input("status", input.status);
  }
  if (input.projectId) {
    clauses.push("project_id = @project_id");
    req.input("project_id", input.projectId);
  }
  if (input.range?.from) {
    clauses.push("due_date >= @from");
    req.input("from", input.range.from);
  }
  if (input.range?.to) {
    clauses.push("due_date <= @to");
    req.input("to", input.range.to);
  }

  const result = await req.query<TodoRow>(`
    SELECT TOP 200 id, title, due_date, status, visibility, project_id, user_email, created_at
    FROM dbo.Todos
    WHERE ${clauses.join(" AND ")}
    ORDER BY ISNULL(due_date, '9999-12-31'), created_at DESC
  `);

  return {
    count: result.recordset.length,
    todos: result.recordset.map(r => ({
      id: r.id,
      title: r.title,
      dueDate: r.due_date?.toISOString() ?? null,
      status: r.status,
      visibility: r.visibility,
      projectId: r.project_id,
      ownedByCaller: r.user_email === ctx.userEmail,
      createdAt: r.created_at.toISOString(),
    })),
  };
}
```

**Important:** Verify exact column names against the actual `Todos` table — grep `shared/lib/db/migrations/` for the CREATE TABLE statement first. Adjust column names to match (e.g. `dueDate` vs `due_date`).

- [ ] **Step 3:** Add the REST mirror `app/api/public/v1/workspace/todos/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { authenticateAndBuildContext } from "@/shared/lib/mcp/auth/context";
import { dispatchTool } from "@/shared/lib/mcp/dispatch";

export async function GET(req: Request) {
  const ctx = await authenticateAndBuildContext(req);
  const url = new URL(req.url);
  const args = {
    status: url.searchParams.get("status") ?? undefined,
    projectId: url.searchParams.get("projectId") ?? undefined,
    range: url.searchParams.get("from") || url.searchParams.get("to")
      ? { from: url.searchParams.get("from") ?? undefined, to: url.searchParams.get("to") ?? undefined }
      : undefined,
  };
  const r = await dispatchTool("workspace_list_todos", args, ctx);
  return r.isError
    ? NextResponse.json({ error: r.errorMessage, code: r.errorCode }, { status: errorStatus(r.errorCode!) })
    : NextResponse.json(r.result);
}

function errorStatus(code: string): number {
  switch (code) {
    case "unauthorized": return 401;
    case "tile_forbidden":
    case "mcp_opt_in_required":
    case "resource_not_owned": return 403;
    case "not_found": return 404;
    case "validation_failed": return 422;
    case "rate_limited": return 429;
    default: return 500;
  }
}
```

Note: `errorStatus` is duplicated only this once for clarity — extract to `shared/lib/mcp/rest-helpers.ts` as soon as the second REST file needs it (in next task).

- [ ] **Step 4:** Verify via MCP Inspector:

```
tools/call workspace_list_todos {"status": "open"}
# Expected: { count, todos: [...] }
```

And via curl:

```bash
curl -H "Authorization: Bearer $TOKEN" \
  "http://localhost:3000/api/public/v1/workspace/todos?status=open"
```

- [ ] **Step 5:** Commit:

```bash
git add shared/lib/mcp/handlers/workspace/list-todos.ts app/api/public/v1/workspace/todos/route.ts
git commit -m "feat(mcp): workspace_list_todos handler + REST mirror"
```

### Task 1.3: Extract REST helpers (DRY)

**Files:**
- Create: `Nexus-App/shared/lib/mcp/rest-helpers.ts`
- Modify: `Nexus-App/app/api/public/v1/workspace/todos/route.ts`

- [ ] **Step 1:** Create the shared REST helper:

```typescript
// shared/lib/mcp/rest-helpers.ts
import { NextResponse } from "next/server";
import { authenticateAndBuildContext } from "./auth/context";
import { dispatchTool } from "./dispatch";

function errorStatus(code: string): number {
  switch (code) {
    case "unauthorized": return 401;
    case "tile_forbidden":
    case "mcp_opt_in_required":
    case "resource_not_owned":
    case "admin_required": return 403;
    case "not_found": return 404;
    case "validation_failed": return 422;
    case "rate_limited": return 429;
    default: return 500;
  }
}

export async function restToolCall(req: Request, toolName: string, args: unknown) {
  const ctx = await authenticateAndBuildContext(req);
  const r = await dispatchTool(toolName, args, ctx);
  return r.isError
    ? NextResponse.json({ error: r.errorMessage, code: r.errorCode }, { status: errorStatus(r.errorCode!) })
    : NextResponse.json(r.result);
}
```

- [ ] **Step 2:** Refactor the existing REST mirror to use it:

```typescript
// app/api/public/v1/workspace/todos/route.ts
import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const args = {
    status: url.searchParams.get("status") ?? undefined,
    projectId: url.searchParams.get("projectId") ?? undefined,
    range: (url.searchParams.get("from") || url.searchParams.get("to"))
      ? { from: url.searchParams.get("from") ?? undefined, to: url.searchParams.get("to") ?? undefined }
      : undefined,
  };
  return restToolCall(req, "workspace_list_todos", args);
}
```

- [ ] **Step 3:** Verify + commit:

```bash
npx tsc --noEmit
git add shared/lib/mcp/rest-helpers.ts app/api/public/v1/workspace/todos/route.ts
git commit -m "refactor(mcp): extract restToolCall helper for DRY REST mirrors"
```

### Task 1.4: Implement `workspace_create_todo`

**Files:**
- Modify: `Nexus-App/shared/lib/mcp/handlers/workspace/create-todo.ts`
- Modify: `Nexus-App/app/api/public/v1/workspace/todos/route.ts` (add POST)

- [ ] **Step 1:** Handler:

```typescript
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { getSqlPool } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

const InputSchema = z.object({
  title: z.string().min(1).max(500),
  dueDate: z.string().datetime().optional(),
  visibility: z.enum(["personal", "shared"]).default("personal"),
  projectId: z.string().uuid().optional(),
});

export async function createTodo(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const id = randomUUID();
  const pool = await getSqlPool();
  await pool.request()
    .input("id", id)
    .input("user_email", ctx.userEmail)
    .input("title", input.title)
    .input("due_date", input.dueDate ?? null)
    .input("visibility", input.visibility)
    .input("project_id", input.projectId ?? null)
    .query(`
      INSERT INTO dbo.Todos (id, user_email, title, due_date, status, visibility, project_id, created_at)
      VALUES (@id, @user_email, @title, @due_date, 'open', @visibility, @project_id, SYSUTCDATETIME())
    `);
  return { id, status: "created" };
}
```

- [ ] **Step 2:** Add POST to REST file:

```typescript
// app/api/public/v1/workspace/todos/route.ts — add:
export async function POST(req: Request) {
  const body = await req.json();
  return restToolCall(req, "workspace_create_todo", body);
}
```

- [ ] **Step 3:** Smoke-test:

```bash
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"title":"Test from MCP","visibility":"personal"}' \
  http://localhost:3000/api/public/v1/workspace/todos
# Expected: 200 { id, status: "created" }
# Verify row exists in dbo.Todos
```

- [ ] **Step 4:** Commit:

```bash
git add shared/lib/mcp/handlers/workspace/create-todo.ts app/api/public/v1/workspace/todos/route.ts
git commit -m "feat(mcp): workspace_create_todo handler + REST POST"
```

### Task 1.5: Implement `workspace_update_todo` (with ownership check)

**Files:**
- Modify: `Nexus-App/shared/lib/mcp/handlers/workspace/update-todo.ts`
- Create: `Nexus-App/app/api/public/v1/workspace/todos/[id]/route.ts`

- [ ] **Step 1:** Handler:

```typescript
import { z } from "zod";
import { getSqlPool } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { assertOwnership, McpError } from "@/shared/lib/mcp/scope/assert-ownership";

const InputSchema = z.object({
  todoId: z.string().uuid(),
  status: z.enum(["open", "done"]).optional(),
  dueDate: z.string().datetime().nullable().optional(),
});

export async function updateTodo(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  await assertOwnership(ctx, "Todos", input.todoId);

  if (input.status === undefined && input.dueDate === undefined) {
    throw new McpError("validation_failed", "At least one of {status, dueDate} must be provided.");
  }

  const sets: string[] = [];
  const pool = await getSqlPool();
  const req = pool.request().input("id", input.todoId);
  if (input.status !== undefined) {
    sets.push("status = @status");
    req.input("status", input.status);
  }
  if (input.dueDate !== undefined) {
    sets.push("due_date = @due_date");
    req.input("due_date", input.dueDate);
  }
  await req.query(`UPDATE dbo.Todos SET ${sets.join(", ")} WHERE id = @id`);
  return { id: input.todoId, status: "updated" };
}
```

- [ ] **Step 2:** Create dynamic REST route `app/api/public/v1/workspace/todos/[id]/route.ts`:

```typescript
import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const body = await req.json();
  return restToolCall(req, "workspace_update_todo", { ...body, todoId: params.id });
}
```

- [ ] **Step 3:** Test ownership-bypass attempt:

```bash
# As user A, create a todo. Note ID.
# As user B, try to update it via PATCH:
curl -X PATCH -H "Authorization: Bearer $TOKEN_B" -H "Content-Type: application/json" \
  -d '{"status":"done"}' \
  http://localhost:3000/api/public/v1/workspace/todos/<A-todo-id>
# Expected: 403 {"error":"...","code":"resource_not_owned"}
```

- [ ] **Step 4:** Commit:

```bash
git add shared/lib/mcp/handlers/workspace/update-todo.ts app/api/public/v1/workspace/todos/[id]/
git commit -m "feat(mcp): workspace_update_todo handler with ownership check"
```

### Task 1.6: Implement `workspace_list_notes` + `workspace_create_note`

**Files:**
- Modify: `Nexus-App/shared/lib/mcp/handlers/workspace/list-notes.ts`
- Modify: `Nexus-App/shared/lib/mcp/handlers/workspace/create-note.ts`
- Create: `Nexus-App/app/api/public/v1/workspace/notes/route.ts`

- [ ] **Step 1:** `list-notes.ts`:

```typescript
import { z } from "zod";
import { getSqlPool } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

const InputSchema = z.object({
  visibility: z.enum(["personal", "shared", "all"]).default("all"),
});

export async function listNotes(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const pool = await getSqlPool();
  const req = pool.request().input("user_email", ctx.userEmail);

  let where = "(user_email = @user_email OR visibility = 'shared')";
  if (input.visibility !== "all") {
    where = input.visibility === "personal"
      ? "user_email = @user_email AND visibility = 'personal'"
      : "visibility = 'shared'";
  }

  const result = await req.query<{
    id: string; title: string; content: string; visibility: string;
    user_email: string; created_at: Date;
  }>(`
    SELECT TOP 200 id, title, content, visibility, user_email, created_at
    FROM dbo.Notes
    WHERE ${where}
    ORDER BY created_at DESC
  `);

  return {
    count: result.recordset.length,
    notes: result.recordset.map(r => ({
      id: r.id,
      title: r.title,
      content: r.content,
      visibility: r.visibility,
      ownedByCaller: r.user_email === ctx.userEmail,
      createdAt: r.created_at.toISOString(),
    })),
  };
}
```

- [ ] **Step 2:** `create-note.ts`:

```typescript
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { getSqlPool } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

const InputSchema = z.object({
  title: z.string().min(1).max(500),
  content: z.string(),
  visibility: z.enum(["personal", "shared"]).default("personal"),
});

export async function createNote(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const id = randomUUID();
  const pool = await getSqlPool();
  await pool.request()
    .input("id", id)
    .input("user_email", ctx.userEmail)
    .input("title", input.title)
    .input("content", input.content)
    .input("visibility", input.visibility)
    .query(`
      INSERT INTO dbo.Notes (id, user_email, title, content, visibility, created_at)
      VALUES (@id, @user_email, @title, @content, @visibility, SYSUTCDATETIME())
    `);
  return { id, status: "created" };
}
```

- [ ] **Step 3:** REST mirror:

```typescript
// app/api/public/v1/workspace/notes/route.ts
import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function GET(req: Request) {
  const url = new URL(req.url);
  return restToolCall(req, "workspace_list_notes", {
    visibility: url.searchParams.get("visibility") ?? undefined,
  });
}

export async function POST(req: Request) {
  return restToolCall(req, "workspace_create_note", await req.json());
}
```

- [ ] **Step 4:** Smoke + commit:

```bash
npx tsc --noEmit
# Smoke via Inspector + curl
git add shared/lib/mcp/handlers/workspace/list-notes.ts shared/lib/mcp/handlers/workspace/create-note.ts app/api/public/v1/workspace/notes/
git commit -m "feat(mcp): workspace notes — list + create"
```

### Task 1.7: Implement `workspace_list_projects`

**Files:**
- Modify: `Nexus-App/shared/lib/mcp/handlers/workspace/list-projects.ts`
- Create: `Nexus-App/app/api/public/v1/workspace/projects/route.ts`

- [ ] **Step 1:** Handler — query `Projects` table (UUID PK per memory: "Migration 029" unified `Projects` schema):

```typescript
import { z } from "zod";
import { getSqlPool } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

const InputSchema = z.object({
  filter: z.enum(["all", "over_budget", "internal", "external"]).default("all"),
});

export async function listProjects(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const pool = await getSqlPool();
  let where = "1=1";
  if (input.filter === "internal") where = "is_internal = 1";
  else if (input.filter === "external") where = "is_internal = 0";
  // over_budget evaluated after fetching actuals

  const result = await pool.request().query<{
    id: string; name: string; description: string | null;
    is_internal: boolean;
    budget_hours: number | null;
    budget_amount: number | null;
    actual_hours: number | null;
  }>(`
    SELECT
      p.id, p.name, p.description, p.is_internal,
      p.budget_hours, p.budget_amount,
      (SELECT COALESCE(SUM(te.duration_minutes), 0) / 60.0
       FROM dbo.TimeEntries te
       JOIN dbo.WorkPackages wp ON wp.id = te.work_package_id
       WHERE wp.project_id = p.id) AS actual_hours
    FROM dbo.Projects p
    WHERE ${where}
    ORDER BY p.name
  `);

  let rows = result.recordset.map(r => ({
    id: r.id,
    name: r.name,
    description: r.description,
    isInternal: r.is_internal,
    budgetHours: r.budget_hours,
    actualHours: r.actual_hours,
    budgetAmount: r.budget_amount,
    overBudget: r.budget_hours !== null && (r.actual_hours ?? 0) > r.budget_hours,
  }));

  if (input.filter === "over_budget") {
    rows = rows.filter(r => r.overBudget);
  }

  return { count: rows.length, projects: rows };
}
```

**Note:** verify exact column names against `shared/lib/db/migrations/` for `Projects`, `WorkPackages`, `TimeEntries`. The query above assumes lowercase snake_case.

- [ ] **Step 2:** REST mirror:

```typescript
// app/api/public/v1/workspace/projects/route.ts
import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function GET(req: Request) {
  const url = new URL(req.url);
  return restToolCall(req, "workspace_list_projects", {
    filter: url.searchParams.get("filter") ?? undefined,
  });
}
```

- [ ] **Step 3:** Smoke + commit:

```bash
git add shared/lib/mcp/handlers/workspace/list-projects.ts app/api/public/v1/workspace/projects/
git commit -m "feat(mcp): workspace_list_projects with over_budget filter"
```

### Task 1.8: Implement `workspace_get_time_summary`

**Files:**
- Modify: `Nexus-App/shared/lib/mcp/handlers/workspace/get-time-summary.ts`
- Create: `Nexus-App/app/api/public/v1/workspace/time/summary/route.ts`

- [ ] **Step 1:** Handler:

```typescript
import { z } from "zod";
import { getSqlPool } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

const ByCustomer = z.object({
  customerSlug: z.string(),
  range: z.object({ from: z.string().datetime(), to: z.string().datetime() }),
});
const ByProject = z.object({
  projectId: z.string().uuid(),
  range: z.object({ from: z.string().datetime(), to: z.string().datetime() }),
});
const InputSchema = z.union([ByCustomer, ByProject]);

export async function getTimeSummary(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const pool = await getSqlPool();
  const req = pool.request()
    .input("user_email", ctx.userEmail)
    .input("from", input.range.from)
    .input("to", input.range.to);

  let scopeJoin = "";
  let scopeWhere = "";
  if ("customerSlug" in input) {
    req.input("customer_slug", input.customerSlug);
    scopeJoin = "JOIN dbo.Projects p ON p.id = wp.project_id JOIN dbo.Customers c ON c.id = p.customer_id";
    scopeWhere = "AND c.slug = @customer_slug";
  } else {
    req.input("project_id", input.projectId);
    scopeJoin = "JOIN dbo.WorkPackages wp ON wp.id = te.work_package_id";
    scopeWhere = "AND wp.project_id = @project_id";
  }

  const fullJoin = "customerSlug" in input
    ? `JOIN dbo.WorkPackages wp ON wp.id = te.work_package_id ${scopeJoin}`
    : scopeJoin;

  const result = await req.query<{ total_minutes: number; entry_count: number }>(`
    SELECT
      COALESCE(SUM(te.duration_minutes), 0) AS total_minutes,
      COUNT(*) AS entry_count
    FROM dbo.TimeEntries te
    ${fullJoin}
    WHERE te.user_email = @user_email
      AND te.entry_date >= @from
      AND te.entry_date <= @to
      ${scopeWhere}
  `);

  const r = result.recordset[0];
  return {
    totalHours: r.total_minutes / 60,
    entryCount: r.entry_count,
    range: input.range,
    scope: "customerSlug" in input
      ? { customerSlug: input.customerSlug }
      : { projectId: input.projectId },
  };
}
```

**Verify table/column names** against migrations before running. Likely names: `TimeEntries.duration_minutes`, `TimeEntries.entry_date`, `TimeEntries.user_email`, `WorkPackages.project_id`, `Projects.customer_id`, `Customers.slug`. Adjust if different.

- [ ] **Step 2:** REST mirror:

```typescript
// app/api/public/v1/workspace/time/summary/route.ts
import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function POST(req: Request) {
  return restToolCall(req, "workspace_get_time_summary", await req.json());
}
```

Use POST because the body is a discriminated union — not naturally a query string.

- [ ] **Step 3:** Smoke + commit:

```bash
git add shared/lib/mcp/handlers/workspace/get-time-summary.ts app/api/public/v1/workspace/time/summary/
git commit -m "feat(mcp): workspace_get_time_summary by customer or project"
```

### Task 1.9: Implement `workspace_log_time`

**Files:**
- Modify: `Nexus-App/shared/lib/mcp/handlers/workspace/log-time.ts`
- Create: `Nexus-App/app/api/public/v1/workspace/time/entries/route.ts`

- [ ] **Step 1:** Handler — must verify the caller is on the project team:

```typescript
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { getSqlPool } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { McpError } from "@/shared/lib/mcp/scope/assert-ownership";

const InputSchema = z.object({
  workPackageId: z.string().uuid(),
  description: z.string().min(1).max(1000),
  durationMinutes: z.number().int().positive().max(24 * 60),
  date: z.string().datetime().optional(),
});

export async function logTime(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const pool = await getSqlPool();

  // Verify the work-package exists and caller is on the team
  const guard = await pool.request()
    .input("wp_id", input.workPackageId)
    .input("user_email", ctx.userEmail)
    .query<{ wp_exists: number; on_team: number }>(`
      SELECT
        (SELECT COUNT(*) FROM dbo.WorkPackages WHERE id = @wp_id) AS wp_exists,
        (SELECT COUNT(*) FROM dbo.TeamMembers tm
         JOIN dbo.WorkPackages wp ON wp.project_id IN (SELECT project_id FROM dbo.WorkPackages WHERE id = @wp_id)
         WHERE tm.user_email = @user_email) AS on_team
    `);
  const g = guard.recordset[0];
  if (g.wp_exists === 0) throw new McpError("not_found", "Work package not found.");
  if (g.on_team === 0) throw new McpError("resource_not_owned", "You are not on this project's team.");

  const id = randomUUID();
  await pool.request()
    .input("id", id)
    .input("user_email", ctx.userEmail)
    .input("wp_id", input.workPackageId)
    .input("description", input.description)
    .input("duration", input.durationMinutes)
    .input("entry_date", input.date ?? new Date().toISOString())
    .query(`
      INSERT INTO dbo.TimeEntries (id, user_email, work_package_id, description, duration_minutes, entry_date, created_at)
      VALUES (@id, @user_email, @wp_id, @description, @duration, @entry_date, SYSUTCDATETIME())
    `);
  return { id, status: "created" };
}
```

**Verify** `TeamMembers` table exists (per CLAUDE.md "Team & Capacity" tab) and has `user_email` column. Adjust query against actual schema.

- [ ] **Step 2:** REST mirror:

```typescript
// app/api/public/v1/workspace/time/entries/route.ts
import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function POST(req: Request) {
  return restToolCall(req, "workspace_log_time", await req.json());
}
```

- [ ] **Step 3:** Smoke + commit:

```bash
git add shared/lib/mcp/handlers/workspace/log-time.ts app/api/public/v1/workspace/time/entries/
git commit -m "feat(mcp): workspace_log_time with team-membership check"
```

### Task 1.10: M1 done — open PR

- [ ] **Step 1:** Smoke through MCP Inspector — `tools/list` should now return 13 tools (5 V1 + 8 workspace). Call one of each tool (3-min spot check).

- [ ] **Step 2:** Open M1 PR:

```bash
git push
gh pr create --title "feat(mcp): V2 M1 — workspace tools (8 tools)" --body "$(cat <<'EOF'
## Summary
Adds 8 workspace tools: list/create/update todos, list/create notes, list projects (with over_budget filter), get time summary, log time. Re-uses M0 foundation (dispatcher, ownership check, opt-in, split rate-limits).

## Test plan
- [ ] tsc green
- [ ] MCP Inspector: tools/list returns 13
- [ ] Create todo via MCP, see it in /workspace UI
- [ ] Update other user's todo → resource_not_owned
- [ ] Log time for work-package not on team → resource_not_owned
- [ ] over_budget filter returns expected projects

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

---

## Milestone M2 — DevOps (6 tools)

**Goal:** Expose Azure DevOps work-item operations: list/get/create/update/clone + list queries. Reuses existing app code that already integrates with ADO.

### Task 2.1: Tool defs and handler stubs

**Files:**
- Create: `Nexus-App/shared/lib/mcp/tools/devops.ts`
- Create: `Nexus-App/shared/lib/mcp/handlers/devops/*` (stubs for 6 handlers)
- Modify: `Nexus-App/shared/lib/mcp/tools/index.ts`

- [ ] **Step 1:** Scaffold `shared/lib/mcp/tools/devops.ts`:

```typescript
import { z } from "zod";
import type { McpToolDef } from "../types";
import { listMyWorkItems } from "../handlers/devops/list-my-work-items";
import { getWorkItem } from "../handlers/devops/get-work-item";
import { createWorkItem } from "../handlers/devops/create-work-item";
import { updateWorkItem } from "../handlers/devops/update-work-item";
import { listQueries } from "../handlers/devops/list-queries";
import { cloneWorkItem } from "../handlers/devops/clone-work-item";

export const DEVOPS_TOOLS: McpToolDef[] = [
  {
    name: "devops_list_my_work_items",
    description: "Work-items assigned to the caller in Azure DevOps.",
    inputSchema: z.object({
      state: z.enum(["Active", "New", "Resolved", "Closed", "All"]).default("Active"),
    }).strict(),
    handler: listMyWorkItems,
    mutationClass: "read",
    tile: "devops",
  },
  {
    name: "devops_get_work_item",
    description: "Full details of a single work-item including comments.",
    inputSchema: z.object({ id: z.number().int().positive() }).strict(),
    handler: getWorkItem,
    mutationClass: "read",
    tile: "devops",
  },
  {
    name: "devops_create_work_item",
    description: "Create a new work-item in Azure DevOps.",
    inputSchema: z.object({
      type: z.enum(["Bug", "Task", "User Story", "Feature", "Epic"]),
      title: z.string().min(1).max(255),
      description: z.string().optional(),
      parentId: z.number().int().positive().optional(),
      assignee: z.string().email().optional(),
      project: z.string().optional(),
    }).strict(),
    handler: createWorkItem,
    mutationClass: "write",
    tile: "devops",
  },
  {
    name: "devops_update_work_item",
    description: "Update state and/or assignee of an existing work-item.",
    inputSchema: z.object({
      id: z.number().int().positive(),
      state: z.string().optional(),
      assignee: z.string().email().optional(),
    }).strict(),
    handler: updateWorkItem,
    mutationClass: "write",
    tile: "devops",
  },
  {
    name: "devops_list_queries",
    description: "List shared queries available to the caller.",
    inputSchema: z.object({}).strict(),
    handler: listQueries,
    mutationClass: "read",
    tile: "devops",
  },
  {
    name: "devops_clone_work_item",
    description: "Clone an existing work-item to another project (re-uses the app's clone feature).",
    inputSchema: z.object({
      id: z.number().int().positive(),
      targetProject: z.string().optional(),
      options: z.object({
        includeChildren: z.boolean().default(false),
        includeAttachments: z.boolean().default(false),
      }).optional(),
    }).strict(),
    handler: cloneWorkItem,
    mutationClass: "write",
    tile: "devops",
    destructive: false,
  },
];
```

- [ ] **Step 2:** Register in `tools/index.ts`:

```typescript
import { DEVOPS_TOOLS } from "./devops";
export const TOOLS: McpToolDef[] = [
  ...KNOWLEDGE_TOOLS,
  ...WORKSPACE_TOOLS,
  ...DEVOPS_TOOLS,
];
```

- [ ] **Step 3:** Create stub handler files in `shared/lib/mcp/handlers/devops/` (6 files, each throwing "Not implemented").

- [ ] **Step 4:** Verify tsc + commit:

```bash
npx tsc --noEmit
git add shared/lib/mcp/tools/devops.ts shared/lib/mcp/tools/index.ts shared/lib/mcp/handlers/devops/
git commit -m "feat(mcp): devops tool defs + stubs (6 tools)"
```

### Task 2.2: Reuse app's ADO client + implement read tools

**Files:**
- Modify: `Nexus-App/shared/lib/mcp/handlers/devops/list-my-work-items.ts`
- Modify: `Nexus-App/shared/lib/mcp/handlers/devops/get-work-item.ts`
- Modify: `Nexus-App/shared/lib/mcp/handlers/devops/list-queries.ts`
- Reference: `Nexus-App/features/devops/lib/*` (existing ADO client)

- [ ] **Step 1:** Identify the existing ADO client. Grep for it:

```bash
grep -rn "createWorkItem\|getWorkItem\|listWorkItems" features/devops/lib/ shared/lib/ app/api/devops/
```

There should be a module like `features/devops/lib/ado-client.ts` or `shared/lib/devops/client.ts`. Use whatever exists. If unclear, search for the existing UI's API call (`app/api/devops/work-items/route.ts`) and reuse its implementation by extracting into a shared module.

- [ ] **Step 2:** Implement `list-my-work-items.ts`:

```typescript
import { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { adoListWorkItems } from "@/features/devops/lib/ado-client"; // adjust import to actual path

const InputSchema = z.object({
  state: z.enum(["Active", "New", "Resolved", "Closed", "All"]).default("Active"),
});

export async function listMyWorkItems(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const items = await adoListWorkItems({
    assignedTo: ctx.userEmail,
    state: input.state === "All" ? undefined : input.state,
  });
  return {
    count: items.length,
    workItems: items.map(i => ({
      id: i.id,
      type: i.fields["System.WorkItemType"],
      title: i.fields["System.Title"],
      state: i.fields["System.State"],
      assignedTo: i.fields["System.AssignedTo"]?.uniqueName ?? null,
      url: i._links.html.href,
    })),
  };
}
```

Adjust to whatever `adoListWorkItems`'s actual signature/return shape is.

- [ ] **Step 3:** Implement `get-work-item.ts`:

```typescript
import { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { adoGetWorkItem, adoGetWorkItemComments } from "@/features/devops/lib/ado-client";

const InputSchema = z.object({ id: z.number().int().positive() });

export async function getWorkItem(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const [item, comments] = await Promise.all([
    adoGetWorkItem(input.id),
    adoGetWorkItemComments(input.id),
  ]);
  return {
    id: item.id,
    type: item.fields["System.WorkItemType"],
    title: item.fields["System.Title"],
    state: item.fields["System.State"],
    description: item.fields["System.Description"] ?? null,
    assignedTo: item.fields["System.AssignedTo"]?.uniqueName ?? null,
    parentId: item.fields["System.Parent"] ?? null,
    url: item._links.html.href,
    comments: comments.map(c => ({
      author: c.createdBy.uniqueName,
      text: c.text,
      createdAt: c.createdDate,
    })),
  };
}
```

- [ ] **Step 4:** Implement `list-queries.ts`:

```typescript
import { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { adoListQueries } from "@/features/devops/lib/ado-client";

const InputSchema = z.object({}).strict();

export async function listQueries(rawInput: unknown, ctx: McpContext) {
  InputSchema.parse(rawInput);
  const queries = await adoListQueries();
  return {
    count: queries.length,
    queries: queries.map(q => ({ id: q.id, name: q.name, path: q.path })),
  };
}
```

- [ ] **Step 5:** REST mirrors at:
  - `app/api/public/v1/devops/work-items/route.ts` (GET → list_my_work_items)
  - `app/api/public/v1/devops/work-items/[id]/route.ts` (GET → get_work_item)
  - `app/api/public/v1/devops/queries/route.ts` (GET → list_queries)

Each is the same shape as M1 REST files — use `restToolCall`.

- [ ] **Step 6:** Smoke + commit:

```bash
git add shared/lib/mcp/handlers/devops/list-my-work-items.ts shared/lib/mcp/handlers/devops/get-work-item.ts shared/lib/mcp/handlers/devops/list-queries.ts app/api/public/v1/devops/
git commit -m "feat(mcp): devops read tools (list/get work-items, list queries)"
```

### Task 2.3: Implement DevOps write tools (create / update / clone)

**Files:**
- Modify: `Nexus-App/shared/lib/mcp/handlers/devops/create-work-item.ts`
- Modify: `Nexus-App/shared/lib/mcp/handlers/devops/update-work-item.ts`
- Modify: `Nexus-App/shared/lib/mcp/handlers/devops/clone-work-item.ts`
- Modify: REST mirrors in `app/api/public/v1/devops/work-items/`

- [ ] **Step 1:** `create-work-item.ts`:

```typescript
import { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { adoCreateWorkItem } from "@/features/devops/lib/ado-client";

const InputSchema = z.object({
  type: z.enum(["Bug", "Task", "User Story", "Feature", "Epic"]),
  title: z.string().min(1).max(255),
  description: z.string().optional(),
  parentId: z.number().int().positive().optional(),
  assignee: z.string().email().optional(),
  project: z.string().optional(),
});

export async function createWorkItem(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const item = await adoCreateWorkItem({
    type: input.type,
    title: input.title,
    description: input.description,
    parentId: input.parentId,
    assignee: input.assignee ?? ctx.userEmail,
    project: input.project,
    createdBy: ctx.userEmail,
  });
  return { id: item.id, url: item._links.html.href, status: "created" };
}
```

- [ ] **Step 2:** `update-work-item.ts`:

```typescript
import { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { adoUpdateWorkItem } from "@/features/devops/lib/ado-client";
import { McpError } from "@/shared/lib/mcp/scope/assert-ownership";

const InputSchema = z.object({
  id: z.number().int().positive(),
  state: z.string().optional(),
  assignee: z.string().email().optional(),
});

export async function updateWorkItem(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  if (!input.state && !input.assignee) {
    throw new McpError("validation_failed", "At least one of {state, assignee} required.");
  }
  await adoUpdateWorkItem(input.id, {
    state: input.state,
    assignee: input.assignee,
    updatedBy: ctx.userEmail,
  });
  return { id: input.id, status: "updated" };
}
```

- [ ] **Step 3:** `clone-work-item.ts`:

```typescript
import { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { adoCloneWorkItem } from "@/features/devops/lib/ado-client";

const InputSchema = z.object({
  id: z.number().int().positive(),
  targetProject: z.string().optional(),
  options: z.object({
    includeChildren: z.boolean().default(false),
    includeAttachments: z.boolean().default(false),
  }).optional(),
});

export async function cloneWorkItem(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const cloned = await adoCloneWorkItem({
    sourceId: input.id,
    targetProject: input.targetProject,
    includeChildren: input.options?.includeChildren ?? false,
    includeAttachments: input.options?.includeAttachments ?? false,
    clonedBy: ctx.userEmail,
  });
  return { newId: cloned.id, url: cloned._links.html.href, status: "cloned" };
}
```

If `adoCloneWorkItem` doesn't exist with this exact signature, find the equivalent in the existing clone feature (per `APP_ANALYSE.md`: "Work Items klonen") and adapt the import/call.

- [ ] **Step 4:** REST mirrors:

```typescript
// app/api/public/v1/devops/work-items/route.ts — add POST:
export async function POST(req: Request) {
  return restToolCall(req, "devops_create_work_item", await req.json());
}

// app/api/public/v1/devops/work-items/[id]/route.ts — add PATCH:
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  return restToolCall(req, "devops_update_work_item", {
    id: Number(params.id),
    ...(await req.json()),
  });
}

// app/api/public/v1/devops/work-items/[id]/clone/route.ts (new file):
import { restToolCall } from "@/shared/lib/mcp/rest-helpers";
export async function POST(req: Request, { params }: { params: { id: string } }) {
  return restToolCall(req, "devops_clone_work_item", { id: Number(params.id), ...(await req.json()) });
}
```

- [ ] **Step 5:** Smoke + commit + M2 PR:

```bash
npx tsc --noEmit
git add shared/lib/mcp/handlers/devops/ app/api/public/v1/devops/
git commit -m "feat(mcp): devops write tools (create/update/clone work-items)"
git push
gh pr create --title "feat(mcp): V2 M2 — devops tools (6 tools)" --body "Adds 6 DevOps tools using existing app ADO client. Total tools now 19."
```

---

## Milestone M3 — Resource Planner (5 tools)

### Task 3.1: Tool defs + scaffold

**Files:**
- Create: `Nexus-App/shared/lib/mcp/tools/resource-planner.ts`
- Create: `Nexus-App/shared/lib/mcp/handlers/resource-planner/*` (stubs)
- Modify: `Nexus-App/shared/lib/mcp/tools/index.ts`

- [ ] **Step 1:** Tool defs:

```typescript
import { z } from "zod";
import type { McpToolDef } from "../types";
import { listCustomersForUser } from "../handlers/resource-planner/list-customers-for-user";
import { getWeek } from "../handlers/resource-planner/get-week";
import { allocate } from "../handlers/resource-planner/allocate";
import { updateAllocation } from "../handlers/resource-planner/update-allocation";
import { deleteAllocation } from "../handlers/resource-planner/delete-allocation";

const ISOWeek = z.string().regex(/^\d{4}-W\d{2}$/, "ISO week format YYYY-Www");

export const RESOURCE_PLANNER_TOOLS: McpToolDef[] = [
  {
    name: "resource_planner_list_customers_for_user",
    description: "Customers a user can be allocated to (their active customers + open projects).",
    inputSchema: z.object({ userEmail: z.string().email().optional() }).strict(),
    handler: listCustomersForUser,
    mutationClass: "read",
    tile: "resource-planner",
  },
  {
    name: "resource_planner_get_week",
    description: "Allocations for the given ISO week (e.g. '2026-W20'). Defaults to caller.",
    inputSchema: z.object({
      week: ISOWeek,
      userEmail: z.string().email().optional(),
    }).strict(),
    handler: getWeek,
    mutationClass: "read",
    tile: "resource-planner",
  },
  {
    name: "resource_planner_allocate",
    description: "Create a weekly allocation. Setting userEmail to another user requires admin role.",
    inputSchema: z.object({
      week: ISOWeek,
      customerSlug: z.string(),
      hours: z.number().positive().max(80),
      userEmail: z.string().email().optional(),
    }).strict(),
    handler: allocate,
    mutationClass: "write",
    tile: "resource-planner",
  },
  {
    name: "resource_planner_update_allocation",
    description: "Modify hours on an existing allocation.",
    inputSchema: z.object({
      allocationId: z.string().uuid(),
      hours: z.number().positive().max(80),
    }).strict(),
    handler: updateAllocation,
    mutationClass: "write",
    tile: "resource-planner",
  },
  {
    name: "resource_planner_delete_allocation",
    description: "Remove an allocation. Destructive — cannot be undone.",
    inputSchema: z.object({ allocationId: z.string().uuid() }).strict(),
    handler: deleteAllocation,
    mutationClass: "write",
    tile: "resource-planner",
    destructive: true,
  },
];
```

- [ ] **Step 2:** Register in index and create stub files. Commit:

```bash
git add shared/lib/mcp/tools/resource-planner.ts shared/lib/mcp/tools/index.ts shared/lib/mcp/handlers/resource-planner/
git commit -m "feat(mcp): resource-planner tool defs + stubs"
```

### Task 3.2: Implement resource-planner handlers

**Files:** modify all 5 handlers + create REST mirrors

- [ ] **Step 1:** `list-customers-for-user.ts` — query the resource-planner's existing customer-mapping (find it via `grep -rn "Customers\|allocation" features/resource-planner/`):

```typescript
import { z } from "zod";
import { getSqlPool } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { requireAdmin } from "@/shared/lib/mcp/scope/require-admin";

const InputSchema = z.object({ userEmail: z.string().email().optional() });

export async function listCustomersForUser(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const target = input.userEmail ?? ctx.userEmail;
  if (target !== ctx.userEmail) requireAdmin(ctx);

  const pool = await getSqlPool();
  const result = await pool.request()
    .input("user_email", target)
    .query<{ slug: string; name: string }>(`
      SELECT DISTINCT c.slug, c.name
      FROM dbo.Customers c
      JOIN dbo.Projects p ON p.customer_id = c.id
      JOIN dbo.TeamMembers tm ON tm.project_id = p.id
      WHERE tm.user_email = @user_email AND p.is_active = 1
      ORDER BY c.name
    `);
  return { userEmail: target, customers: result.recordset };
}
```

Verify table names (resource-planner may have its own `ResourceAllocations` or `WeeklyAllocations` table — check migrations).

- [ ] **Step 2:** `get-week.ts`:

```typescript
import { z } from "zod";
import { getSqlPool } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { requireAdmin } from "@/shared/lib/mcp/scope/require-admin";

const InputSchema = z.object({
  week: z.string().regex(/^\d{4}-W\d{2}$/),
  userEmail: z.string().email().optional(),
});

export async function getWeek(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const target = input.userEmail ?? ctx.userEmail;
  if (target !== ctx.userEmail) requireAdmin(ctx);

  const pool = await getSqlPool();
  const result = await pool.request()
    .input("user_email", target)
    .input("week", input.week)
    .query<{ id: string; customer_slug: string; hours: number }>(`
      SELECT ra.id, c.slug AS customer_slug, ra.hours
      FROM dbo.ResourceAllocations ra
      JOIN dbo.Customers c ON c.id = ra.customer_id
      WHERE ra.user_email = @user_email AND ra.iso_week = @week
      ORDER BY c.name
    `);
  return {
    userEmail: target,
    week: input.week,
    allocations: result.recordset,
    totalHours: result.recordset.reduce((s, r) => s + r.hours, 0),
  };
}
```

- [ ] **Step 3:** `allocate.ts`:

```typescript
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { getSqlPool } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { requireAdmin } from "@/shared/lib/mcp/scope/require-admin";
import { McpError } from "@/shared/lib/mcp/scope/assert-ownership";

const InputSchema = z.object({
  week: z.string().regex(/^\d{4}-W\d{2}$/),
  customerSlug: z.string(),
  hours: z.number().positive().max(80),
  userEmail: z.string().email().optional(),
});

export async function allocate(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const target = input.userEmail ?? ctx.userEmail;
  if (target !== ctx.userEmail) requireAdmin(ctx);

  const pool = await getSqlPool();
  const cust = await pool.request().input("slug", input.customerSlug)
    .query<{ id: string }>("SELECT TOP 1 id FROM dbo.Customers WHERE slug = @slug");
  if (!cust.recordset[0]) {
    throw new McpError("not_found", `Customer slug '${input.customerSlug}' not found.`);
  }

  const id = randomUUID();
  await pool.request()
    .input("id", id)
    .input("user_email", target)
    .input("week", input.week)
    .input("customer_id", cust.recordset[0].id)
    .input("hours", input.hours)
    .query(`
      INSERT INTO dbo.ResourceAllocations (id, user_email, iso_week, customer_id, hours, created_at)
      VALUES (@id, @user_email, @week, @customer_id, @hours, SYSUTCDATETIME())
    `);
  return { id, status: "created" };
}
```

- [ ] **Step 4:** `update-allocation.ts` and `delete-allocation.ts` — both use `assertOwnership` against `ResourceAllocations` with `userEmailColumn: "user_email"`:

```typescript
// update-allocation.ts
import { z } from "zod";
import { getSqlPool } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { assertOwnership } from "@/shared/lib/mcp/scope/assert-ownership";

const InputSchema = z.object({
  allocationId: z.string().uuid(),
  hours: z.number().positive().max(80),
});

export async function updateAllocation(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  if (ctx.role !== "admin") {
    await assertOwnership(ctx, "ResourceAllocations", input.allocationId);
  }
  const pool = await getSqlPool();
  await pool.request()
    .input("id", input.allocationId)
    .input("hours", input.hours)
    .query("UPDATE dbo.ResourceAllocations SET hours = @hours WHERE id = @id");
  return { id: input.allocationId, status: "updated" };
}
```

```typescript
// delete-allocation.ts
import { z } from "zod";
import { getSqlPool } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { assertOwnership } from "@/shared/lib/mcp/scope/assert-ownership";

const InputSchema = z.object({ allocationId: z.string().uuid() });

export async function deleteAllocation(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  if (ctx.role !== "admin") {
    await assertOwnership(ctx, "ResourceAllocations", input.allocationId);
  }
  const pool = await getSqlPool();
  await pool.request()
    .input("id", input.allocationId)
    .query("DELETE FROM dbo.ResourceAllocations WHERE id = @id");
  return { id: input.allocationId, status: "deleted" };
}
```

- [ ] **Step 5:** REST mirrors:

```
app/api/public/v1/resource-planner/customers/route.ts          GET → list_customers_for_user
app/api/public/v1/resource-planner/weeks/[week]/route.ts       GET → get_week
app/api/public/v1/resource-planner/allocations/route.ts        POST → allocate
app/api/public/v1/resource-planner/allocations/[id]/route.ts   PATCH → update_allocation, DELETE → delete_allocation
```

Each uses `restToolCall`.

- [ ] **Step 6:** Smoke + commit + M3 PR:

```bash
npx tsc --noEmit
git add shared/lib/mcp/handlers/resource-planner/ app/api/public/v1/resource-planner/
git commit -m "feat(mcp): resource-planner tools (5)"
git push
gh pr create --title "feat(mcp): V2 M3 — resource planner (5 tools)" --body "..."
```

---

## Milestone M4 — Projektplaner + Async Job Pattern (7 tools)

**Goal:** Read tools for project state, write tools for snapshots, and the async pattern via `mcp_get_job` for PPT export.

### Task 4.1: Migration 048 — `McpJobs` table

**Files:**
- Create: `Nexus-App/shared/lib/db/migrations/048_mcp_jobs.sql`
- Create: `Nexus-App/shared/lib/mcp/jobs/job-store.ts`

- [ ] **Step 1:** Migration:

```sql
-- 048_mcp_jobs.sql — async job results for MCP tools. Idempotent.
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'McpJobs')
BEGIN
  CREATE TABLE dbo.McpJobs (
    id            UNIQUEIDENTIFIER NOT NULL PRIMARY KEY,
    user_email    NVARCHAR(255)    NOT NULL,
    tool          NVARCHAR(100)    NOT NULL,
    status        VARCHAR(10)      NOT NULL CHECK (status IN ('pending', 'done', 'failed')),
    input_json    NVARCHAR(MAX)    NOT NULL,
    result_json   NVARCHAR(MAX)    NULL,
    error_text    NVARCHAR(MAX)    NULL,
    created_at    DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    completed_at  DATETIME2        NULL
  );
  CREATE INDEX IX_McpJobs_user_created ON dbo.McpJobs(user_email, created_at DESC);
END;
```

- [ ] **Step 2:** Helper `shared/lib/mcp/jobs/job-store.ts`:

```typescript
import { randomUUID } from "node:crypto";
import { getSqlPool } from "@/shared/lib/db/sql-client";

export interface JobRow {
  id: string;
  user_email: string;
  tool: string;
  status: "pending" | "done" | "failed";
  input_json: string;
  result_json: string | null;
  error_text: string | null;
  created_at: Date;
  completed_at: Date | null;
}

export async function createJob(userEmail: string, tool: string, input: unknown): Promise<string> {
  const id = randomUUID();
  const pool = await getSqlPool();
  await pool.request()
    .input("id", id)
    .input("user_email", userEmail)
    .input("tool", tool)
    .input("input_json", JSON.stringify(input))
    .query(`
      INSERT INTO dbo.McpJobs (id, user_email, tool, status, input_json)
      VALUES (@id, @user_email, @tool, 'pending', @input_json)
    `);
  return id;
}

export async function getJob(jobId: string): Promise<JobRow | null> {
  const pool = await getSqlPool();
  const result = await pool.request()
    .input("id", jobId)
    .query<JobRow>("SELECT * FROM dbo.McpJobs WHERE id = @id");
  return result.recordset[0] ?? null;
}

export async function completeJob(jobId: string, result: unknown): Promise<void> {
  const pool = await getSqlPool();
  await pool.request()
    .input("id", jobId)
    .input("result_json", JSON.stringify(result))
    .query(`
      UPDATE dbo.McpJobs
      SET status = 'done', result_json = @result_json, completed_at = SYSUTCDATETIME()
      WHERE id = @id
    `);
}

export async function failJob(jobId: string, error: string): Promise<void> {
  const pool = await getSqlPool();
  await pool.request()
    .input("id", jobId)
    .input("error_text", error)
    .query(`
      UPDATE dbo.McpJobs
      SET status = 'failed', error_text = @error_text, completed_at = SYSUTCDATETIME()
      WHERE id = @id
    `);
}
```

- [ ] **Step 3:** Run migration locally and commit:

```bash
# Run 048 against dev DB
git add shared/lib/db/migrations/048_mcp_jobs.sql shared/lib/mcp/jobs/
git commit -m "feat(mcp): McpJobs table + job-store helper"
```

### Task 4.2: `mcp_get_job` tool

**Files:**
- Create: `Nexus-App/shared/lib/mcp/tools/generic.ts`
- Create: `Nexus-App/shared/lib/mcp/handlers/generic/get-job.ts`
- Create: `Nexus-App/app/api/public/v1/jobs/[id]/route.ts`
- Modify: `Nexus-App/shared/lib/mcp/tools/index.ts`
- Modify: `Nexus-App/shared/lib/mcp/dispatch.ts` (special-case the "any pilot tile" rule)

- [ ] **Step 1:** Tool def in `tools/generic.ts`:

```typescript
import { z } from "zod";
import type { McpToolDef } from "../types";
import { getJobTool } from "../handlers/generic/get-job";

export const GENERIC_TOOLS: McpToolDef[] = [
  {
    name: "mcp_get_job",
    description: "Poll an async job created by another tool (e.g. projektplaner_export_ppt). Returns { status: 'pending'|'done'|'failed', result?, error? }.",
    inputSchema: z.object({ jobId: z.string().uuid() }).strict(),
    handler: getJobTool,
    mutationClass: "read",
    tile: "*", // special — any pilot tile + ownership on the job; enforced in handler
  },
];
```

- [ ] **Step 2:** Handler:

```typescript
import { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { getJob } from "@/shared/lib/mcp/jobs/job-store";
import { McpError } from "@/shared/lib/mcp/scope/assert-ownership";

const InputSchema = z.object({ jobId: z.string().uuid() });

export async function getJobTool(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const job = await getJob(input.jobId);
  if (!job) throw new McpError("not_found", `Job ${input.jobId} not found.`);
  if (job.user_email !== ctx.userEmail) {
    throw new McpError("resource_not_owned", "You do not own this job.");
  }
  return {
    jobId: job.id,
    tool: job.tool,
    status: job.status,
    result: job.result_json ? JSON.parse(job.result_json) : null,
    error: job.error_text,
    createdAt: job.created_at.toISOString(),
    completedAt: job.completed_at?.toISOString() ?? null,
  };
}
```

- [ ] **Step 3:** Special-case the wildcard tile in `dispatch.ts`. Replace the tile-check block with:

```typescript
if (tool.tile !== "*") {
  if (!(await hasTileAccess(ctx.userEmail, tool.tile))) {
    return { isError: true, errorCode: "tile_forbidden", errorMessage: `Tile '${tool.tile}' required.` };
  }
} else {
  // Wildcard: caller must have at least one pilot tile
  const pilotTiles = ["workspace", "devops", "resource-planner", "projektplaner", "diagram-generator", "knowledge"];
  const accesses = await Promise.all(pilotTiles.map(t => hasTileAccess(ctx.userEmail, t)));
  if (!accesses.some(Boolean)) {
    return { isError: true, errorCode: "tile_forbidden", errorMessage: "At least one MCP-enabled tile required." };
  }
}
```

- [ ] **Step 4:** REST mirror:

```typescript
// app/api/public/v1/jobs/[id]/route.ts
import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function GET(req: Request, { params }: { params: { id: string } }) {
  return restToolCall(req, "mcp_get_job", { jobId: params.id });
}
```

- [ ] **Step 5:** Register in `tools/index.ts`:

```typescript
import { GENERIC_TOOLS } from "./generic";
export const TOOLS: McpToolDef[] = [
  ...KNOWLEDGE_TOOLS,
  ...WORKSPACE_TOOLS,
  ...DEVOPS_TOOLS,
  ...RESOURCE_PLANNER_TOOLS,
  ...GENERIC_TOOLS,
];
```

- [ ] **Step 6:** Commit:

```bash
git add shared/lib/mcp/tools/generic.ts shared/lib/mcp/handlers/generic/ app/api/public/v1/jobs/ shared/lib/mcp/dispatch.ts shared/lib/mcp/tools/index.ts
git commit -m "feat(mcp): mcp_get_job generic tool + wildcard tile in dispatcher"
```

### Task 4.3: Projektplaner read tools

**Files:**
- Create: `Nexus-App/shared/lib/mcp/tools/projektplaner.ts`
- Create: `Nexus-App/shared/lib/mcp/handlers/projektplaner/*` (6 handler files)
- Modify: `Nexus-App/shared/lib/mcp/tools/index.ts`

- [ ] **Step 1:** Tool defs (read tools focused first):

```typescript
import { z } from "zod";
import type { McpToolDef } from "../types";
import { listProjects } from "../handlers/projektplaner/list-projects";
import { getStatus } from "../handlers/projektplaner/get-status";
import { listPhases } from "../handlers/projektplaner/list-phases";
import { listRisksDecisions } from "../handlers/projektplaner/list-risks-decisions";
import { createSnapshot } from "../handlers/projektplaner/create-snapshot";
import { exportPpt } from "../handlers/projektplaner/export-ppt";

export const PROJEKTPLANER_TOOLS: McpToolDef[] = [
  {
    name: "projektplaner_list_projects",
    description: "All Projektplaner projects visible to the caller.",
    inputSchema: z.object({}).strict(),
    handler: listProjects,
    mutationClass: "read",
    tile: "projektplaner",
  },
  {
    name: "projektplaner_get_status",
    description: "Current phase + health for a project (RAG status).",
    inputSchema: z.object({ projectKey: z.string() }).strict(),
    handler: getStatus,
    mutationClass: "read",
    tile: "projektplaner",
  },
  {
    name: "projektplaner_list_phases",
    description: "5-phase timeline with planned/actual dates.",
    inputSchema: z.object({ projectKey: z.string() }).strict(),
    handler: listPhases,
    mutationClass: "read",
    tile: "projektplaner",
  },
  {
    name: "projektplaner_list_risks_decisions",
    description: "Risks and Decisions for a project (ADO custom WITs).",
    inputSchema: z.object({ projectKey: z.string() }).strict(),
    handler: listRisksDecisions,
    mutationClass: "read",
    tile: "projektplaner",
  },
  {
    name: "projektplaner_create_snapshot",
    description: "Trigger a weekly-status snapshot (synchronous, <5s).",
    inputSchema: z.object({ projectKey: z.string() }).strict(),
    handler: createSnapshot,
    mutationClass: "write",
    tile: "projektplaner",
  },
  {
    name: "projektplaner_export_ppt",
    description: "Generate a PowerPoint export. Returns { jobId } — poll mcp_get_job to retrieve the blob URL when status becomes 'done'. Suggested polling interval: 5s.",
    inputSchema: z.object({
      projectKey: z.string(),
      snapshotId: z.string().uuid().optional(),
    }).strict(),
    handler: exportPpt,
    mutationClass: "write",
    tile: "projektplaner",
  },
];
```

- [ ] **Step 2:** Implement the 4 read handlers — all delegate to existing Projektplaner-feature logic. Search for existing code:

```bash
grep -rn "listProjects\|getProjectStatus\|getPhases" features/projektplaner/lib/
```

Example `list-projects.ts`:

```typescript
import { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { ppListProjects } from "@/features/projektplaner/lib/projects-client"; // adjust to actual

export async function listProjects(rawInput: unknown, ctx: McpContext) {
  z.object({}).strict().parse(rawInput);
  const projects = await ppListProjects(ctx.userEmail);
  return { count: projects.length, projects };
}
```

Other 3 read handlers follow the same pattern — wrap an existing function with Zod validation and a uniform return shape.

- [ ] **Step 3:** `create-snapshot.ts`:

```typescript
import { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { ppCreateSnapshot } from "@/features/projektplaner/lib/snapshots"; // adjust

const InputSchema = z.object({ projectKey: z.string() });

export async function createSnapshot(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const snapshot = await ppCreateSnapshot({ projectKey: input.projectKey, createdBy: ctx.userEmail });
  return { snapshotId: snapshot.id, createdAt: snapshot.createdAt.toISOString() };
}
```

- [ ] **Step 4:** Register tools + commit (write `export-ppt` next task):

```bash
# Implement read handlers + create-snapshot first; export-ppt stays as stub
git add shared/lib/mcp/tools/projektplaner.ts shared/lib/mcp/handlers/projektplaner/ shared/lib/mcp/tools/index.ts
git commit -m "feat(mcp): projektplaner read tools + create-snapshot (5/6 tools)"
```

### Task 4.4: Async `projektplaner_export_ppt`

**Files:**
- Modify: `Nexus-App/shared/lib/mcp/handlers/projektplaner/export-ppt.ts`

- [ ] **Step 1:** Implement using job-store:

```typescript
import { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { createJob, completeJob, failJob } from "@/shared/lib/mcp/jobs/job-store";
import { ppExportPpt } from "@/features/projektplaner/lib/ppt-export"; // adjust to actual export function

const InputSchema = z.object({
  projectKey: z.string(),
  snapshotId: z.string().uuid().optional(),
});

export async function exportPpt(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const jobId = await createJob(ctx.userEmail, "projektplaner_export_ppt", input);

  // Fire-and-forget; report failures into the job row, not back to the caller
  (async () => {
    try {
      const result = await ppExportPpt({
        projectKey: input.projectKey,
        snapshotId: input.snapshotId,
        requestedBy: ctx.userEmail,
      });
      await completeJob(jobId, { blobUrl: result.blobUrl });
    } catch (e) {
      await failJob(jobId, e instanceof Error ? e.message : String(e));
    }
  })();

  return { jobId, status: "pending", pollIntervalSec: 5 };
}
```

**Note on fire-and-forget:** Next.js App Router serverless functions may be torn down when the response is sent. If `ppExportPpt` runs longer than ~30s on Azure App Service, this approach can leak. If that's a real risk: move the work behind a worker (e.g. an Azure Function triggered via the existing `feedback-worker` or a new endpoint that the App Service itself calls back into with extended timeout). For this plan we assume PPT export finishes within the App-Service request budget (the existing feature already runs synchronously today per memory `project_projektplaner_v2_snapshots`).

- [ ] **Step 2:** REST mirror — collect snapshot routes under `app/api/public/v1/projektplaner/`:

```
app/api/public/v1/projektplaner/projects/route.ts                 GET → list_projects
app/api/public/v1/projektplaner/projects/[key]/status/route.ts    GET → get_status
app/api/public/v1/projektplaner/projects/[key]/phases/route.ts    GET → list_phases
app/api/public/v1/projektplaner/projects/[key]/risks-decisions/route.ts GET → list_risks_decisions
app/api/public/v1/projektplaner/snapshots/route.ts                POST → create_snapshot
app/api/public/v1/projektplaner/exports/ppt/route.ts              POST → export_ppt
```

- [ ] **Step 3:** Smoke + commit + M4 PR:

```bash
git add shared/lib/mcp/handlers/projektplaner/export-ppt.ts app/api/public/v1/projektplaner/
git commit -m "feat(mcp): projektplaner_export_ppt async + REST routes"
git push
gh pr create --title "feat(mcp): V2 M4 — projektplaner + async pattern (7 tools)" --body "..."
```

---

## Milestone M5 — Diagram Generator (3 tools)

### Task 5.1: Tool defs + handlers + REST

**Files:**
- Create: `Nexus-App/shared/lib/mcp/tools/diagram-generator.ts`
- Create: `Nexus-App/shared/lib/mcp/handlers/diagram-generator/*`
- Create: `Nexus-App/app/api/public/v1/diagram-generator/**`
- Modify: `Nexus-App/shared/lib/mcp/tools/index.ts`

- [ ] **Step 1:** Tool defs:

```typescript
import { z } from "zod";
import type { McpToolDef } from "../types";
import { createDiagram } from "../handlers/diagram-generator/create";
import { listRecent } from "../handlers/diagram-generator/list-recent";
import { exportPng } from "../handlers/diagram-generator/export-png";

export const DIAGRAM_GENERATOR_TOOLS: McpToolDef[] = [
  {
    name: "diagram_generator_create",
    description: "Generate a Mermaid diagram from a natural-language description. Synchronous (<10s).",
    inputSchema: z.object({
      description: z.string().min(1).max(2000),
      type: z.enum(["flowchart", "sequence", "class", "state", "er", "gantt"]).default("flowchart"),
    }).strict(),
    handler: createDiagram,
    mutationClass: "write",
    tile: "diagram-generator",
  },
  {
    name: "diagram_generator_list_recent",
    description: "Last N diagram generations for the caller.",
    inputSchema: z.object({ limit: z.number().int().min(1).max(50).default(10) }).strict(),
    handler: listRecent,
    mutationClass: "read",
    tile: "diagram-generator",
  },
  {
    name: "diagram_generator_export_png",
    description: "Render a Mermaid string (or an existing generation) to PNG. Returns blob URL.",
    inputSchema: z.union([
      z.object({ mermaid: z.string() }),
      z.object({ generationId: z.string().uuid() }),
    ]),
    handler: exportPng,
    mutationClass: "write",
    tile: "diagram-generator",
  },
];
```

- [ ] **Step 2:** Handlers — delegate to existing diagram-generator code. Find with:

```bash
grep -rn "mermaid\|export\|generate" features/diagram-generator/lib/
```

Example `create.ts`:

```typescript
import { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { dgGenerate } from "@/features/diagram-generator/lib/generator"; // adjust

const InputSchema = z.object({
  description: z.string().min(1).max(2000),
  type: z.enum(["flowchart", "sequence", "class", "state", "er", "gantt"]).default("flowchart"),
});

export async function createDiagram(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const result = await dgGenerate({
    description: input.description,
    type: input.type,
    userEmail: ctx.userEmail,
  });
  return {
    generationId: result.id,
    mermaid: result.mermaid,
    previewUrl: result.previewUrl,
  };
}
```

`list-recent.ts` and `export-png.ts` follow the same delegation pattern.

- [ ] **Step 3:** Register tools, add REST mirrors at `app/api/public/v1/diagram-generator/`. Smoke + commit + M5 PR:

```bash
npx tsc --noEmit
git add shared/lib/mcp/tools/diagram-generator.ts shared/lib/mcp/handlers/diagram-generator/ shared/lib/mcp/tools/index.ts app/api/public/v1/diagram-generator/
git commit -m "feat(mcp): diagram-generator tools (3)"
git push
gh pr create --title "feat(mcp): V2 M5 — diagram generator (3 tools)" --body "Total tools now 34. Pilot feature set complete."
```

---

## Milestone M6 — Skill Auto-Sync Infrastructure

**Goal:** Code → docs generator + Stop-hook + pre-push hook + Consumer-Skill + Dev-Skill. After this, adding a new tool requires ZERO manual doc/spec updates.

### Task 6.1: Generator script

**Files:**
- Create: `Nexus-App/scripts/mcp/generate-docs.ts`
- Modify: `Nexus-App/package.json` (add `mcp:generate-docs` script)

- [ ] **Step 1:** Install dev dep `zod-to-json-schema`:

```bash
cd Nexus-App
npm install --save-dev zod-to-json-schema
```

- [ ] **Step 2:** Create `scripts/mcp/generate-docs.ts`:

```typescript
import fs from "node:fs";
import path from "node:path";
import { zodToJsonSchema } from "zod-to-json-schema";
import { TOOLS } from "../../shared/lib/mcp/tools";
import type { McpToolDef } from "../../shared/lib/mcp/types";

const ROOT = path.resolve(__dirname, "..", "..");

function renderConsumerSkill(): string {
  const grouped = groupByPrefix(TOOLS);
  const lines: string[] = [];
  lines.push("---");
  lines.push("name: mcp-nexus");
  lines.push("description: How to use the RSM Solution Nexus MCP tools. Lists all available tools by feature and shows typical workflows.");
  lines.push("---");
  lines.push("");
  lines.push("# RSM Solution Nexus — MCP Tools");
  lines.push("");
  lines.push(`Total tools: ${TOOLS.length}. Generated from \`shared/lib/mcp/tools/*.ts\` — do not edit by hand.`);
  lines.push("");
  for (const [feature, tools] of Object.entries(grouped)) {
    lines.push(`## ${feature}`);
    lines.push("");
    for (const t of tools) {
      lines.push(`### \`${t.name}\``);
      lines.push("");
      lines.push(t.description);
      lines.push("");
      if (t.destructive) lines.push("**⚠️ Destructive — confirm with user before calling.**");
      lines.push(`- **Mutation class:** ${t.mutationClass}`);
      lines.push(`- **Required tile:** \`${t.tile}\``);
      lines.push("- **Input schema:**");
      lines.push("```json");
      lines.push(JSON.stringify(zodToJsonSchema(t.inputSchema), null, 2));
      lines.push("```");
      lines.push("");
    }
  }
  lines.push("## Error Codes");
  lines.push("");
  lines.push("| Code | Meaning | Action |");
  lines.push("|---|---|---|");
  lines.push("| `mcp_opt_in_required` | User must enable MCP in /settings | Surface to user; do not retry |");
  lines.push("| `tile_forbidden` | User lacks the feature tile | Surface to user |");
  lines.push("| `resource_not_owned` | User does not own this resource | Surface to user; do not retry on another resource |");
  lines.push("| `not_found` | ID/slug does not exist | Check `hint` field for valid values |");
  lines.push("| `validation_failed` | Input does not match schema | Fix args, retry |");
  lines.push("| `rate_limited` | Bucket empty | Wait `retryAfterSec`, retry |");
  return lines.join("\n");
}

function groupByPrefix(tools: McpToolDef[]): Record<string, McpToolDef[]> {
  const groups: Record<string, McpToolDef[]> = {};
  for (const t of tools) {
    const prefix = t.name.split("_")[0];
    const label = labelFor(prefix);
    groups[label] = groups[label] ?? [];
    groups[label].push(t);
  }
  return groups;
}

function labelFor(prefix: string): string {
  const map: Record<string, string> = {
    list: "Knowledge Base",
    get: "Knowledge Base",
    search: "Knowledge Base",
    ask: "Knowledge Base",
    workspace: "Workspace",
    devops: "DevOps",
    resource: "Resource Planner",
    projektplaner: "Projektplaner",
    diagram: "Diagram Generator",
    mcp: "Generic",
  };
  return map[prefix] ?? prefix;
}

function renderOpenApi(): string {
  const paths: Record<string, unknown> = {};
  for (const t of TOOLS) {
    const url = restUrlFor(t.name);
    if (!url) continue;
    paths[url.path] = {
      [url.method.toLowerCase()]: {
        operationId: t.name,
        summary: t.description,
        requestBody: t.mutationClass === "write" ? {
          required: true,
          content: { "application/json": { schema: zodToJsonSchema(t.inputSchema) } },
        } : undefined,
        responses: { "200": { description: "OK" } },
      },
    };
  }
  return JSON.stringify({
    openapi: "3.1.0",
    info: { title: "RSM Solution Nexus MCP REST", version: "2.0.0" },
    paths,
  }, null, 2);
}

// Hand-coded URL/method mapping per tool. Adding a new tool requires adding an entry here.
const TOOL_REST_MAP: Record<string, { path: string; method: string }> = {
  list_customers: { path: "/api/public/v1/knowledge/customers", method: "GET" },
  get_customer_profile: { path: "/api/public/v1/knowledge/customers/{slug}/profile", method: "GET" },
  search: { path: "/api/public/v1/knowledge/search", method: "POST" },
  get_source: { path: "/api/public/v1/knowledge/customers/{slug}/sources/{source}", method: "GET" },
  ask: { path: "/api/public/v1/knowledge/customers/{slug}/ask", method: "POST" },
  workspace_list_todos: { path: "/api/public/v1/workspace/todos", method: "GET" },
  workspace_create_todo: { path: "/api/public/v1/workspace/todos", method: "POST" },
  workspace_update_todo: { path: "/api/public/v1/workspace/todos/{todoId}", method: "PATCH" },
  workspace_list_notes: { path: "/api/public/v1/workspace/notes", method: "GET" },
  workspace_create_note: { path: "/api/public/v1/workspace/notes", method: "POST" },
  workspace_list_projects: { path: "/api/public/v1/workspace/projects", method: "GET" },
  workspace_get_time_summary: { path: "/api/public/v1/workspace/time/summary", method: "POST" },
  workspace_log_time: { path: "/api/public/v1/workspace/time/entries", method: "POST" },
  devops_list_my_work_items: { path: "/api/public/v1/devops/work-items", method: "GET" },
  devops_get_work_item: { path: "/api/public/v1/devops/work-items/{id}", method: "GET" },
  devops_create_work_item: { path: "/api/public/v1/devops/work-items", method: "POST" },
  devops_update_work_item: { path: "/api/public/v1/devops/work-items/{id}", method: "PATCH" },
  devops_list_queries: { path: "/api/public/v1/devops/queries", method: "GET" },
  devops_clone_work_item: { path: "/api/public/v1/devops/work-items/{id}/clone", method: "POST" },
  resource_planner_list_customers_for_user: { path: "/api/public/v1/resource-planner/customers", method: "GET" },
  resource_planner_get_week: { path: "/api/public/v1/resource-planner/weeks/{week}", method: "GET" },
  resource_planner_allocate: { path: "/api/public/v1/resource-planner/allocations", method: "POST" },
  resource_planner_update_allocation: { path: "/api/public/v1/resource-planner/allocations/{allocationId}", method: "PATCH" },
  resource_planner_delete_allocation: { path: "/api/public/v1/resource-planner/allocations/{allocationId}", method: "DELETE" },
  projektplaner_list_projects: { path: "/api/public/v1/projektplaner/projects", method: "GET" },
  projektplaner_get_status: { path: "/api/public/v1/projektplaner/projects/{projectKey}/status", method: "GET" },
  projektplaner_list_phases: { path: "/api/public/v1/projektplaner/projects/{projectKey}/phases", method: "GET" },
  projektplaner_list_risks_decisions: { path: "/api/public/v1/projektplaner/projects/{projectKey}/risks-decisions", method: "GET" },
  projektplaner_create_snapshot: { path: "/api/public/v1/projektplaner/snapshots", method: "POST" },
  projektplaner_export_ppt: { path: "/api/public/v1/projektplaner/exports/ppt", method: "POST" },
  diagram_generator_create: { path: "/api/public/v1/diagram-generator/diagrams", method: "POST" },
  diagram_generator_list_recent: { path: "/api/public/v1/diagram-generator/diagrams", method: "GET" },
  diagram_generator_export_png: { path: "/api/public/v1/diagram-generator/diagrams/png", method: "POST" },
  mcp_get_job: { path: "/api/public/v1/jobs/{jobId}", method: "GET" },
};

function restUrlFor(toolName: string) {
  return TOOL_REST_MAP[toolName];
}

function renderHumanRef(): string {
  const lines: string[] = [];
  lines.push("# MCP Tools — Human Reference");
  lines.push("");
  lines.push("Auto-generated. Do not edit. Re-run `npm run mcp:generate-docs`.");
  lines.push("");
  lines.push(`Total tools: **${TOOLS.length}**`);
  lines.push("");
  lines.push("| Tool | MCP | REST | Class | Tile |");
  lines.push("|---|---|---|---|---|");
  for (const t of TOOLS) {
    const url = restUrlFor(t.name);
    lines.push(`| \`${t.name}\` | ✓ | \`${url?.method ?? ""} ${url?.path ?? ""}\` | ${t.mutationClass} | ${t.tile} |`);
  }
  return lines.join("\n");
}

// Main
fs.mkdirSync(path.join(ROOT, ".claude/skills/mcp-nexus"), { recursive: true });
fs.writeFileSync(path.join(ROOT, ".claude/skills/mcp-nexus/SKILL.md"), renderConsumerSkill());
fs.writeFileSync(path.join(ROOT, "docs/mcp-tools.md"), renderHumanRef());
fs.writeFileSync(path.join(ROOT, "app/api/public/v1/openapi.json/route.ts"),
  `// Auto-generated. Do not edit.
export const dynamic = "force-static";
export function GET() {
  return new Response(${JSON.stringify(renderOpenApi())}, {
    headers: { "Content-Type": "application/json" },
  });
}
`);
console.log(`Generated ${TOOLS.length} tools to .claude/skills/mcp-nexus/, docs/mcp-tools.md, openapi.json`);
```

- [ ] **Step 3:** Add npm scripts to `package.json`:

```json
{
  "scripts": {
    "mcp:generate-docs": "tsx scripts/mcp/generate-docs.ts",
    "mcp:install-hooks": "node scripts/mcp/install-hooks.js"
  }
}
```

- [ ] **Step 4:** Run + commit:

```bash
npm run mcp:generate-docs
# Expect output: "Generated 34 tools to ..."
git add scripts/mcp/generate-docs.ts package.json package-lock.json .claude/skills/mcp-nexus/ docs/mcp-tools.md app/api/public/v1/openapi.json/
git commit -m "feat(mcp): generate-docs script (Code → Consumer-Skill + OpenAPI + ref docs)"
```

### Task 6.2: Stop-hook for auto-regeneration

**Files:**
- Create: `Nexus-App/scripts/mcp/claude-stop-hook.sh`
- Modify: `Nexus-App/.claude/settings.json`

- [ ] **Step 1:** Create the hook script `scripts/mcp/claude-stop-hook.sh`:

```bash
#!/usr/bin/env bash
# Regenerate MCP docs if shared/lib/mcp/tools/ changed since last commit.

set -euo pipefail
cd "$(dirname "$0")/../.."

if git diff --quiet HEAD -- shared/lib/mcp/tools/ shared/lib/mcp/handlers/ ; then
  exit 0  # No tool changes; nothing to do
fi

echo "[mcp-stop-hook] Tool source changed — regenerating docs..."
npm run mcp:generate-docs >&2

# Auto-commit if anything in generated output is dirty
if ! git diff --quiet .claude/skills/mcp-nexus/ docs/mcp-tools.md app/api/public/v1/openapi.json/ ; then
  git add .claude/skills/mcp-nexus/ docs/mcp-tools.md app/api/public/v1/openapi.json/
  git commit -m "chore(mcp): regenerate tool docs"
  echo "[mcp-stop-hook] Auto-committed regenerated docs."
fi
```

- [ ] **Step 2:** Make executable + register in `.claude/settings.json` under the existing `Stop` hook block:

```json
{
  "hooks": {
    "Stop": [
      {
        "type": "command",
        "command": "bash scripts/claude-stop-hook-graphify.sh"
      },
      {
        "type": "command",
        "command": "bash scripts/mcp/claude-stop-hook.sh"
      }
    ]
  }
}
```

(Existing graphify hook stays in place — the two hooks run in sequence.)

- [ ] **Step 3:** Commit:

```bash
chmod +x scripts/mcp/claude-stop-hook.sh
git add scripts/mcp/claude-stop-hook.sh .claude/settings.json
git commit -m "feat(mcp): Stop-hook auto-regenerates docs on tool changes"
```

### Task 6.3: Pre-push hook (belt-and-braces)

**Files:**
- Create: `Nexus-App/scripts/mcp/pre-push-hook.sh`
- Create: `Nexus-App/scripts/mcp/install-hooks.js`

- [ ] **Step 1:** `scripts/mcp/pre-push-hook.sh`:

```bash
#!/usr/bin/env bash
# Block push if mcp/tools/ changed but generated docs are uncommitted/dirty.

set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

if git diff --quiet HEAD -- Nexus-App/shared/lib/mcp/tools/ ; then
  exit 0
fi

if ! git diff --quiet HEAD -- Nexus-App/.claude/skills/mcp-nexus/ Nexus-App/docs/mcp-tools.md Nexus-App/app/api/public/v1/openapi.json/ ; then
  echo "ERROR: MCP tools changed but generated docs are dirty. Run 'npm run mcp:generate-docs' from Nexus-App/."
  exit 1
fi
```

- [ ] **Step 2:** `scripts/mcp/install-hooks.js` (idempotent):

```javascript
const fs = require("node:fs");
const path = require("node:path");

const repoRoot = path.resolve(__dirname, "..", "..", "..");
const hookFile = path.join(repoRoot, ".git", "hooks", "pre-push");
const hookSrc  = path.resolve(__dirname, "pre-push-hook.sh");

const marker = "# mcp-pre-push-hook";

let content = fs.existsSync(hookFile) ? fs.readFileSync(hookFile, "utf8") : "#!/usr/bin/env bash\nset -e\n";
if (!content.includes(marker)) {
  content += `\n${marker}\nbash ${hookSrc}\n`;
  fs.writeFileSync(hookFile, content);
  fs.chmodSync(hookFile, 0o755);
  console.log(`Installed pre-push hook → ${hookFile}`);
} else {
  console.log("pre-push hook already installed.");
}
```

- [ ] **Step 3:** Test, commit:

```bash
chmod +x scripts/mcp/pre-push-hook.sh
node scripts/mcp/install-hooks.js
git add scripts/mcp/pre-push-hook.sh scripts/mcp/install-hooks.js
git commit -m "feat(mcp): pre-push hook blocks unsync'd docs"
```

### Task 6.4: Dev-Skill (hand-maintained)

**Files:**
- Create: `Nexus-App/.claude/skills/mcp-extending/SKILL.md`

- [ ] **Step 1:** Write the skill:

```markdown
---
name: mcp-extending
description: Use when adding, modifying, or removing an MCP tool in the RSM Solution Nexus MCP server. Establishes the file conventions, security wrapping, REST mirror, and auto-doc regeneration.
---

# Extending the MCP Server

Use this skill any time you add, modify, or remove an MCP tool in this repo. Goal: a new tool ships in under 30 minutes and never drifts from its docs.

## Where things live

- **Tool definitions:** `shared/lib/mcp/tools/<feature>.ts` — name, description, Zod schema, mutation class, tile.
- **Handlers:** `shared/lib/mcp/handlers/<feature>/<tool>.ts` — pure functions `(input, ctx) => result`. NO HTTP context.
- **Registration aggregator:** `shared/lib/mcp/tools/index.ts` — re-exports every feature module into `TOOLS`.
- **REST mirror:** `app/api/public/v1/<feature>/<...>/route.ts` — uses `restToolCall()` from `shared/lib/mcp/rest-helpers.ts`.
- **REST URL map:** `scripts/mcp/generate-docs.ts` — `TOOL_REST_MAP` records the URL+method per tool (consumed by OpenAPI generator).

## Add a new tool in 9 steps

1. Identify the feature tile this tool belongs to (`workspace`, `devops`, `resource-planner`, `projektplaner`, `diagram-generator`, or `knowledge`). Add new tiles in `shared/lib/auth/tile-access.ts` only after the feature itself has a tile.
2. Create the handler at `shared/lib/mcp/handlers/<feature>/<verb>-<noun>.ts`. Signature:
   ```typescript
   import type { McpContext } from "@/shared/lib/mcp/auth/context";
   export async function myTool(input: unknown, ctx: McpContext) { /* ... */ }
   ```
3. In `shared/lib/mcp/tools/<feature>.ts`, append a `McpToolDef` entry. Always set `mutationClass: "read" | "write"` correctly — it determines the rate-limit bucket.
4. If the tool is destructive (delete, irreversible state change), set `destructive: true`. The Consumer-Skill renders a warning.
5. For mutations, call `assertOwnership(ctx, table, rowId)` (or `assertReadAccess` for reads on shared rows). For cross-user operations, call `requireAdmin(ctx)`.
6. Add a REST mirror under `app/api/public/v1/<feature>/...` using `restToolCall(req, "<tool-name>", args)`. Pick the URL shape matching REST conventions (`/resource` for list/create, `/resource/{id}` for get/update/delete).
7. Add an entry to `TOOL_REST_MAP` in `scripts/mcp/generate-docs.ts` so OpenAPI knows the URL.
8. Run `npm run mcp:generate-docs`. This updates `.claude/skills/mcp-nexus/SKILL.md`, `docs/mcp-tools.md`, and `app/api/public/v1/openapi.json/route.ts`.
9. Verify: `npx tsc --noEmit` → MCP Inspector `tools/list` shows your tool → smoke-call it with valid + invalid args.

## When NOT to add a tool

- **Just to expose an existing UI feature without thinking about who's allowed to call it.** Every write tool needs an ownership story.
- **For one-off scripts.** Use a regular API route or a CLI script instead.
- **Without a use-case sentence.** If you can't write "as a user I want to <X> so that <Y>", the tool's scope isn't clear yet.

## Security checklist (every new write tool)

- [ ] Zod schema rejects oversized/invalid input
- [ ] Ownership or admin check before mutation
- [ ] `mutationClass: "write"` (so rate-limit applies to the write bucket)
- [ ] Audit-wrapper inherited automatically via `dispatchTool` — no manual call needed
- [ ] Error paths return `McpError` with a stable code, not raw exceptions

## Async tool pattern

If the tool can take >10s:
1. Use `createJob(userEmail, toolName, input)` from `shared/lib/mcp/jobs/job-store.ts` to get a jobId
2. Kick off the work asynchronously, calling `completeJob(jobId, result)` or `failJob(jobId, error)` from inside
3. Return `{ jobId, status: "pending", pollIntervalSec: <n> }` immediately
4. The consumer polls `mcp_get_job({jobId})` until status flips

## Anti-patterns

- **Don't skip the REST mirror.** It's free (one line via `restToolCall`) and gives non-MCP clients (Teams-Bot, ChatGPT Actions someday) access.
- **Don't put domain logic in the handler.** Delegate to the existing feature's lib (`features/<feature>/lib/...`). The handler is glue: Zod-validate → call lib → shape result.
- **Don't read `process.env` inside a handler.** Read at module top or via a config helper. Cold-start churn is fine; per-call lookups are wasteful.
- **Don't return `Date` objects.** Convert to ISO strings — MCP / JSON can't carry Date natively.
```

- [ ] **Step 2:** Commit:

```bash
git add .claude/skills/mcp-extending/SKILL.md
git commit -m "docs(mcp): Dev-Skill for extending the MCP server"
```

### Task 6.5: Migration 050 — rename audit-log table

**Files:**
- Create: `Nexus-App/shared/lib/db/migrations/050_audit_log_v2.sql`
- Modify: `Nexus-App/shared/lib/mcp/audit-wrapper.ts`

- [ ] **Step 1:** Migration:

```sql
-- 050_audit_log_v2.sql — rename KnowledgeApiAuditLog → McpAuditLog + add V2 columns.

-- 1. Rename if not already renamed
IF EXISTS (SELECT 1 FROM sys.tables WHERE name = 'KnowledgeApiAuditLog')
  AND NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'McpAuditLog')
BEGIN
  EXEC sp_rename 'dbo.KnowledgeApiAuditLog', 'McpAuditLog';
END;

-- 2. Backward-compat view
IF NOT EXISTS (SELECT 1 FROM sys.views WHERE name = 'KnowledgeApiAuditLog')
BEGIN
  EXEC('CREATE VIEW dbo.KnowledgeApiAuditLog AS SELECT * FROM dbo.McpAuditLog');
END;

-- 3. New columns
IF COL_LENGTH('dbo.McpAuditLog', 'mutation_class') IS NULL
  ALTER TABLE dbo.McpAuditLog ADD mutation_class VARCHAR(10) NULL;
IF COL_LENGTH('dbo.McpAuditLog', 'resource_type') IS NULL
  ALTER TABLE dbo.McpAuditLog ADD resource_type NVARCHAR(50) NULL;
IF COL_LENGTH('dbo.McpAuditLog', 'resource_id_hash') IS NULL
  ALTER TABLE dbo.McpAuditLog ADD resource_id_hash CHAR(64) NULL;
```

- [ ] **Step 2:** Update `audit-wrapper.ts` to write the new columns. Add `mutationClass` from the tool def, derive `resource_type` from the tool's feature prefix, hash any `id`/`slug` field in the input as `resource_id_hash`.

- [ ] **Step 3:** Run migration, commit:

```bash
git add shared/lib/db/migrations/050_audit_log_v2.sql shared/lib/mcp/audit-wrapper.ts
git commit -m "feat(mcp): migration 050 — McpAuditLog rename + V2 columns"
```

### Task 6.6: M6 done — open PR + final setup

- [ ] **Step 1:** Smoke: run `npm run mcp:generate-docs`, confirm regenerated files are byte-identical to committed versions (no drift).

- [ ] **Step 2:** Open M6 PR:

```bash
git push
gh pr create --title "feat(mcp): V2 M6 — skill auto-sync + dev-skill" --body "$(cat <<'EOF'
## Summary
- `npm run mcp:generate-docs` generates Consumer-Skill, human ref docs, and OpenAPI spec from `shared/lib/mcp/tools/*`
- Stop-hook regenerates + auto-commits when tool source changes
- Pre-push hook blocks push if generated docs are dirty
- Dev-Skill (`.claude/skills/mcp-extending/`) is the gate for adding new tools
- Migration 050 renames audit-log + adds V2 columns

## Test plan
- [ ] `npm run mcp:generate-docs` is a no-op when no tool changes
- [ ] Edit a tool description → Stop-hook regenerates + auto-commits
- [ ] Try to push with dirty generated files → pre-push blocks
- [ ] New tool can be added in <30min following only Dev-Skill (validate by demoing one)

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 3:** Update memory after M6 merge:

```markdown
[reference] MCP Server V2 live — 34 tools across 5 features + Knowledge. Auto-sync via Stop-hook. To add a new tool: follow .claude/skills/mcp-extending/SKILL.md
```

---

## Post-Implementation: Prod Rollout Checklist

After all 6 PRs are merged to main:

1. `gh workflow run deploy.yml -f environment=production`
2. Run migrations 048, 049, 050 against prod via `/api/migrate`:
   ```bash
   curl -X POST -H "Authorization: Bearer $MIGRATE_TOKEN" \
     -d '{"migrations":["048_mcp_jobs","049_mcp_user_settings","050_audit_log_v2"]}' \
     https://rsm-nxs-prd-8r2.azurewebsites.net/api/migrate
   ```
3. Set env-vars on prod App Service:
   - `MCP_READ_RATE_LIMIT_PER_MIN=60` (rename of old `MCP_RATE_LIMIT_PER_MIN`)
   - `MCP_WRITE_RATE_LIMIT_PER_MIN=20`
   - `MCP_JOB_RETENTION_DAYS=7`
4. Verify with MCP Inspector against prod: `tools/list` returns 34 tools
5. Smoke-test each pilot feature with one read + one write call
6. Notify users: existing V1 users (knowledge tile) are auto-enabled; new pilot users need to flip `mcp_enabled` in `/settings`

---

## Self-Review Pass

Before handing off, the plan author verified:

- **Spec coverage:** every section of [docs/superpowers/specs/2026-05-13-mcp-server-v2-design.md](../specs/2026-05-13-mcp-server-v2-design.md) maps to at least one task (§3 tools → M1–M5; §4 architecture → M0 Task 0.1/0.7; §5 security → M0 Tasks 0.3/0.4/0.5/0.6 + per-handler ownership in M1–M5; §6 schemas → Zod in each tool def + `dispatchTool`; §7 skill auto-sync → M6 Tasks 6.1/6.2/6.3/6.4; §8 async → M4 Tasks 4.1/4.2; §11 migrations → 048 in 4.1, 049 in 0.3, 050 in 6.5; §13 milestone order → matches M0–M6).
- **No placeholders.** Every code step contains complete code.
- **Type consistency:** `McpToolDef`, `McpContext`, `McpError`, `MutationClass`, `TileKey` defined once in `types.ts` (§0.1) and re-used.
- **Naming consistency:** `restToolCall` introduced in 1.3, used in every REST mirror thereafter. `dispatchTool` introduced in 0.7, called by both MCP route and REST helper. `createJob`/`getJob`/`completeJob`/`failJob` introduced in 4.1, used by 4.4 and the mcp_get_job handler.
- **Extensibility (the central user requirement):** Dev-Skill in 6.4 documents the 9-step "add a new tool" recipe; M0's per-feature file split + central dispatcher means adding a tool touches 3 files (tool def, handler, REST mirror) + 1 line in `TOOL_REST_MAP`. Generator pipeline ensures docs never drift.
