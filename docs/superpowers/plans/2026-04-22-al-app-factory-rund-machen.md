# AL App Factory — Rund machen — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** AL App Factory polieren — Sessions in DB, UX-Polish, Reliability-Fixes, Unit-Tests — damit ~10 interne Berater das Feature produktiv nutzen können.

**Architecture:** Drei Milestones, jeweils eigener PR. M1 führt zwei neue Tabellen (`AlFactorySessions` / `AlFactoryMessages`), sechs CRUD-Routen und eine Resume-Page ein. M2 verdrahtet Auto-Fixes, ersetzt generische Error-Messages durch strukturierte `ErrorCode` + `<ErrorAlert>`, lift alle hardcodierten UI-Strings nach `ALAppFactory.*` i18n. M3 fixt `/tmp/al-gen` → `os.tmpdir()`, macht Build-Timeout konfigurierbar, bringt Automator-Idempotenz via GitHub-Commit-Log, zieht Vitest für Unit-Tests auf Lib-Code ein.

**Tech Stack:** Next.js 15 App Router, Azure SQL (`mssql`), NextAuth v5, Radix UI, Tailwind v4, next-intl, Vitest (neu).

**Spec:** `docs/superpowers/specs/2026-04-22-al-app-factory-rund-machen-design.md`

**Worktree:** `Nexus-App/.worktrees/al-factory-rund` auf Branch `improve/al-app-factory-rund-machen`.

**Alle Pfade** in diesem Plan sind relativ zu `Nexus-App/` (Git-Repo-Root).

---

## Milestone 1 — Persistence

### Task 1.1: Migration 026 — AlFactorySessions & AlFactoryMessages

**Files:**
- Create: `shared/lib/db/migrations/026_al_factory_sessions.sql`

- [ ] **Step 1: Create migration file**

```sql
-- =============================================
-- 026: AL App Factory - Sessions & Messages
-- Persistente Factory-Sessions pro User (mit Blueprint-Snapshot,
-- Chat-History, optional geteilt via is_shared).
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('AlFactorySessions') AND type = 'U')
BEGIN
    CREATE TABLE AlFactorySessions (
        id              UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        user_id         INT              NOT NULL,
        title           NVARCHAR(500)    NOT NULL,
        mode            NVARCHAR(16)     NOT NULL,
        target_repo     NVARCHAR(MAX)    NULL,
        blueprint       NVARCHAR(MAX)    NULL,
        base_blueprint  NVARCHAR(MAX)    NULL,
        is_shared       BIT              NOT NULL DEFAULT 0,
        last_build      NVARCHAR(MAX)    NULL,
        created_at      DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
        updated_at      DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
        archived_at     DATETIME2        NULL,
        CONSTRAINT FK_AlFactorySessions_User FOREIGN KEY (user_id) REFERENCES WorkspaceUsers(id) ON DELETE CASCADE,
        CONSTRAINT CK_AlFactorySessions_Mode CHECK (mode IN ('new','extend'))
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_AlFactorySessions_UserUpdated' AND object_id = OBJECT_ID('AlFactorySessions'))
BEGIN
    CREATE INDEX IX_AlFactorySessions_UserUpdated
        ON AlFactorySessions (user_id, archived_at, updated_at DESC);
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_AlFactorySessions_Shared' AND object_id = OBJECT_ID('AlFactorySessions'))
BEGIN
    CREATE INDEX IX_AlFactorySessions_Shared
        ON AlFactorySessions (is_shared, archived_at, updated_at DESC)
        WHERE is_shared = 1;
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('AlFactoryMessages') AND type = 'U')
BEGIN
    CREATE TABLE AlFactoryMessages (
        id          UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        session_id  UNIQUEIDENTIFIER NOT NULL,
        role        NVARCHAR(20)     NOT NULL,
        content     NVARCHAR(MAX)    NOT NULL,
        metadata    NVARCHAR(MAX)    NULL,
        created_at  DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_AlFactoryMessages_Session FOREIGN KEY (session_id) REFERENCES AlFactorySessions(id) ON DELETE CASCADE,
        CONSTRAINT CK_AlFactoryMessages_Role CHECK (role IN ('user','assistant','system'))
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_AlFactoryMessages_SessionCreated' AND object_id = OBJECT_ID('AlFactoryMessages'))
BEGIN
    CREATE INDEX IX_AlFactoryMessages_SessionCreated
        ON AlFactoryMessages (session_id, created_at ASC);
END
GO

-- Backfill default tile permission for existing non-admin users
IF EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('WorkspaceTilePermissions') AND type = 'U')
BEGIN
    INSERT INTO WorkspaceTilePermissions (user_id, tile_key, is_enabled)
    SELECT u.id, 'al-app-factory', 1
    FROM WorkspaceUsers u
    WHERE NOT EXISTS (
        SELECT 1 FROM WorkspaceTilePermissions p
        WHERE p.user_id = u.id AND p.tile_key = 'al-app-factory'
    );
END
GO
```

- [ ] **Step 2: Commit**

```bash
git add shared/lib/db/migrations/026_al_factory_sessions.sql
git commit -m "feat(al-app-factory): migration 026 for sessions + messages tables"
```

**Note:** Migration wird erst in Task 1.16 via `/api/migrate` auf Prod ausgeführt.

---

### Task 1.2: Error-Helper — `errors.ts` + `api-response.ts`

**Files:**
- Create: `features/al-app-factory/lib/errors.ts`
- Create: `features/al-app-factory/lib/api-response.ts`

- [ ] **Step 1: Create `errors.ts`**

```ts
// features/al-app-factory/lib/errors.ts
export const ErrorCode = {
    UNAUTHORIZED:         'UNAUTHORIZED',
    FORBIDDEN:            'FORBIDDEN',
    NOT_FOUND:            'NOT_FOUND',
    VALIDATION_FAILED:    'VALIDATION_FAILED',
    LLM_TIMEOUT:          'LLM_TIMEOUT',
    LLM_RESPONSE_INVALID: 'LLM_RESPONSE_INVALID',
    GITHUB_AUTH:          'GITHUB_AUTH',
    GITHUB_RATE_LIMIT:    'GITHUB_RATE_LIMIT',
    TEMPLATE_NOT_FOUND:   'TEMPLATE_NOT_FOUND',
    BUILD_TIMEOUT:        'BUILD_TIMEOUT',
    BUILD_FAILED:         'BUILD_FAILED',
    INTERNAL_ERROR:       'INTERNAL_ERROR',
} as const;

export type ErrorCode = typeof ErrorCode[keyof typeof ErrorCode];

export interface ApiFailure {
    success: false;
    error: { code: ErrorCode; message: string; details?: unknown };
}

export interface ApiSuccess<T> {
    success: true;
    data: T;
}

export type ApiResult<T> = ApiSuccess<T> | ApiFailure;
```

- [ ] **Step 2: Create `api-response.ts`**

```ts
// features/al-app-factory/lib/api-response.ts
import { NextResponse } from "next/server";
import { ErrorCode, ApiResult } from "./errors";

const STATUS_FOR_CODE: Record<ErrorCode, number> = {
    UNAUTHORIZED:         401,
    FORBIDDEN:            403,
    NOT_FOUND:            404,
    VALIDATION_FAILED:    400,
    LLM_TIMEOUT:          504,
    LLM_RESPONSE_INVALID: 502,
    GITHUB_AUTH:          502,
    GITHUB_RATE_LIMIT:    503,
    TEMPLATE_NOT_FOUND:   404,
    BUILD_TIMEOUT:        504,
    BUILD_FAILED:         500,
    INTERNAL_ERROR:       500,
};

export function ok<T>(data: T): NextResponse<ApiResult<T>> {
    return NextResponse.json({ success: true, data });
}

export function fail(code: ErrorCode, message: string, details?: unknown): NextResponse<ApiResult<never>> {
    return NextResponse.json(
        { success: false, error: { code, message, details } },
        { status: STATUS_FOR_CODE[code] }
    );
}
```

- [ ] **Step 3: Commit**

```bash
git add features/al-app-factory/lib/errors.ts features/al-app-factory/lib/api-response.ts
git commit -m "feat(al-app-factory): structured ErrorCode + ApiResult helpers"
```

---

### Task 1.3a: Shared Session Types (client-safe)

**Files:**
- Create: `features/al-app-factory/lib/session-types.ts`

These types are imported by both server-only code (`sessions.server.ts`) and client components (`chat-interface.tsx`, `session-workspace.tsx`). Keep this file **free of `server-only` and free of `mssql` imports** — pure types only.

- [ ] **Step 1: Create types file**

```ts
// features/al-app-factory/lib/session-types.ts
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

export interface LastBuild {
    runId?: number;
    repoUrl: string;
    repoOwner: string;
    repoName: string;
    status: "ready" | "failed" | "unknown";
    completedAt: string;
}

export interface SessionRow {
    id: string;
    user_id: number;
    title: string;
    mode: "new" | "extend";
    target_repo: { owner: string; repo: string } | null;
    blueprint: ProposalBlueprint | null;
    base_blueprint: ProposalBlueprint | null;
    is_shared: boolean;
    last_build: LastBuild | null;
    created_at: string;  // serialized for client transport
    updated_at: string;
    archived_at: string | null;
}

export interface MessageRow {
    id: string;
    session_id: string;
    role: "user" | "assistant" | "system";
    content: string;
    metadata: Record<string, unknown> | null;
    created_at: string;
}

export interface SessionSummary {
    id: string;
    title: string;
    mode: "new" | "extend";
    is_shared: boolean;
    updated_at: string;
    owner_email: string | null;
}

export type PatchInput = Partial<{
    title: string;
    blueprint: ProposalBlueprint;
    is_shared: boolean;
    last_build: LastBuild;
}>;
```

- [ ] **Step 2: Commit**

```bash
git add features/al-app-factory/lib/session-types.ts
git commit -m "feat(al-app-factory): shared session types (client-safe)"
```

---

### Task 1.3b: DB Access Layer — `sessions.server.ts`

**Files:**
- Create: `features/al-app-factory/lib/sessions.server.ts`

- [ ] **Step 1: Create server-only session store**

```ts
// features/al-app-factory/lib/sessions.server.ts
import "server-only";
import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";
import type {
    SessionRow,
    MessageRow,
    SessionSummary,
    PatchInput,
} from "./session-types";

export type { SessionRow, MessageRow, SessionSummary, PatchInput } from "./session-types";

function parseJson<T>(s: string | null): T | null {
    if (!s) return null;
    try { return JSON.parse(s) as T; } catch { return null; }
}

function toIso(d: Date | string | null): string {
    if (!d) return "";
    return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

function mapSession(row: any): SessionRow {
    return {
        id: row.id,
        user_id: row.user_id,
        title: row.title,
        mode: row.mode,
        target_repo: parseJson(row.target_repo),
        blueprint: parseJson(row.blueprint),
        base_blueprint: parseJson(row.base_blueprint),
        is_shared: Boolean(row.is_shared),
        last_build: parseJson(row.last_build),
        created_at: toIso(row.created_at),
        updated_at: toIso(row.updated_at),
        archived_at: row.archived_at ? toIso(row.archived_at) : null,
    };
}

export async function listSessions(userId: number, scope: "mine" | "team"): Promise<SessionSummary[]> {
    const pool = await getPool();
    const request = pool.request().input("userId", sql.Int, userId);
    const query = scope === "mine"
        ? `SELECT s.id, s.title, s.mode, s.is_shared, s.updated_at, u.email AS owner_email
             FROM AlFactorySessions s
             LEFT JOIN WorkspaceUsers u ON u.id = s.user_id
            WHERE s.user_id = @userId AND s.archived_at IS NULL
            ORDER BY s.updated_at DESC`
        : `SELECT s.id, s.title, s.mode, s.is_shared, s.updated_at, u.email AS owner_email
             FROM AlFactorySessions s
             LEFT JOIN WorkspaceUsers u ON u.id = s.user_id
            WHERE s.is_shared = 1 AND s.user_id <> @userId AND s.archived_at IS NULL
            ORDER BY s.updated_at DESC`;
    const result = await request.query(query);
    return result.recordset.map(r => ({
        id: r.id,
        title: r.title,
        mode: r.mode,
        is_shared: Boolean(r.is_shared),
        updated_at: toIso(r.updated_at),
        owner_email: r.owner_email ?? null,
    }));
}

export async function createSession(userId: number, input: {
    mode: "new" | "extend";
    target_repo?: { owner: string; repo: string };
    base_blueprint?: ProposalBlueprint;
}): Promise<string> {
    const initialTitle = input.mode === "new"
        ? "Neue App"
        : `Erweiterung: ${input.target_repo?.repo ?? "Unknown"}`;
    const pool = await getPool();
    const result = await pool.request()
        .input("userId", sql.Int, userId)
        .input("title", sql.NVarChar(500), initialTitle)
        .input("mode", sql.NVarChar(16), input.mode)
        .input("targetRepo", sql.NVarChar(sql.MAX), input.target_repo ? JSON.stringify(input.target_repo) : null)
        .input("blueprint", sql.NVarChar(sql.MAX), input.base_blueprint ? JSON.stringify(input.base_blueprint) : null)
        .input("baseBlueprint", sql.NVarChar(sql.MAX), input.base_blueprint ? JSON.stringify(input.base_blueprint) : null)
        .query(`
            INSERT INTO AlFactorySessions (user_id, title, mode, target_repo, blueprint, base_blueprint)
            OUTPUT INSERTED.id
            VALUES (@userId, @title, @mode, @targetRepo, @blueprint, @baseBlueprint)
        `);
    return result.recordset[0].id;
}

export async function getSession(userId: number, sessionId: string): Promise<SessionRow | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input("id", sql.UniqueIdentifier, sessionId)
        .query(`SELECT * FROM AlFactorySessions WHERE id = @id AND archived_at IS NULL`);
    const row = result.recordset[0];
    if (!row) return null;
    const session = mapSession(row);
    const isOwner = session.user_id === userId;
    const isAccessible = isOwner || session.is_shared;
    if (!isAccessible) return null;
    return session;
}

export async function getMessages(sessionId: string, limit = 200): Promise<MessageRow[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input("sessionId", sql.UniqueIdentifier, sessionId)
        .input("limit", sql.Int, limit)
        .query(`
            SELECT TOP (@limit) id, session_id, role, content, metadata, created_at
              FROM AlFactoryMessages
             WHERE session_id = @sessionId
             ORDER BY created_at ASC
        `);
    return result.recordset.map(r => ({
        id: r.id,
        session_id: r.session_id,
        role: r.role,
        content: r.content,
        metadata: parseJson(r.metadata),
        created_at: toIso(r.created_at),
    }));
}

export async function patchSession(userId: number, sessionId: string, patch: PatchInput): Promise<SessionRow | null> {
    const pool = await getPool();
    const owner = await pool.request()
        .input("id", sql.UniqueIdentifier, sessionId)
        .query(`SELECT user_id FROM AlFactorySessions WHERE id = @id AND archived_at IS NULL`);
    if (!owner.recordset[0]) return null;
    if (owner.recordset[0].user_id !== userId) throw new Error("FORBIDDEN");

    const req = pool.request().input("id", sql.UniqueIdentifier, sessionId);
    const sets: string[] = ["updated_at = GETUTCDATE()"];
    if (patch.title !== undefined) {
        req.input("title", sql.NVarChar(500), patch.title);
        sets.push("title = @title");
    }
    if (patch.blueprint !== undefined) {
        req.input("blueprint", sql.NVarChar(sql.MAX), JSON.stringify(patch.blueprint));
        sets.push("blueprint = @blueprint");
    }
    if (patch.is_shared !== undefined) {
        req.input("isShared", sql.Bit, patch.is_shared ? 1 : 0);
        sets.push("is_shared = @isShared");
    }
    if (patch.last_build !== undefined) {
        req.input("lastBuild", sql.NVarChar(sql.MAX), JSON.stringify(patch.last_build));
        sets.push("last_build = @lastBuild");
    }
    await req.query(`UPDATE AlFactorySessions SET ${sets.join(", ")} WHERE id = @id`);
    return getSession(userId, sessionId);
}

export async function appendMessage(userId: number, sessionId: string, role: MessageRow["role"], content: string, metadata?: Record<string, unknown>): Promise<string> {
    const pool = await getPool();
    const owner = await pool.request()
        .input("id", sql.UniqueIdentifier, sessionId)
        .query(`SELECT user_id FROM AlFactorySessions WHERE id = @id AND archived_at IS NULL`);
    if (!owner.recordset[0]) throw new Error("NOT_FOUND");
    if (owner.recordset[0].user_id !== userId) throw new Error("FORBIDDEN");

    const result = await pool.request()
        .input("sessionId", sql.UniqueIdentifier, sessionId)
        .input("role", sql.NVarChar(20), role)
        .input("content", sql.NVarChar(sql.MAX), content)
        .input("metadata", sql.NVarChar(sql.MAX), metadata ? JSON.stringify(metadata) : null)
        .query(`
            INSERT INTO AlFactoryMessages (session_id, role, content, metadata)
            OUTPUT INSERTED.id
            VALUES (@sessionId, @role, @content, @metadata)
        `);
    await pool.request()
        .input("id", sql.UniqueIdentifier, sessionId)
        .query(`UPDATE AlFactorySessions SET updated_at = GETUTCDATE() WHERE id = @id`);
    return result.recordset[0].id;
}

export async function archiveSession(userId: number, sessionId: string): Promise<boolean> {
    const pool = await getPool();
    const owner = await pool.request()
        .input("id", sql.UniqueIdentifier, sessionId)
        .query(`SELECT user_id FROM AlFactorySessions WHERE id = @id AND archived_at IS NULL`);
    if (!owner.recordset[0]) return false;
    if (owner.recordset[0].user_id !== userId) throw new Error("FORBIDDEN");

    await pool.request()
        .input("id", sql.UniqueIdentifier, sessionId)
        .query(`UPDATE AlFactorySessions SET archived_at = GETUTCDATE() WHERE id = @id`);
    return true;
}
```

- [ ] **Step 2: Commit**

```bash
git add features/al-app-factory/lib/sessions.server.ts
git commit -m "feat(al-app-factory): DB access layer for AlFactorySessions/Messages"
```

---

### Task 1.4: API — `GET /sessions` + `POST /sessions`

**Files:**
- Create: `app/api/al-app-factory/sessions/route.ts`

- [ ] **Step 1: Create list + create endpoint**

```ts
// app/api/al-app-factory/sessions/route.ts
import { NextRequest } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { listSessions, createSession } from "@/features/al-app-factory/lib/sessions.server";
import { ok, fail } from "@/features/al-app-factory/lib/api-response";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
    const denied = await requireTileAccess("al-app-factory");
    if (denied) return denied;
    const session = await auth();
    const me = await getUserByEmail(session!.user!.email!);
    if (!me) return fail("UNAUTHORIZED", "User not provisioned");

    const scope = (req.nextUrl.searchParams.get("scope") as "mine" | "team") || "mine";
    if (scope !== "mine" && scope !== "team") {
        return fail("VALIDATION_FAILED", "scope must be 'mine' or 'team'");
    }
    const rows = await listSessions(me.id, scope);
    return ok(rows);
}

export async function POST(req: NextRequest) {
    const denied = await requireTileAccess("al-app-factory");
    if (denied) return denied;
    const session = await auth();
    const me = await getUserByEmail(session!.user!.email!);
    if (!me) return fail("UNAUTHORIZED", "User not provisioned");

    const body = await req.json().catch(() => ({}));
    const mode = body?.mode;
    if (mode !== "new" && mode !== "extend") {
        return fail("VALIDATION_FAILED", "mode must be 'new' or 'extend'");
    }
    if (mode === "extend" && (!body.target_repo?.owner || !body.target_repo?.repo)) {
        return fail("VALIDATION_FAILED", "extend mode requires target_repo { owner, repo }");
    }
    const id = await createSession(me.id, {
        mode,
        target_repo: body.target_repo,
        base_blueprint: body.base_blueprint,
    });
    return ok({ id });
}
```

- [ ] **Step 2: Run dev server and smoke-test**

```bash
npm run dev
```

In another shell, while logged in as test account, run:
```bash
curl -X POST http://localhost:3000/api/al-app-factory/sessions \
  -H 'Content-Type: application/json' \
  -b cookies.txt \
  -d '{"mode":"new"}'
```
Expected: `{ "success": true, "data": { "id": "<uuid>" } }`

- [ ] **Step 3: Commit**

```bash
git add app/api/al-app-factory/sessions/route.ts
git commit -m "feat(al-app-factory): GET/POST /api/al-app-factory/sessions"
```

---

### Task 1.5: API — `GET/PATCH/DELETE /sessions/[id]`

**Files:**
- Create: `app/api/al-app-factory/sessions/[id]/route.ts`

- [ ] **Step 1: Create the dynamic route**

```ts
// app/api/al-app-factory/sessions/[id]/route.ts
import { NextRequest } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { getSession, getMessages, patchSession, archiveSession, type PatchInput } from "@/features/al-app-factory/lib/sessions.server";
import { ok, fail } from "@/features/al-app-factory/lib/api-response";

export const runtime = "nodejs";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess("al-app-factory");
    if (denied) return denied;
    const authSession = await auth();
    const me = await getUserByEmail(authSession!.user!.email!);
    if (!me) return fail("UNAUTHORIZED", "User not provisioned");

    const { id } = await params;
    const row = await getSession(me.id, id);
    if (!row) return fail("NOT_FOUND", "Session not found or not accessible");
    const messages = await getMessages(id);
    const isOwner = row.user_id === me.id;
    return ok({ session: row, messages, isOwner });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess("al-app-factory");
    if (denied) return denied;
    const authSession = await auth();
    const me = await getUserByEmail(authSession!.user!.email!);
    if (!me) return fail("UNAUTHORIZED", "User not provisioned");

    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as PatchInput;
    try {
        const row = await patchSession(me.id, id, body);
        if (!row) return fail("NOT_FOUND", "Session not found");
        return ok(row);
    } catch (e: any) {
        if (e?.message === "FORBIDDEN") return fail("FORBIDDEN", "You do not own this session");
        throw e;
    }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess("al-app-factory");
    if (denied) return denied;
    const authSession = await auth();
    const me = await getUserByEmail(authSession!.user!.email!);
    if (!me) return fail("UNAUTHORIZED", "User not provisioned");

    const { id } = await params;
    try {
        const done = await archiveSession(me.id, id);
        if (!done) return fail("NOT_FOUND", "Session not found");
        return ok({ archived: true });
    } catch (e: any) {
        if (e?.message === "FORBIDDEN") return fail("FORBIDDEN", "You do not own this session");
        throw e;
    }
}
```

- [ ] **Step 2: Smoke-test**

```bash
curl http://localhost:3000/api/al-app-factory/sessions/<id-from-previous-task> -b cookies.txt
```
Expected: `{ "success": true, "data": { "session": {...}, "messages": [], "isOwner": true } }`

- [ ] **Step 3: Commit**

```bash
git add app/api/al-app-factory/sessions/\[id\]/route.ts
git commit -m "feat(al-app-factory): GET/PATCH/DELETE /api/al-app-factory/sessions/[id]"
```

---

### Task 1.6: API — `POST /sessions/[id]/messages`

**Files:**
- Create: `app/api/al-app-factory/sessions/[id]/messages/route.ts`

- [ ] **Step 1: Create the messages endpoint**

```ts
// app/api/al-app-factory/sessions/[id]/messages/route.ts
import { NextRequest } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { appendMessage } from "@/features/al-app-factory/lib/sessions.server";
import { ok, fail } from "@/features/al-app-factory/lib/api-response";

export const runtime = "nodejs";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess("al-app-factory");
    if (denied) return denied;
    const authSession = await auth();
    const me = await getUserByEmail(authSession!.user!.email!);
    if (!me) return fail("UNAUTHORIZED", "User not provisioned");

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const { role, content, metadata } = body;
    if (role !== "user" && role !== "assistant" && role !== "system") {
        return fail("VALIDATION_FAILED", "role must be 'user' | 'assistant' | 'system'");
    }
    if (typeof content !== "string" || !content.length) {
        return fail("VALIDATION_FAILED", "content must be a non-empty string");
    }
    try {
        const messageId = await appendMessage(me.id, id, role, content, metadata);
        return ok({ id: messageId });
    } catch (e: any) {
        if (e?.message === "NOT_FOUND") return fail("NOT_FOUND", "Session not found");
        if (e?.message === "FORBIDDEN") return fail("FORBIDDEN", "You do not own this session");
        throw e;
    }
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/al-app-factory/sessions/\[id\]/messages/route.ts
git commit -m "feat(al-app-factory): POST /api/al-app-factory/sessions/[id]/messages"
```

---

### Task 1.7: i18n — M1 Keys

**Files:**
- Modify: `messages/de.json` (append to `ALAppFactory`)
- Modify: `messages/en.json` (append to `ALAppFactory`)

- [ ] **Step 1: Extend `messages/de.json`**

Find the existing `"ALAppFactory": { ... }` block. Replace it with:

```json
    "ALAppFactory": {
        "title": "App Factory",
        "newChat": "Neuer Chat",
        "recent": "Zuletzt",
        "project": "Projekt",
        "untitledApp": "Unbenannte App",
        "greeting": "Hallo! Ich bin Ihr Business Central Architekt. Was für eine Lösung bauen wir heute?",
        "proposalCreated": "Ich habe einen technischen Vorschlag basierend auf Ihren Anforderungen erstellt. Prüfen Sie ihn im Panel.",
        "building": "Wird erstellt...",
        "error": "Bei der Verarbeitung Ihrer Anfrage ist ein Fehler aufgetreten. Bitte versuchen Sie es erneut.",
        "selectModel": "KI-Modell auswählen",
        "sidebar": {
            "tabMine": "Meine",
            "tabTeam": "Team",
            "empty": "Noch keine Sessions.",
            "renameAction": "Umbenennen",
            "shareAction": "Für Team freigeben",
            "unshareAction": "Freigabe aufheben",
            "archiveAction": "Archivieren",
            "newSession": "Neue Session",
            "sharedBadge": "Geteilt"
        },
        "save": {
            "saved": "Gespeichert",
            "saving": "Speichern…",
            "error": "Änderungen nicht gespeichert"
        },
        "sessionShared": "Diese Session wurde von {author} geteilt. Du kannst sie ansehen, aber nicht bearbeiten."
    },
```

- [ ] **Step 2: Extend `messages/en.json` identically**

```json
    "ALAppFactory": {
        "title": "App Factory",
        "newChat": "New Chat",
        "recent": "Recent",
        "project": "Project",
        "untitledApp": "Untitled App",
        "greeting": "Hello! I'm your Business Central Architect. What kind of solution are we building today?",
        "proposalCreated": "I've created a technical proposal based on your requirements. Review it in the panel.",
        "building": "Building...",
        "error": "An error occurred while processing your request. Please try again.",
        "selectModel": "Select AI Model",
        "sidebar": {
            "tabMine": "Mine",
            "tabTeam": "Team",
            "empty": "No sessions yet.",
            "renameAction": "Rename",
            "shareAction": "Share with team",
            "unshareAction": "Unshare",
            "archiveAction": "Archive",
            "newSession": "New Session",
            "sharedBadge": "Shared"
        },
        "save": {
            "saved": "Saved",
            "saving": "Saving…",
            "error": "Changes not saved"
        },
        "sessionShared": "This session was shared by {author}. You can view but not edit it."
    },
```

- [ ] **Step 3: Commit**

```bash
git add messages/de.json messages/en.json
git commit -m "feat(al-app-factory): i18n keys for M1 (sidebar, save indicator, shared banner)"
```

---

### Task 1.8: Sidebar Component — `session-list.tsx`

**Files:**
- Create: `features/al-app-factory/components/session-list.tsx`

- [ ] **Step 1: Create the component**

```tsx
// features/al-app-factory/components/session-list.tsx
"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { formatDistanceToNow } from "date-fns";
import { de, enUS } from "date-fns/locale";
import { useLocale } from "next-intl";
import { MessageSquare, MoreVertical, Share2, Archive, Pencil, Users, User as UserIcon } from "lucide-react";
import { Button } from "@/shared/components/ui/button";

interface SessionSummary {
    id: string;
    title: string;
    mode: "new" | "extend";
    is_shared: boolean;
    updated_at: string;
    owner_email: string | null;
}

type Tab = "mine" | "team";

export function SessionList() {
    const t = useTranslations("ALAppFactory.sidebar");
    const locale = useLocale();
    const params = useParams<{ sessionId?: string }>();
    const activeId = params?.sessionId;
    const router = useRouter();
    const [tab, setTab] = useState<Tab>("mine");
    const [rows, setRows] = useState<SessionSummary[]>([]);
    const [loading, setLoading] = useState(true);
    const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
    const [, startTransition] = useTransition();

    async function load() {
        setLoading(true);
        try {
            const res = await fetch(`/api/al-app-factory/sessions?scope=${tab}`, { cache: "no-store" });
            const j = await res.json();
            if (j.success) setRows(j.data);
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => { void load(); }, [tab]);

    async function onRename(id: string, currentTitle: string) {
        const next = prompt(t("renameAction"), currentTitle);
        if (!next || next === currentTitle) return;
        await fetch(`/api/al-app-factory/sessions/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title: next }),
        });
        setMenuOpenId(null);
        await load();
    }

    async function onToggleShare(id: string, current: boolean) {
        await fetch(`/api/al-app-factory/sessions/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ is_shared: !current }),
        });
        setMenuOpenId(null);
        await load();
    }

    async function onArchive(id: string) {
        if (!confirm(t("archiveAction") + "?")) return;
        await fetch(`/api/al-app-factory/sessions/${id}`, { method: "DELETE" });
        setMenuOpenId(null);
        if (activeId === id) startTransition(() => router.push("/al-app-factory"));
        await load();
    }

    const dfLocale = locale === "de" ? de : enUS;

    return (
        <div className="flex flex-col h-full">
            <div className="flex gap-1 p-2 border-b border-white/10">
                <button
                    onClick={() => setTab("mine")}
                    className={`flex-1 flex items-center justify-center gap-1.5 text-xs font-medium px-2 py-1.5 rounded transition ${tab === "mine" ? "bg-white/10 text-white" : "text-gray-400 hover:text-white"}`}
                >
                    <UserIcon className="w-3.5 h-3.5" /> {t("tabMine")}
                </button>
                <button
                    onClick={() => setTab("team")}
                    className={`flex-1 flex items-center justify-center gap-1.5 text-xs font-medium px-2 py-1.5 rounded transition ${tab === "team" ? "bg-white/10 text-white" : "text-gray-400 hover:text-white"}`}
                >
                    <Users className="w-3.5 h-3.5" /> {t("tabTeam")}
                </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {loading && (
                    <>
                        <div className="h-9 rounded bg-white/5 animate-pulse" />
                        <div className="h-9 rounded bg-white/5 animate-pulse" />
                        <div className="h-9 rounded bg-white/5 animate-pulse" />
                    </>
                )}
                {!loading && rows.length === 0 && (
                    <div className="text-xs text-gray-500 px-2 py-4 text-center">{t("empty")}</div>
                )}
                {!loading && rows.map(row => {
                    const isActive = activeId === row.id;
                    const menuOpen = menuOpenId === row.id;
                    const canEdit = tab === "mine";
                    return (
                        <div key={row.id} className={`relative group rounded transition ${isActive ? "bg-cyan-500/10 border border-cyan-500/30" : "hover:bg-white/5"}`}>
                            <Link href={`/al-app-factory/sessions/${row.id}`} className="flex items-start gap-2 px-2 py-2 min-h-[2.25rem]">
                                <MessageSquare className="w-4 h-4 mt-0.5 shrink-0 text-gray-400" />
                                <div className="flex-1 min-w-0">
                                    <div className="text-sm text-white truncate">{row.title}</div>
                                    <div className="text-[10px] text-gray-500 flex items-center gap-1.5">
                                        {formatDistanceToNow(new Date(row.updated_at), { addSuffix: true, locale: dfLocale })}
                                        {row.is_shared && <span className="px-1 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">{t("sharedBadge")}</span>}
                                    </div>
                                </div>
                            </Link>
                            {canEdit && (
                                <div className="absolute right-1 top-1 opacity-0 group-hover:opacity-100 transition">
                                    <button
                                        onClick={(e) => { e.stopPropagation(); e.preventDefault(); setMenuOpenId(menuOpen ? null : row.id); }}
                                        className="p-1 rounded hover:bg-white/10 text-gray-400 hover:text-white"
                                    >
                                        <MoreVertical className="w-4 h-4" />
                                    </button>
                                    {menuOpen && (
                                        <div className="absolute right-0 top-full mt-1 w-48 bg-slate-900 border border-white/10 rounded shadow-xl z-20">
                                            <button onClick={() => onRename(row.id, row.title)} className="flex items-center gap-2 w-full px-3 py-2 text-xs text-white hover:bg-white/5">
                                                <Pencil className="w-3.5 h-3.5" /> {t("renameAction")}
                                            </button>
                                            <button onClick={() => onToggleShare(row.id, row.is_shared)} className="flex items-center gap-2 w-full px-3 py-2 text-xs text-white hover:bg-white/5">
                                                <Share2 className="w-3.5 h-3.5" /> {row.is_shared ? t("unshareAction") : t("shareAction")}
                                            </button>
                                            <button onClick={() => onArchive(row.id)} className="flex items-center gap-2 w-full px-3 py-2 text-xs text-red-300 hover:bg-red-500/10">
                                                <Archive className="w-3.5 h-3.5" /> {t("archiveAction")}
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
```

- [ ] **Step 2: Verify `date-fns` is already installed**

```bash
npm ls date-fns
```
If missing: `npm install date-fns`

- [ ] **Step 3: Commit**

```bash
git add features/al-app-factory/components/session-list.tsx
git commit -m "feat(al-app-factory): session-list sidebar with tabs and hover menu"
```

---

### Task 1.9: Resume Page — `[sessionId]/page.tsx`

**Files:**
- Create: `app/[locale]/al-app-factory/sessions/[sessionId]/page.tsx`

- [ ] **Step 1: Create server-component resume page**

```tsx
// app/[locale]/al-app-factory/sessions/[sessionId]/page.tsx
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { getSession, getMessages } from "@/features/al-app-factory/lib/sessions.server";
import { SessionWorkspace } from "@/features/al-app-factory/components/session-workspace";
import { TileGuard } from "@/shared/components/tile-guard";

export default async function SessionPage({ params }: { params: Promise<{ sessionId: string; locale: string }> }) {
    const { sessionId } = await params;
    const authSession = await auth();
    if (!authSession?.user?.email) redirect("/api/auth/signin");
    const me = await getUserByEmail(authSession.user.email);
    if (!me) redirect("/");

    const row = await getSession(me.id, sessionId);
    if (!row) {
        return (
            <TileGuard tileKey="al-app-factory">
                <div className="flex h-[calc(100vh-3.5rem-2.5rem)] items-center justify-center text-gray-400">
                    Session nicht gefunden oder keine Berechtigung.
                </div>
            </TileGuard>
        );
    }
    const messages = await getMessages(sessionId);
    const isOwner = row.user_id === me.id;

    return (
        <TileGuard tileKey="al-app-factory">
            <SessionWorkspace
                sessionId={sessionId}
                initialSession={JSON.parse(JSON.stringify(row))}
                initialMessages={JSON.parse(JSON.stringify(messages))}
                isOwner={isOwner}
            />
        </TileGuard>
    );
}
```

- [ ] **Step 2: Commit (component referenced above will be created in Task 1.10)**

```bash
git add "app/[locale]/al-app-factory/sessions/[sessionId]/page.tsx"
git commit -m "feat(al-app-factory): server-component resume page for sessions"
```

---

### Task 1.10: Session Workspace Shell — wraps ChatInterface with Sidebar

**Files:**
- Create: `features/al-app-factory/components/session-workspace.tsx`

This decouples the sidebar layout from both the landing and session pages — both use `<SessionWorkspace>` to stay layout-consistent.

- [ ] **Step 1: Create the shell**

```tsx
// features/al-app-factory/components/session-workspace.tsx
"use client";

import { useState } from "react";
import { Menu, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Button } from "@/shared/components/ui/button";
import { LanguageSwitcher } from "@/shared/components/language-switcher";
import { usePageTitle } from "@/shared/components/page-title";
import { SessionList } from "./session-list";
import { ChatInterface } from "./chat-interface";
import type { SessionRow, MessageRow } from "@/features/al-app-factory/lib/session-types";

interface Props {
    sessionId: string;
    initialSession: SessionRow;
    initialMessages: MessageRow[];
    isOwner: boolean;
}

export function SessionWorkspace({ sessionId, initialSession, initialMessages, isOwner }: Props) {
    const t = useTranslations("ALAppFactory");
    const router = useRouter();
    const [sidebarOpen, setSidebarOpen] = useState(true);
    usePageTitle(t("title"));

    return (
        <div className="flex min-h-[calc(100vh-3.5rem-2.5rem)] w-full text-gray-100 font-sans">
            <div className={`${sidebarOpen ? "w-64" : "w-0"} bg-slate-900/50 border-r border-white/10 transition-all duration-300 flex flex-col overflow-hidden sticky top-14 h-[calc(100vh-3.5rem-2.5rem)]`}>
                <div className="p-4 border-b border-white/10 flex items-center gap-3">
                    <span className="font-semibold text-lg tracking-tight">{t("title")}</span>
                </div>
                <div className="p-3">
                    <Button
                        variant="outline"
                        onClick={() => router.push("/al-app-factory")}
                        className="w-full justify-start gap-2 border-white/10 hover:bg-white/5 text-gray-300"
                    >
                        <Plus className="w-4 h-4" /> {t("sidebar.newSession")}
                    </Button>
                </div>
                <div className="flex-1 overflow-hidden">
                    <SessionList />
                </div>
            </div>

            <div className="flex-1 flex flex-col relative h-full">
                <div className="h-14 border-b border-white/5 flex items-center px-4 justify-between bg-[#0B1120]/95 backdrop-blur z-30 sticky top-0">
                    <div className="flex items-center gap-4">
                        <Button variant="ghost" size="icon" onClick={() => setSidebarOpen(!sidebarOpen)} className="text-gray-400 hover:text-white">
                            <Menu className="w-5 h-5" />
                        </Button>
                    </div>
                    <div className="flex items-center gap-2">
                        <LanguageSwitcher />
                    </div>
                </div>

                <div className="flex-1 flex flex-col">
                    <ChatInterface
                        sessionId={sessionId}
                        initialSession={initialSession}
                        initialMessages={initialMessages}
                        isOwner={isOwner}
                    />
                </div>
            </div>
        </div>
    );
}
```

- [ ] **Step 2: Commit**

```bash
git add features/al-app-factory/components/session-workspace.tsx
git commit -m "feat(al-app-factory): SessionWorkspace shell wrapping sidebar + chat"
```

---

### Task 1.11: Refactor Landing Page — `page.tsx`

**Files:**
- Modify: `app/[locale]/al-app-factory/page.tsx`

- [ ] **Step 1: Replace file content**

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Menu, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { TileGuard } from "@/shared/components/tile-guard";
import { LanguageSwitcher } from "@/shared/components/language-switcher";
import { usePageTitle } from "@/shared/components/page-title";
import { Button } from "@/shared/components/ui/button";
import { LandingScreen } from "@/features/al-app-factory/components/landing-screen";
import { RepoPicker } from "@/features/al-app-factory/components/repo-picker";
import { SessionList } from "@/features/al-app-factory/components/session-list";
import type { FactoryRepoSummary } from "@/features/al-app-factory/lib/repo-source";

type Screen =
    | { kind: "landing" }
    | { kind: "picker" }
    | { kind: "loading" }
    | { kind: "error"; message: string };

export default function ChatPage() {
    const t = useTranslations("ALAppFactory");
    const router = useRouter();
    const [sidebarOpen, setSidebarOpen] = useState(true);
    const [screen, setScreen] = useState<Screen>({ kind: "landing" });
    usePageTitle(t("title"));

    async function handleSelectNew() {
        setScreen({ kind: "loading" });
        try {
            const res = await fetch("/api/al-app-factory/sessions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ mode: "new" }),
            });
            const j = await res.json();
            if (!j.success) throw new Error(j.error?.message || "Konnte Session nicht anlegen");
            router.push(`/al-app-factory/sessions/${j.data.id}`);
        } catch (e: any) {
            setScreen({ kind: "error", message: e.message });
        }
    }

    async function handleSelectRepo(repo: FactoryRepoSummary) {
        setScreen({ kind: "loading" });
        try {
            const bpRes = await fetch(
                `/api/al-app-factory/load-blueprint?owner=${encodeURIComponent(repo.owner)}&repo=${encodeURIComponent(repo.name)}`
            );
            const bp = await bpRes.json();
            if (!bp.success) throw new Error(bp.error?.message || bp.error || "Blueprint konnte nicht geladen werden");
            const sessionRes = await fetch("/api/al-app-factory/sessions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    mode: "extend",
                    target_repo: { owner: repo.owner, repo: repo.name },
                    base_blueprint: bp.data,
                }),
            });
            const j = await sessionRes.json();
            if (!j.success) throw new Error(j.error?.message || "Konnte Session nicht anlegen");
            router.push(`/al-app-factory/sessions/${j.data.id}`);
        } catch (e: any) {
            setScreen({ kind: "error", message: e.message });
        }
    }

    return (
        <TileGuard tileKey="al-app-factory">
            <div className="flex min-h-[calc(100vh-3.5rem-2.5rem)] w-full text-gray-100 font-sans">
                <div className={`${sidebarOpen ? "w-64" : "w-0"} bg-slate-900/50 border-r border-white/10 transition-all duration-300 flex flex-col overflow-hidden sticky top-14 h-[calc(100vh-3.5rem-2.5rem)]`}>
                    <div className="p-4 border-b border-white/10 flex items-center gap-3">
                        <span className="font-semibold text-lg tracking-tight">{t("title")}</span>
                    </div>
                    <div className="p-3">
                        <Button
                            variant="outline"
                            onClick={() => setScreen({ kind: "landing" })}
                            className="w-full justify-start gap-2 border-white/10 hover:bg-white/5 text-gray-300"
                        >
                            <Plus className="w-4 h-4" /> {t("sidebar.newSession")}
                        </Button>
                    </div>
                    <div className="flex-1 overflow-hidden">
                        <SessionList />
                    </div>
                </div>

                <div className="flex-1 flex flex-col relative h-full">
                    <div className="h-14 border-b border-white/5 flex items-center px-4 justify-between bg-[#0B1120]/95 backdrop-blur z-30 sticky top-0">
                        <div className="flex items-center gap-4">
                            <Button variant="ghost" size="icon" onClick={() => setSidebarOpen(!sidebarOpen)} className="text-gray-400 hover:text-white">
                                <Menu className="w-5 h-5" />
                            </Button>
                        </div>
                        <div className="flex items-center gap-2">
                            <LanguageSwitcher />
                        </div>
                    </div>

                    <div className="flex-1 flex flex-col">
                        {screen.kind === "landing" && (
                            <LandingScreen
                                onNew={handleSelectNew}
                                onExtend={() => setScreen({ kind: "picker" })}
                            />
                        )}
                        {screen.kind === "picker" && (
                            <RepoPicker
                                onBack={() => setScreen({ kind: "landing" })}
                                onSelect={handleSelectRepo}
                            />
                        )}
                        {screen.kind === "loading" && (
                            <div className="flex h-full items-center justify-center text-white/60 text-sm">Session wird vorbereitet…</div>
                        )}
                        {screen.kind === "error" && (
                            <div className="flex flex-col h-full items-center justify-center gap-4">
                                <div className="text-red-300 text-sm">{screen.message}</div>
                                <button onClick={() => setScreen({ kind: "landing" })} className="text-sm text-white/70 underline">Zurück</button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </TileGuard>
    );
}
```

- [ ] **Step 2: Manually test in browser**

```bash
npm run dev
```
- Navigate to `http://localhost:3000/de/al-app-factory`
- Sidebar zeigt Session-List (leer wenn Migration noch nicht ausgeführt — das ist OK für jetzt, Task 1.16 deployt die Migration)
- Klick auf „Neue App erstellen" → sollte zu `/de/al-app-factory/sessions/<uuid>` navigieren

- [ ] **Step 3: Commit**

```bash
git add "app/[locale]/al-app-factory/page.tsx"
git commit -m "refactor(al-app-factory): landing page uses SessionList + POST /sessions redirect"
```

---

### Task 1.12: Refactor ChatInterface — accept session props, remove localStorage load

**Files:**
- Modify: `features/al-app-factory/components/chat-interface.tsx`
- Modify: `features/al-app-factory/lib/session-store.ts`

This is the largest surgery. We change `ChatInterface` to be DB-backed: it receives `sessionId`, `initialSession`, `initialMessages`, `isOwner` as props. It patches the session on blueprint changes (debounced) and appends each message immediately.

- [ ] **Step 1: Replace `session-store.ts` (becomes a thin optimistic cache)**

```ts
// features/al-app-factory/lib/session-store.ts
// Optimistic client-only cache to bridge auto-save latency.
// DB is the source of truth — never used on load, only as safety net.
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

const KEY_PREFIX = "al-app-factory-session:";

interface FactoryCache {
    blueprint: ProposalBlueprint | null;
    updatedAt: string;
}

export function cacheSession(sessionId: string, payload: FactoryCache): void {
    try { localStorage.setItem(KEY_PREFIX + sessionId, JSON.stringify(payload)); } catch { /* noop */ }
}

export function dropCache(sessionId: string): void {
    try { localStorage.removeItem(KEY_PREFIX + sessionId); } catch { /* noop */ }
}
```

- [ ] **Step 2: Replace `chat-interface.tsx`**

This is a larger rewrite. Replace the entire file with:

```tsx
"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
    Send, Bot, User, Terminal, Loader2, CheckCircle, Github,
    Settings, ArrowRight, Zap, X, BrainCircuit
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { ProposalViewer } from "./proposal-viewer";
import { AppDeliveryPanel, type BuildStep } from "./app-delivery-panel";
import { SaveIndicator, type SaveStatus } from "./save-indicator";
import { useAgentConfig } from "@/shared/lib/context/agent-config-context";
import { AgentConfigDialog } from "@/features/agents/components/agent-config-dialog";
import { ALGenerator } from "@/features/al-app-factory/lib/al-generator";
import { validateBlueprint } from "@/features/al-app-factory/lib/validate-blueprint";
import { cacheSession } from "@/features/al-app-factory/lib/session-store";
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";
import type { SessionRow, MessageRow } from "@/features/al-app-factory/lib/session-types";

interface Message {
    role: "user" | "assistant";
    content: string;
    type?: "text" | "proposal" | "code" | "consultant" | "thinking";
    data?: any;
}

interface TerminalLog {
    type: "info" | "error" | "success" | "warning" | "file" | "done";
    message: string;
    content?: string;
    timestamp: string;
}

interface Props {
    sessionId: string;
    initialSession: SessionRow;
    initialMessages: MessageRow[];
    isOwner: boolean;
}

const DEFAULT_TITLES = new Set(["Neue App"]);
const EXTEND_TITLE_PREFIX = "Erweiterung: ";

function messagesFromRows(rows: MessageRow[]): Message[] {
    return rows
        .filter(r => r.role === "user" || r.role === "assistant")
        .map(r => ({ role: r.role as "user" | "assistant", content: r.content }));
}

export function ChatInterface({ sessionId, initialSession, initialMessages, isOwner }: Props) {
    const mode = initialSession.mode;
    const targetRepo = initialSession.target_repo ?? undefined;
    const baseBlueprint = initialSession.base_blueprint;

    const seeded: Message[] = messagesFromRows(initialMessages);
    const [messages, setMessages] = useState<Message[]>(seeded.length > 0 ? seeded : [{
        role: "assistant",
        content: mode === "extend" && initialSession.blueprint
            ? extendGreeting(initialSession.blueprint)
            : "Hello! I'm your Business Central Architect. What kind of solution are we building today?",
        type: "consultant",
    }]);
    const [input, setInput] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [proposal, setProposal] = useState<ProposalBlueprint | null>(initialSession.blueprint ?? null);
    const [generatedCode, setGeneratedCode] = useState<string>("");
    const [terminalLogs, setTerminalLogs] = useState<TerminalLog[]>([]);
    const [showTerminal, setShowTerminal] = useState(false);
    const [repoUrl, setRepoUrl] = useState("");
    const [buildStatus, setBuildStatus] = useState<"idle" | "queued" | "in_progress" | "completed" | "failure">("idle");
    const [downloadUrl, setDownloadUrl] = useState<string | undefined>(initialSession.last_build?.runId
        ? `/api/al-app-factory/download-app?owner=${encodeURIComponent(initialSession.last_build.repoOwner)}&repo=${encodeURIComponent(initialSession.last_build.repoName)}&runId=${initialSession.last_build.runId}`
        : undefined);
    const [buildStep, setBuildStep] = useState<BuildStep>(initialSession.last_build?.status === "ready" ? "ready" : initialSession.last_build?.status === "failed" ? "failed" : "generating");
    const [healingAttempt, setHealingAttempt] = useState(0);
    const [buildLogs, setBuildLogs] = useState<string[]>([]);
    const [buildError, setBuildError] = useState<string | undefined>();
    const [isBuilding, setIsBuilding] = useState(false);
    const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");

    const { config } = useAgentConfig();
    const chatScrollRef = useRef<HTMLDivElement>(null);
    const terminalRef = useRef<HTMLDivElement>(null);
    const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const titleRef = useRef<string>(initialSession.title);

    // Title auto-derivation: flip to proposal.title on first proposal, only if still default.
    useEffect(() => {
        if (!proposal || !isOwner) return;
        const current = titleRef.current;
        const isDefault = DEFAULT_TITLES.has(current) || current.startsWith(EXTEND_TITLE_PREFIX);
        if (isDefault && proposal.title && proposal.title !== current) {
            titleRef.current = proposal.title;
            void fetch(`/api/al-app-factory/sessions/${sessionId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title: proposal.title }),
            });
        }
    }, [proposal, isOwner, sessionId]);

    // Debounced auto-save for blueprint changes.
    useEffect(() => {
        if (!isOwner) return;
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        setSaveStatus("saving");
        saveTimerRef.current = setTimeout(async () => {
            try {
                const res = await fetch(`/api/al-app-factory/sessions/${sessionId}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ blueprint: proposal }),
                });
                const j = await res.json();
                setSaveStatus(j.success ? "saved" : "error");
                cacheSession(sessionId, { blueprint: proposal, updatedAt: new Date().toISOString() });
            } catch {
                setSaveStatus("error");
            }
        }, 2000);
        return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); };
    }, [proposal, sessionId, isOwner]);

    // Append a message to DB immediately (non-debounced).
    const appendToDb = useCallback(async (role: "user" | "assistant", content: string) => {
        if (!isOwner) return;
        try {
            await fetch(`/api/al-app-factory/sessions/${sessionId}/messages`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ role, content }),
            });
        } catch { /* swallow — cache still has it */ }
    }, [sessionId, isOwner]);

    useEffect(() => { scrollToChat(); }, [messages]);
    useEffect(() => { scrollToTerminal(); }, [terminalLogs]);

    function scrollToChat() { if (chatScrollRef.current) chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight; }
    function scrollToTerminal() { if (terminalRef.current) terminalRef.current.scrollTop = terminalRef.current.scrollHeight; }

    async function handleSendMessage(e?: React.FormEvent) {
        e?.preventDefault();
        if (!input.trim() || isLoading || !isOwner) return;
        const userMessage = input.trim();
        setInput("");
        setMessages(prev => [...prev, { role: "user", content: userMessage }]);
        void appendToDb("user", userMessage);
        setIsLoading(true);

        try {
            const generateBody: any = {
                messages: [...messages, { role: "user", content: userMessage }],
                model: config.model,
            };
            if (mode === "extend" && proposal) {
                generateBody.mode = "refine";
                generateBody.blueprint = proposal;
            } else {
                generateBody.mode = proposal ? "refine" : "proposal";
                if (proposal) generateBody.blueprint = proposal;
            }

            const response = await fetch("/api/al-app-factory/generate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(generateBody),
            });
            if (!response.ok) {
                const errorBody = await response.json().catch(() => ({}));
                throw new Error(errorBody.error?.message || errorBody.error || `Server error (${response.status})`);
            }
            const result = await response.json();
            if (!result.success) throw new Error(result.error?.message || result.error || "Generation failed");

            const sentMode = generateBody.mode as "proposal" | "refine";
            let reply: Message;
            if (sentMode === "proposal" || sentMode === "refine") {
                try {
                    const parsed = JSON.parse(result.data);
                    setProposal(parsed);
                    reply = {
                        role: "assistant",
                        content: sentMode === "refine"
                            ? "Ich habe den Blueprint entsprechend aktualisiert. Prüfe die Änderungen im Panel."
                            : "I've created a technical proposal based on your requirements. Review it in the panel.",
                        type: "proposal",
                        data: parsed,
                    };
                } catch {
                    reply = { role: "assistant", content: result.data, type: "consultant" };
                }
            } else {
                reply = { role: "assistant", content: result.data, type: "text" };
            }
            setMessages(prev => [...prev, reply]);
            void appendToDb("assistant", reply.content);
        } catch (err) {
            console.error(err);
            const msg = "I encountered an error while processing your request. Please try again.";
            setMessages(prev => [...prev, { role: "assistant", content: msg }]);
            void appendToDb("assistant", msg);
        } finally {
            setIsLoading(false);
        }
    }

    async function handleDevelopApp() {
        if (!proposal || !isOwner || isLoading || showTerminal) return;
        const { blockers } = validateBlueprint(proposal);
        if (blockers.length > 0) {
            const errorList = blockers.map(e => `- ${e.message}`).join("\n");
            const msg = `Blueprint has issues that need to be fixed first:\n${errorList}`;
            setMessages(prev => [...prev, { role: "assistant", content: msg }]);
            void appendToDb("assistant", msg);
            return;
        }
        setTerminalLogs([]);
        setShowTerminal(true);
        setRepoUrl("");
        setBuildStatus("idle");
        setIsBuilding(true);
        setBuildStep("generating");
        setBuildLogs([]);
        setDownloadUrl(undefined);
        setBuildError(undefined);
        setHealingAttempt(0);

        const handleSseEvent = (evt: { type: string; message?: string; repoUrl?: string; repoName?: string; repoOwner?: string; runId?: number; buildStatus?: string; content?: string }) => {
            if (evt.message) setBuildLogs(l => [...l, evt.message!]);
            if (evt.type === "file") setBuildStep("committing");
            if (evt.message?.startsWith("Extend-Modus") || evt.message?.includes("Pushing source code") || evt.message?.includes("committed")) setBuildStep("committing");
            if (evt.message?.includes("CI/CD Status: queued")) setBuildStep("build-queued");
            if (evt.message?.includes("CI/CD Status: in_progress")) setBuildStep("build-running");
            if (evt.message?.includes("Wir korrigieren")) {
                const m = evt.message.match(/Versuch (\d+)/);
                setHealingAttempt(m ? Number(m[1]) : 1);
                setBuildStep("healing");
            }
            if (evt.type === "done") {
                if (evt.buildStatus === "success" && evt.repoOwner && evt.repoName && evt.runId) {
                    const url = `/api/al-app-factory/download-app?owner=${encodeURIComponent(evt.repoOwner)}&repo=${encodeURIComponent(evt.repoName)}&runId=${evt.runId}`;
                    setDownloadUrl(url);
                    setBuildStep("ready");
                    void persistLastBuild({
                        runId: evt.runId,
                        repoUrl: evt.repoUrl ?? "",
                        repoOwner: evt.repoOwner,
                        repoName: evt.repoName,
                        status: "ready",
                        completedAt: new Date().toISOString(),
                    });
                } else {
                    setBuildStep("failed");
                    setBuildError("Build konnte nicht abgeschlossen werden.");
                    if (evt.repoOwner && evt.repoName) {
                        void persistLastBuild({
                            runId: evt.runId,
                            repoUrl: evt.repoUrl ?? "",
                            repoOwner: evt.repoOwner,
                            repoName: evt.repoName,
                            status: "failed",
                            completedAt: new Date().toISOString(),
                        });
                    }
                }
            }
        };

        const startMsg = `Starting AL App Development using model ${config.model}...`;
        setMessages(prev => [...prev, { role: "assistant", content: startMsg }]);
        void appendToDb("assistant", startMsg);

        const generatedFiles: any[] = [];
        try {
            const createAppBody: any = {
                blueprint: proposal,
                modelId: config.model,
                context: [config.context],
                skills: [config.skills],
                template: config.template,
            };
            if (mode === "extend" && targetRepo) {
                createAppBody.mode = "extend";
                createAppBody.targetRepo = targetRepo;
            } else {
                createAppBody.mode = "new";
            }
            const response = await fetch("/api/al-app-factory/create-app", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(createAppBody),
            });
            if (!response.body) throw new Error("No response body");
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                const chunk = decoder.decode(value);
                const lines = chunk.split("\n\n");
                for (const line of lines) {
                    if (line.startsWith("data: ")) {
                        try {
                            const data = JSON.parse(line.substring(6));
                            setTerminalLogs(prev => [...prev, { type: data.type, message: data.message, timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) }]);
                            handleSseEvent(data);
                            if (data.type === "file") generatedFiles.push({ path: data.message, content: data.content });
                            if (data.message?.includes("CI/CD Status:")) {
                                const m = data.message.match(/Status: (\w+)/);
                                if (m) setBuildStatus(m[1].toLowerCase() as any);
                            }
                            if (data.type === "done" && data.repoUrl) {
                                setRepoUrl(data.repoUrl);
                                const completeMsg = `Development complete! Repository created: ${data.repoName}`;
                                setMessages(prev => [...prev, { role: "assistant", content: completeMsg }]);
                                void appendToDb("assistant", completeMsg);
                                if (generatedFiles.length > 0) {
                                    setGeneratedCode(generatedFiles.map(f => `// --- FILE: ${f.path} ---\n${f.content}\n\n`).join("\n"));
                                }
                            }
                        } catch (e) {
                            console.warn("Failed to parse SSE event:", line, e);
                        }
                    }
                }
            }
        } catch (err: any) {
            setTerminalLogs(prev => [...prev, { type: "error", message: err.message, timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) }]);
            const errMsg = `Error during development: ${err.message}`;
            setMessages(prev => [...prev, { role: "assistant", content: errMsg }]);
            void appendToDb("assistant", errMsg);
            setBuildStep("failed");
            setBuildError(err?.message || "Unerwarteter Fehler beim Build.");
        }
    }

    async function persistLastBuild(last_build: NonNullable<SessionRow["last_build"]>) {
        if (!isOwner) return;
        await fetch(`/api/al-app-factory/sessions/${sessionId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ last_build }),
        });
    }

    function handleAcceptProposal() {
        if (!proposal) return;
        const specMd = ALGenerator.generateSpec(proposal);
        const msgs = [
            { role: "assistant" as const, content: "Great! I've generated the detailed implementation specification based on your acceptance:" },
            { role: "assistant" as const, content: specMd },
            { role: "assistant" as const, content: "You can now proceed to the development phase. Click 'Start Coding' in the Proposal Preview to begin." },
        ];
        setMessages(prev => [...prev, ...msgs]);
        msgs.forEach(m => void appendToDb(m.role, m.content));
    }

    function handleRejectProposal() {
        setProposal(null);
        const msg = "I've closed the proposal.";
        setMessages(prev => [...prev, { role: "assistant", content: msg }]);
        void appendToDb("assistant", msg);
    }

    return (
        <div className="flex flex-col flex-1 bg-[#020617] text-slate-200 overflow-hidden font-sans selection:bg-cyan-500/30 relative">
            <div className="fixed inset-0 overflow-hidden pointer-events-none">
                <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-600/10 rounded-full blur-[120px]" />
                <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-cyan-600/10 rounded-full blur-[120px]" />
            </div>

            {!isOwner && (
                <div className="px-6 py-2 bg-amber-500/10 border-b border-amber-500/20 text-xs text-amber-200">
                    Diese Session ist nur lesbar. Du kannst den Blueprint ansehen, aber nicht bearbeiten.
                </div>
            )}

            <header className="h-16 border-b border-white/5 bg-slate-950/40 backdrop-blur-xl flex items-center justify-between px-6 z-10">
                <div className="flex items-center gap-3">
                    <div className="p-2 bg-gradient-to-br from-blue-600 to-cyan-500 rounded-xl shadow-lg shadow-blue-900/40">
                        <Zap className="h-5 w-5 text-white" />
                    </div>
                    <div>
                        <h1 className="text-lg font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-400">AL App Factory</h1>
                        <p className="text-[10px] uppercase tracking-[0.2em] text-cyan-400/70 font-bold">Model: {config.model}</p>
                    </div>
                </div>
                <div className="flex items-center gap-4">
                    <AgentConfigDialog trigger={<Button variant="ghost" size="sm" className="text-slate-400 hover:text-white hover:bg-white/5 rounded-full px-4"><Settings className="h-4 w-4 mr-2" />Config</Button>} />
                </div>
            </header>

            <div className="flex-1 flex overflow-hidden relative">
                <div className={`flex flex-col flex-1 transition-all duration-500 ${(proposal || isBuilding) ? "w-[45%]" : "w-full"} border-r border-white/5`}>
                    <div className="flex-1 overflow-y-auto p-6 space-y-6 scroll-smooth scrollbar-thin" ref={chatScrollRef}>
                        {messages.map((message, index) => (
                            <div key={index} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"} animate-in fade-in slide-in-from-bottom-2 duration-300`}>
                                <div className={`max-w-[85%] flex gap-4 ${message.role === "user" ? "flex-row-reverse" : ""}`}>
                                    <div className={`shrink-0 h-10 w-10 rounded-2xl flex items-center justify-center shadow-lg ${message.role === "user" ? "bg-gradient-to-br from-blue-600 to-indigo-700" : message.type === "consultant" ? "bg-gradient-to-br from-slate-700 to-slate-900 border border-white/10" : "bg-gradient-to-br from-emerald-600 to-cyan-700"}`}>
                                        {message.role === "user" ? <User className="h-5 w-5 text-white" /> : <Bot className="h-5 w-5 text-white" />}
                                    </div>
                                    <div className={`relative px-5 py-3 rounded-3xl shadow-sm text-sm leading-relaxed whitespace-pre-wrap ${message.role === "user" ? "bg-blue-600 text-white rounded-tr-none border border-blue-500/50" : "bg-slate-900/90 text-slate-200 rounded-tl-none border border-white/10"}`}>
                                        {message.content}
                                    </div>
                                </div>
                            </div>
                        ))}
                        {isLoading && (
                            <div className="flex justify-start animate-pulse">
                                <div className="max-w-[85%] flex gap-4">
                                    <div className="h-10 w-10 rounded-2xl bg-slate-800 flex items-center justify-center"><Loader2 className="h-5 w-5 text-slate-500 animate-spin" /></div>
                                    <div className="px-5 py-3 rounded-3xl bg-slate-900/50 text-slate-500 text-sm italic">Thinking about your requirements...</div>
                                </div>
                            </div>
                        )}
                    </div>
                    <div className="p-6 bg-slate-950/20 backdrop-blur-md border-t border-white/5">
                        <form onSubmit={handleSendMessage} className="relative group">
                            <input
                                value={input}
                                onChange={e => setInput(e.target.value)}
                                placeholder={isOwner ? "Describe your Business Central requirement..." : "Read-only — no editing allowed"}
                                className="w-full bg-slate-900/50 border border-white/10 rounded-2xl px-6 py-4 pr-16 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 placeholder:text-slate-500 text-sm font-medium"
                                disabled={isLoading || !isOwner}
                            />
                            <Button type="submit" disabled={isLoading || !input.trim() || !isOwner} className="absolute right-2 top-2 h-12 w-12 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 shadow-xl shadow-blue-900/20">
                                <Send className="h-5 w-5 text-white" />
                            </Button>
                        </form>
                    </div>
                </div>

                {isBuilding ? (
                    <div className="flex-1 bg-slate-950/40 backdrop-blur-md overflow-y-auto scrollbar-thin">
                        <AppDeliveryPanel step={buildStep} logs={buildLogs} healingAttempt={healingAttempt} downloadUrl={downloadUrl} errorMessage={buildError} />
                    </div>
                ) : proposal && (
                    <div className="flex-1 bg-slate-950/40 backdrop-blur-md p-6 overflow-y-auto scrollbar-thin">
                        <div className="mb-8">
                            <div className="flex items-center justify-between mb-4">
                                <h2 className="text-xl font-bold text-white flex items-center gap-3">
                                    <div className="p-2 bg-emerald-500/10 rounded-lg"><BrainCircuit className="h-5 w-5 text-emerald-500" /></div>
                                    Architect Blueprint
                                </h2>
                                {!generatedCode && isOwner && (
                                    <div className="flex gap-2">
                                        <Button variant="outline" size="sm" onClick={handleRejectProposal} className="border-red-500/30 text-red-400 hover:bg-red-500/10">
                                            <X className="h-4 w-4 mr-2" />Reject
                                        </Button>
                                        <Button size="sm" onClick={handleAcceptProposal} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                                            <CheckCircle className="h-4 w-4 mr-2" />Accept &amp; Generate Spec
                                        </Button>
                                    </div>
                                )}
                            </div>
                            <ProposalViewer blueprint={proposal} baseBlueprint={baseBlueprint ?? undefined} onUpdate={isOwner ? setProposal : () => {}} onDevelop={handleDevelopApp} developLabel={mode === "extend" ? "App neu bauen" : "App bauen"} />
                        </div>
                    </div>
                )}
            </div>

            <SaveIndicator status={saveStatus} />
        </div>
    );
}

function extendGreeting(bp: ProposalBlueprint): string {
    const tables = (bp.tables || []).map(t => t.name).join(", ") || "—";
    const nTables = bp.tables?.length || 0;
    const nPages = bp.pages?.length || 0;
    const nCus = bp.codeunits?.length || 0;
    const version = bp.appManifest?.version || "?";
    const name = bp.appManifest?.name || bp.title;
    return `Ich habe **${name}** (v${version}) geladen. Sie enthält **${nTables} Tabellen** (${tables}), **${nPages} Pages** und **${nCus} Codeunits**. Was möchtest du ergänzen oder ändern?`;
}
```

- [ ] **Step 3: Manually verify in browser**

```bash
npm run dev
```
- Sidebar zeigt beim Start eine Session (wenn Migration schon ausgeführt war); sonst leer.
- Erstelle neue Session → tippe Message → Message erscheint sofort + wird persistiert. Reload → Message ist noch da.
- Blueprint-Änderung (z.B. Feld editieren) → `SaveIndicator` zeigt "Speichern…" dann "Gespeichert".

- [ ] **Step 4: Commit**

```bash
git add features/al-app-factory/components/chat-interface.tsx features/al-app-factory/lib/session-store.ts
git commit -m "refactor(al-app-factory): DB-backed ChatInterface with auto-save and read-only mode"
```

---

### Task 1.13: SaveIndicator component

**Files:**
- Create: `features/al-app-factory/components/save-indicator.tsx`

- [ ] **Step 1: Create component**

```tsx
// features/al-app-factory/components/save-indicator.tsx
"use client";

import { useTranslations } from "next-intl";
import { Check, Loader2, AlertCircle } from "lucide-react";

export type SaveStatus = "saved" | "saving" | "error";

export function SaveIndicator({ status }: { status: SaveStatus }) {
    const t = useTranslations("ALAppFactory.save");
    return (
        <div className="absolute bottom-4 right-6 z-20 pointer-events-none">
            <div className="flex items-center gap-1.5 text-[10px] text-white/40 bg-slate-950/80 backdrop-blur px-2 py-1 rounded-full border border-white/5">
                {status === "saved" && <><Check className="w-3 h-3 text-emerald-400" /> {t("saved")}</>}
                {status === "saving" && <><Loader2 className="w-3 h-3 animate-spin" /> {t("saving")}</>}
                {status === "error" && <><AlertCircle className="w-3 h-3 text-red-400" /> {t("error")}</>}
            </div>
        </div>
    );
}
```

- [ ] **Step 2: Commit**

```bash
git add features/al-app-factory/components/save-indicator.tsx
git commit -m "feat(al-app-factory): SaveIndicator component"
```

---

### Task 1.14: Workspace Client Helper — verify `getUserByEmail` exists

**Files:**
- Read: `shared/lib/db/workspace-client.ts`

- [ ] **Step 1: Verify `getUserByEmail` is exported**

```bash
grep -n "export.*getUserByEmail\|export.*function getUserByEmail" shared/lib/db/workspace-client.ts
```
Expected: at least one match.

- [ ] **Step 2: If missing, add this function**

If the grep returns empty, append to `shared/lib/db/workspace-client.ts`:

```ts
import sql from "mssql";
import { getPool } from "./sql-client";

export async function getUserByEmail(email: string): Promise<{ id: number; email: string } | null> {
    const pool = await getPool();
    const res = await pool.request()
        .input("email", sql.NVarChar, email)
        .query("SELECT id, email FROM WorkspaceUsers WHERE email = @email");
    return res.recordset[0] ?? null;
}
```

- [ ] **Step 3: Commit only if changed**

```bash
git add shared/lib/db/workspace-client.ts
git commit -m "chore: ensure getUserByEmail is exported"
```

Otherwise skip.

---

### Task 1.15: Deploy M1 — Run Migration + Merge + Deploy

**Files:** none (operational)

- [ ] **Step 1: Push branch and open PR**

```bash
git push -u origin improve/al-app-factory-rund-machen
gh pr create --title "improve(al-app-factory): M1 persistence — sessions in DB" --body "$(cat <<'EOF'
## Summary
- Adds `AlFactorySessions` + `AlFactoryMessages` tables (migration 026)
- Six CRUD routes under `/api/al-app-factory/sessions`
- Real sidebar with `Meine` / `Team` tabs, hover menu
- Resume page at `/al-app-factory/sessions/[sessionId]`
- ChatInterface now DB-backed, auto-save (2s debounce), read-only mode on shared sessions
- i18n keys for sidebar/save/banner

Spec: `docs/superpowers/specs/2026-04-22-al-app-factory-rund-machen-design.md` — M1

## Test plan
- [ ] New-Flow: Landing → „Neue App erstellen" → Session erscheint in Sidebar
- [ ] Extend-Flow: Landing → RepoPicker → Session mit base_blueprint angelegt
- [ ] Session wiederfinden nach Reload (Messages + Blueprint persistent)
- [ ] Teilen/Unteilen funktioniert; geteilte Session bei anderem User in Team-Tab sichtbar
- [ ] Read-only-Mode für Nicht-Owner (Send disabled, Banner sichtbar)
- [ ] last_build persistiert (nach Build schließen + Reload zeigt Ready/Failed)
- [ ] Migration 026 läuft idempotent (2x triggern → zweiter Lauf no-op)

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 2: Merge PR (after review)**

```bash
gh pr merge --squash --delete-branch
```

- [ ] **Step 3: Run migration 026 against nexus-prod via /api/migrate**

```bash
# From any logged-in admin session — use the UI at /api/migrate or curl:
curl -X POST https://rsm-nxs-prd-8r2.azurewebsites.net/api/migrate \
  -H 'Content-Type: application/json' \
  -b cookies.txt \
  -d '{"migration":"026_al_factory_sessions.sql"}'
```
Expected response: `{ "success": true, "executed": [...] }`

Verify via Azure Data Studio: `SELECT OBJECT_ID('AlFactorySessions')` returns non-null.

- [ ] **Step 4: Trigger prod deploy**

```bash
gh workflow run deploy.yml -f environment=production
```

- [ ] **Step 5: Smoke-test on prod**

Navigate to `https://rsm-nxs-prd-8r2.azurewebsites.net/de/al-app-factory`. Create a new session, reload — session must persist.

---

## Milestone 2 — UX-Polish

### Task 2.1: ErrorAlert component + i18n keys for all ErrorCodes

**Files:**
- Create: `features/al-app-factory/components/error-alert.tsx`
- Modify: `messages/de.json`, `messages/en.json` — add `ALAppFactory.errors` block

- [ ] **Step 1: Add error i18n keys to `messages/de.json`** (inside existing `ALAppFactory`)

```json
        "errors": {
            "UNAUTHORIZED": "Nicht angemeldet.",
            "FORBIDDEN": "Keine Berechtigung.",
            "NOT_FOUND": "Nicht gefunden.",
            "VALIDATION_FAILED": "Die Eingabe ist ungültig.",
            "LLM_TIMEOUT": "Die KI antwortet gerade nicht — bitte erneut versuchen.",
            "LLM_RESPONSE_INVALID": "Die KI-Antwort war unverständlich. Bitte nochmal senden.",
            "GITHUB_AUTH": "GitHub-Authentifizierung fehlgeschlagen. Bitte Admin kontaktieren.",
            "GITHUB_RATE_LIMIT": "GitHub-Ratenlimit erreicht — bitte in ein paar Minuten erneut versuchen.",
            "TEMPLATE_NOT_FOUND": "Template-Repository nicht gefunden. Admin kontaktieren.",
            "BUILD_TIMEOUT": "Der Build dauerte länger als erlaubt. Schau im Repo nach Status.",
            "BUILD_FAILED": "Der Build ist fehlgeschlagen.",
            "INTERNAL_ERROR": "Unerwarteter Fehler.",
            "retry": "Erneut versuchen"
        }
```

- [ ] **Step 2: Mirror into `messages/en.json`**

```json
        "errors": {
            "UNAUTHORIZED": "Not signed in.",
            "FORBIDDEN": "Permission denied.",
            "NOT_FOUND": "Not found.",
            "VALIDATION_FAILED": "Input is invalid.",
            "LLM_TIMEOUT": "The AI is not responding — please try again.",
            "LLM_RESPONSE_INVALID": "The AI response was unreadable. Please send again.",
            "GITHUB_AUTH": "GitHub authentication failed. Please contact an admin.",
            "GITHUB_RATE_LIMIT": "GitHub rate limit reached — retry in a few minutes.",
            "TEMPLATE_NOT_FOUND": "Template repository not found. Contact admin.",
            "BUILD_TIMEOUT": "The build took longer than allowed. Check the repo for status.",
            "BUILD_FAILED": "The build failed.",
            "INTERNAL_ERROR": "Unexpected error.",
            "retry": "Try again"
        }
```

- [ ] **Step 3: Create `error-alert.tsx`**

```tsx
// features/al-app-factory/components/error-alert.tsx
"use client";

import { AlertCircle, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/shared/components/ui/button";
import type { ErrorCode } from "@/features/al-app-factory/lib/errors";

interface Props {
    code: ErrorCode;
    message?: string;
    onRetry?: () => void;
}

export function ErrorAlert({ code, message, onRetry }: Props) {
    const t = useTranslations("ALAppFactory.errors");
    const title = t(code);
    return (
        <div className="flex items-start gap-3 p-4 rounded-lg bg-red-500/10 border border-red-500/30 text-red-100">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-400" />
            <div className="flex-1 min-w-0">
                <div className="font-medium text-sm">{title}</div>
                {message && <div className="text-xs text-red-200/80 mt-1">{message}</div>}
                {onRetry && (
                    <Button onClick={onRetry} size="sm" variant="ghost" className="mt-2 text-red-200 hover:text-white hover:bg-red-500/20">
                        <RefreshCw className="w-3 h-3 mr-1.5" /> {t("retry")}
                    </Button>
                )}
            </div>
        </div>
    );
}
```

- [ ] **Step 4: Commit**

```bash
git add features/al-app-factory/components/error-alert.tsx messages/de.json messages/en.json
git commit -m "feat(al-app-factory): ErrorAlert component + i18n for all ErrorCodes"
```

---

### Task 2.2: Replace generic error messages in ChatInterface

**Files:**
- Modify: `features/al-app-factory/components/chat-interface.tsx`

- [ ] **Step 1: Add error-state management**

In `ChatInterface` near the top (after the other `useState`s), add:

```ts
const [chatError, setChatError] = useState<{ code: ErrorCode; message?: string } | null>(null);
```

Import:
```ts
import { ErrorAlert } from "./error-alert";
import { ErrorCode } from "@/features/al-app-factory/lib/errors";
```

- [ ] **Step 2: Replace the catch in `handleSendMessage`**

Replace:
```ts
} catch (err) {
    console.error(err);
    const msg = "I encountered an error while processing your request. Please try again.";
    setMessages(prev => [...prev, { role: "assistant", content: msg }]);
    void appendToDb("assistant", msg);
} finally {
    setIsLoading(false);
}
```

With:

```ts
} catch (err: any) {
    console.error(err);
    const code = (err?.code && Object.values(ErrorCode).includes(err.code)) ? err.code as ErrorCode : "INTERNAL_ERROR";
    setChatError({ code, message: err?.message });
} finally {
    setIsLoading(false);
}
```

- [ ] **Step 3: Render `<ErrorAlert>` above the input**

Just before the closing `</form>` block (inside the input container), insert:

```tsx
{chatError && (
    <div className="mb-3">
        <ErrorAlert code={chatError.code} message={chatError.message} onRetry={() => { setChatError(null); if (input.trim()) void handleSendMessage(); }} />
    </div>
)}
```

- [ ] **Step 4: Do the same for `handleDevelopApp` catch**

Replace the existing SSE error path:
```ts
const errMsg = `Error during development: ${err.message}`;
setMessages(prev => [...prev, { role: "assistant", content: errMsg }]);
void appendToDb("assistant", errMsg);
setBuildStep("failed");
setBuildError(err?.message || "Unerwarteter Fehler beim Build.");
```

With:
```ts
setBuildStep("failed");
setBuildError(err?.message || "Unerwarteter Fehler beim Build.");
setChatError({ code: "BUILD_FAILED", message: err?.message });
```

- [ ] **Step 5: Commit**

```bash
git add features/al-app-factory/components/chat-interface.tsx
git commit -m "refactor(al-app-factory): replace generic errors with ErrorAlert"
```

---

### Task 2.3: Add 3 more Auto-Fixes to `validate-blueprint.ts`

**Files:**
- Modify: `features/al-app-factory/lib/validate-blueprint.ts`

`validate-blueprint.ts` already has one auto-fix (Caption aus Name). Add three more.

- [ ] **Step 1: Add "ungültige Zeichen" auto-fix**

Find the block (around line 45):
```ts
if (!AL_NAME_RE.test(t.name)) {
    blockers.push({ severity: "blocker", path: `tables[${i}].name`, objectName: t.name, message: `Tabellenname "${t.name}" enthält unerlaubte Zeichen.` });
}
```

Replace with:
```ts
if (!AL_NAME_RE.test(t.name)) {
    const cleaned = t.name.replace(/[^A-Za-z0-9 _\-]/g, "");
    blockers.push({
        severity: "blocker",
        path: `tables[${i}].name`,
        objectName: t.name,
        message: `Tabellenname "${t.name}" enthält unerlaubte Zeichen.`,
        autoFix: cleaned && cleaned !== t.name ? {
            label: `Zu "${cleaned}" umbenennen`,
            apply: (blueprint) => {
                const copy = JSON.parse(JSON.stringify(blueprint)) as ProposalBlueprint;
                const table = copy.tables.find(x => x.name === t.name);
                if (table) table.name = cleaned;
                return copy;
            },
        } : undefined,
    });
}
```

- [ ] **Step 2: Add "fehlende dataClassification" auto-fix**

After the caption-auto-fix (inside the `(t.fields || []).forEach((f, fi) => { ... })` block), add:

```ts
if (!f.properties?.dataClassification) {
    warnings.push({
        severity: "warning",
        path: `tables.${t.name}.fields[${fi}].properties.dataClassification`,
        objectName: t.name,
        field: f.name,
        message: `Feld "${f.name}": DataClassification fehlt.`,
        autoFix: {
            label: "DataClassification = CustomerContent setzen",
            apply: (blueprint) => {
                const copy = JSON.parse(JSON.stringify(blueprint)) as ProposalBlueprint;
                const table = copy.tables.find(x => x.name === t.name);
                if (table) {
                    const field = table.fields.find(x => x.name === f.name);
                    if (field) {
                        field.properties = field.properties || {};
                        field.properties.dataClassification = "CustomerContent";
                    }
                }
                return copy;
            },
        },
    });
}
```

- [ ] **Step 3: Add "leere Layout-Gruppen" auto-fix**

Find the block (around line 104):
```ts
const hasFields = (p.layoutGroups || []).some(g => g.fields.length > 0) || (p.layout || []).length > 0;
if (!hasFields) {
    warnings.push({
        severity: "warning",
        path: `pages.${p.name}.layout`,
        objectName: p.name,
        message: `Page "${p.name}" zeigt keine Felder.`,
    });
}
```

Replace with:
```ts
const hasFields = (p.layoutGroups || []).some(g => g.fields.length > 0) || (p.layout || []).length > 0;
if (!hasFields) {
    warnings.push({
        severity: "warning",
        path: `pages.${p.name}.layout`,
        objectName: p.name,
        message: `Page "${p.name}" zeigt keine Felder.`,
        autoFix: {
            label: "Default 'General'-Gruppe anlegen",
            apply: (blueprint) => {
                const copy = JSON.parse(JSON.stringify(blueprint)) as ProposalBlueprint;
                const page = copy.pages.find(x => x.name === p.name);
                if (page) {
                    page.layoutGroups = page.layoutGroups || [];
                    if (!page.layoutGroups.some(g => g.name === "General")) {
                        page.layoutGroups.push({ name: "General", caption: "General", fields: [] });
                    }
                }
                return copy;
            },
        },
    });
}
```

- [ ] **Step 4: Commit**

```bash
git add features/al-app-factory/lib/validate-blueprint.ts
git commit -m "feat(al-app-factory): 3 new auto-fixes in validate-blueprint"
```

---

### Task 2.4: Wire Auto-Fix buttons in `validation-banner.tsx`

**Files:**
- Modify: `features/al-app-factory/components/proposal-viewer/validation-banner.tsx`

- [ ] **Step 1: Locate the validation-banner component**

```bash
cat features/al-app-factory/components/proposal-viewer/validation-banner.tsx
```

- [ ] **Step 2: Modify to accept and render auto-fix buttons**

Add to the component's props:
```ts
interface Props {
    // ...existing props
    onApplyFix?: (fix: (bp: ProposalBlueprint) => ProposalBlueprint) => void;
}
```

For each issue, render an inline button if `issue.autoFix` exists:

```tsx
{issue.autoFix && onApplyFix && (
    <Button
        size="sm"
        variant="ghost"
        onClick={() => onApplyFix(issue.autoFix!.apply)}
        className="ml-2 text-amber-300 hover:text-white hover:bg-amber-500/20 h-6 px-2 text-[10px]"
    >
        <Wand2 className="w-3 h-3 mr-1" /> {issue.autoFix.label}
    </Button>
)}
```

Add a top-level "Alle automatisch korrigieren"-Button at top of banner, visible when ≥2 issues have `autoFix`:

```tsx
const autoFixableCount = [...blockers, ...warnings].filter(i => i.autoFix).length;
{autoFixableCount >= 2 && onApplyFix && (
    <Button
        size="sm"
        variant="outline"
        onClick={() => {
            [...blockers, ...warnings].forEach(i => {
                if (i.autoFix) onApplyFix(i.autoFix.apply);
            });
        }}
        className="border-amber-500/40 text-amber-200 hover:bg-amber-500/20"
    >
        <Wand2 className="w-3.5 h-3.5 mr-1.5" /> Alle ({autoFixableCount}) automatisch korrigieren
    </Button>
)}
```

Import `Wand2` from `lucide-react` at the top.

- [ ] **Step 3: Pass `onApplyFix` from `ProposalViewer`**

In `features/al-app-factory/components/proposal-viewer/index.tsx`, at the `<ValidationBanner>` render site, add:

```tsx
onApplyFix={(fix) => updateBlueprint(fix(blueprint))}
```

(`updateBlueprint` already exists — it's the undo-aware setter.)

- [ ] **Step 4: Commit**

```bash
git add features/al-app-factory/components/proposal-viewer/validation-banner.tsx features/al-app-factory/components/proposal-viewer/index.tsx
git commit -m "feat(al-app-factory): wire auto-fix buttons in validation-banner"
```

---

### Task 2.5: i18n audit — lift hardcoded German/English strings

**Files:**
- Modify: several files in `features/al-app-factory/`
- Modify: `messages/de.json`, `messages/en.json`

- [ ] **Step 1: Find hardcoded strings**

Run:
```bash
grep -rn --include="*.tsx" -E ">[^<{]*[A-ZÄÖÜ][a-zäöüß]" features/al-app-factory/components/ | grep -v "{t(" | head -50
```

And:
```bash
grep -rn --include="*.ts" --include="*.tsx" -E "['\"][A-ZÄÖÜ][a-zäöüß].*['\"]" features/al-app-factory/ | grep -v "console\." | grep -v "messages" | head -50
```

Catalog ~30 strings. Most already in ChatInterface (e.g. "Architect Blueprint", "Reject", "Accept & Generate Spec", "Commit & Push", "Open in GitHub", "View Logs"), LandingScreen, RepoPicker ("Lade…", "Zurück zur Auswahl").

- [ ] **Step 2: Extend i18n keys**

Add under `ALAppFactory` in `messages/de.json`:

```json
        "chat": {
            "placeholder": "Beschreibe dein Business-Central-Anliegen…",
            "thinking": "Denke über die Anforderungen nach…",
            "modelLabel": "Modell"
        },
        "proposal": {
            "blueprintTitle": "Architect Blueprint",
            "reject": "Ablehnen",
            "acceptAndSpec": "Annehmen & Spec generieren",
            "developNew": "App bauen",
            "developExtend": "App neu bauen"
        },
        "build": {
            "terminalTitle": "AI Agent Terminal",
            "awaiting": "Warte auf Agent-Anweisungen…",
            "commitPush": "Commit & Push",
            "openGithub": "In GitHub öffnen",
            "downloadApp": "App herunterladen",
            "viewLogs": "Logs ansehen",
            "stepLabelGenerating": "Code generieren",
            "stepLabelCommitting": "Commit & Push",
            "stepLabelQueued": "Build in der Warteschlange",
            "stepLabelRunning": "Build läuft",
            "stepLabelHealing": "Auto-Fix läuft",
            "stepLabelReady": "Fertig",
            "stepLabelFailed": "Fehlgeschlagen"
        },
        "validation": {
            "title": "Blueprint-Validierung",
            "blockersHeader": "Zu beheben",
            "warningsHeader": "Hinweise",
            "autoFixAll": "Alle automatisch korrigieren",
            "noIssues": "Alles in Ordnung."
        }
```

And equivalent English keys in `messages/en.json`.

- [ ] **Step 3: Replace hardcoded strings in components**

Walk through each file and replace:
- `features/al-app-factory/components/chat-interface.tsx` — Input placeholder, loading text, buttons ("Accept", "Reject", "Commit & Push", "Open in GitHub", "Download App Check", "View Logs")
- `features/al-app-factory/components/landing-screen.tsx` — Button labels, headline
- `features/al-app-factory/components/repo-picker.tsx` — "Lade…", "Zurück zur Auswahl", empty state
- `features/al-app-factory/components/app-delivery-panel.tsx` — step labels
- `features/al-app-factory/components/proposal-viewer/validation-banner.tsx` — section headers

For each file, add `const t = useTranslations("ALAppFactory");` and replace `"Reject"` with `{t("proposal.reject")}`, etc.

- [ ] **Step 4: Verify in both locales**

```bash
npm run dev
```
- Navigate to `/de/al-app-factory` — alle Strings auf Deutsch.
- Navigate to `/en/al-app-factory` — alle Strings auf Englisch.

- [ ] **Step 5: Commit**

```bash
git add features/al-app-factory messages/de.json messages/en.json
git commit -m "feat(al-app-factory): i18n audit — lift hardcoded strings to ALAppFactory namespace"
```

---

### Task 2.6: RepoPicker Skeleton

**Files:**
- Modify: `features/al-app-factory/components/repo-picker.tsx`

- [ ] **Step 1: Replace loading spinner with skeleton**

Locate the loading state in `repo-picker.tsx` (around the `isLoading` block) and replace with:

```tsx
{isLoading && (
    <div className="space-y-2">
        {[1, 2, 3, 4, 5].map(i => (
            <div key={i} className="h-14 rounded-lg bg-white/5 animate-pulse" />
        ))}
    </div>
)}
```

- [ ] **Step 2: Commit**

```bash
git add features/al-app-factory/components/repo-picker.tsx
git commit -m "feat(al-app-factory): skeleton loading in RepoPicker"
```

---

### Task 2.7: Session Loading Skeleton

**Files:**
- Create: `app/[locale]/al-app-factory/sessions/[sessionId]/loading.tsx`

- [ ] **Step 1: Create skeleton component**

```tsx
// app/[locale]/al-app-factory/sessions/[sessionId]/loading.tsx
export default function Loading() {
    return (
        <div className="flex min-h-[calc(100vh-3.5rem-2.5rem)] w-full text-gray-100 font-sans">
            <div className="w-64 bg-slate-900/50 border-r border-white/10 p-4 space-y-2">
                <div className="h-8 rounded bg-white/5 animate-pulse" />
                <div className="h-9 rounded bg-white/5 animate-pulse" />
                <div className="h-9 rounded bg-cyan-500/10 border border-cyan-500/30 animate-pulse" />
                <div className="h-9 rounded bg-white/5 animate-pulse" />
            </div>
            <div className="flex-1 flex flex-col">
                <div className="h-14 border-b border-white/5" />
                <div className="flex-1 p-6 space-y-4">
                    <div className="h-20 rounded-3xl bg-white/5 animate-pulse" />
                    <div className="h-20 rounded-3xl bg-white/5 animate-pulse max-w-[60%]" />
                    <div className="h-20 rounded-3xl bg-white/5 animate-pulse max-w-[75%] ml-auto" />
                </div>
            </div>
        </div>
    );
}
```

- [ ] **Step 2: Commit**

```bash
git add "app/[locale]/al-app-factory/sessions/[sessionId]/loading.tsx"
git commit -m "feat(al-app-factory): skeleton for session page load"
```

---

### Task 2.8: Deploy M2

- [ ] **Step 1: Open PR**

```bash
git push
gh pr create --title "improve(al-app-factory): M2 UX-polish" --body "$(cat <<'EOF'
## Summary
- ErrorAlert component + ALAppFactory.errors i18n keys
- Replaced generic error messages with structured ErrorCode
- 3 new auto-fixes in validate-blueprint (invalid chars, dataClassification, layout group)
- Auto-fix buttons wired in validation-banner
- i18n audit — hardcoded strings lifted to ALAppFactory.chat/proposal/build/validation
- RepoPicker + session-load skeletons

Spec: `docs/superpowers/specs/2026-04-22-al-app-factory-rund-machen-design.md` — M2

## Test plan
- [ ] German locale: alle Strings auf Deutsch, keine English-Leaks
- [ ] English locale: alle Strings auf Englisch
- [ ] LLM-Timeout simulieren → ErrorAlert mit korrektem Code + Retry-Button
- [ ] Blueprint mit fehlender DataClassification → Warning mit Auto-Fix-Button → Klick behebt + updated
- [ ] Blueprint mit ≥2 Auto-Fix-Issues → „Alle (N) automatisch korrigieren"-Button
- [ ] RepoPicker zeigt Skeleton-Rows während Load
- [ ] Session-Deep-Link zeigt Skeleton bis Daten da sind

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 2: Merge + Deploy Prod**

```bash
gh pr merge --squash --delete-branch
gh workflow run deploy.yml -f environment=production
```

---

## Milestone 3 — Reliability + Tests

### Task 3.1: Install Vitest

**Files:**
- Modify: `package.json`
- Create: `vitest.config.ts`

- [ ] **Step 1: Install Vitest**

```bash
npm install -D vitest @vitest/ui
```

- [ ] **Step 2: Add test script**

Open `package.json`, add to `scripts`:
```json
"test": "vitest run",
"test:watch": "vitest",
"test:ui": "vitest --ui"
```

- [ ] **Step 3: Create config**

`vitest.config.ts`:
```ts
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
    test: {
        include: ["**/__tests__/**/*.test.ts", "**/*.test.ts"],
        environment: "node",
        globals: false,
    },
    resolve: {
        alias: {
            "@": path.resolve(__dirname, "."),
        },
    },
});
```

- [ ] **Step 4: Smoke-test with a trivial test**

Create `features/al-app-factory/lib/__tests__/smoke.test.ts`:
```ts
import { test, expect } from "vitest";
test("vitest is configured", () => { expect(1 + 1).toBe(2); });
```

Run:
```bash
npm test
```
Expected: 1 passed.

Delete the smoke file after verifying:
```bash
rm features/al-app-factory/lib/__tests__/smoke.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json vitest.config.ts
git commit -m "chore: install vitest for unit tests"
```

---

### Task 3.2: Unit tests — validate-blueprint

**Files:**
- Create: `features/al-app-factory/lib/__tests__/validate-blueprint.test.ts`

- [ ] **Step 1: Write tests**

```ts
// features/al-app-factory/lib/__tests__/validate-blueprint.test.ts
import { describe, test, expect } from "vitest";
import { validateBlueprint } from "../validate-blueprint";
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

function minimalBlueprint(overrides: Partial<ProposalBlueprint> = {}): ProposalBlueprint {
    return {
        title: "Test App",
        description: "",
        tables: [],
        pages: [],
        enums: [],
        codeunits: [],
        ...overrides,
    } as ProposalBlueprint;
}

describe("validateBlueprint", () => {
    test("empty blueprint surfaces no blockers when minimal", () => {
        const bp = minimalBlueprint();
        const result = validateBlueprint(bp);
        expect(result.blockers).toHaveLength(0);
    });

    test("missing title is a blocker", () => {
        const bp = minimalBlueprint({ title: "" });
        const result = validateBlueprint(bp);
        expect(result.blockers.some(b => b.path === "title")).toBe(true);
    });

    test("duplicate table names are blockers", () => {
        const bp = minimalBlueprint({
            tables: [
                { name: "Customer Ext", fields: [{ name: "X", type: "Text" }], keys: [{ fields: ["X"] }] },
                { name: "Customer Ext", fields: [{ name: "Y", type: "Text" }], keys: [{ fields: ["Y"] }] },
            ] as any,
        });
        const result = validateBlueprint(bp);
        expect(result.blockers.some(b => /bereits vergeben/.test(b.message))).toBe(true);
    });

    test("page without sourceTable is a blocker", () => {
        const bp = minimalBlueprint({
            pages: [{ name: "My Page", type: "List" }] as any,
        });
        const result = validateBlueprint(bp);
        expect(result.blockers.some(b => /Source-Tabelle/.test(b.message))).toBe(true);
    });

    test("page referencing unknown table is a blocker", () => {
        const bp = minimalBlueprint({
            pages: [{ name: "P", type: "List", sourceTable: "UnknownTable" }] as any,
        });
        const result = validateBlueprint(bp);
        expect(result.blockers.some(b => /unbekannte Tabelle/.test(b.message))).toBe(true);
    });

    test("page referencing BC standard table does NOT blocker", () => {
        const bp = minimalBlueprint({
            pages: [{ name: "P", type: "List", sourceTable: "Customer", layoutGroups: [{ name: "G", fields: ["Name"] }] }] as any,
        });
        const result = validateBlueprint(bp);
        expect(result.blockers.some(b => /unbekannte Tabelle/.test(b.message))).toBe(false);
    });

    test("invalid table name provides auto-fix", () => {
        const bp = minimalBlueprint({
            tables: [{ name: "Customer#1", fields: [{ name: "X", type: "Text" }], keys: [{ fields: ["X"] }] }] as any,
        });
        const result = validateBlueprint(bp);
        const blocker = result.blockers.find(b => /unerlaubte Zeichen/.test(b.message));
        expect(blocker).toBeDefined();
        expect(blocker!.autoFix).toBeDefined();
        const fixed = blocker!.autoFix!.apply(bp);
        expect(fixed.tables[0].name).toBe("Customer1");
    });

    test("missing caption warning carries caption auto-fix", () => {
        const bp = minimalBlueprint({
            tables: [{ name: "T", fields: [{ name: "SomeField", type: "Text" }], keys: [{ fields: ["SomeField"] }] }] as any,
        });
        const result = validateBlueprint(bp);
        const w = result.warnings.find(x => x.path.endsWith(".caption"));
        expect(w).toBeDefined();
        const fixed = w!.autoFix!.apply(bp);
        expect(fixed.tables[0].fields[0].caption).toBe("SomeField");
    });

    test("empty page layout warning carries default-group auto-fix", () => {
        const bp = minimalBlueprint({
            tables: [{ name: "T", fields: [{ name: "X", type: "Text" }], keys: [{ fields: ["X"] }] }],
            pages: [{ name: "P", type: "List", sourceTable: "T" }],
        } as any);
        const result = validateBlueprint(bp);
        const w = result.warnings.find(x => x.path === "pages.P.layout");
        expect(w).toBeDefined();
        const fixed = w!.autoFix!.apply(bp);
        expect(fixed.pages[0].layoutGroups?.some((g: any) => g.name === "General")).toBe(true);
    });

    test("AL_NAME_RE accepts ASCII + space + underscore + hyphen", () => {
        const bp = minimalBlueprint({
            tables: [{ name: "Article Color Ext 01", fields: [{ name: "F", type: "Text" }], keys: [{ fields: ["F"] }] }] as any,
        });
        const result = validateBlueprint(bp);
        expect(result.blockers.some(b => /unerlaubte Zeichen/.test(b.message))).toBe(false);
    });

    test("AL_NAME_RE rejects emoji/special", () => {
        const bp = minimalBlueprint({
            tables: [{ name: "Foo 🎉", fields: [{ name: "F", type: "Text" }], keys: [{ fields: ["F"] }] }] as any,
        });
        const result = validateBlueprint(bp);
        expect(result.blockers.some(b => /unerlaubte Zeichen/.test(b.message))).toBe(true);
    });
});
```

- [ ] **Step 2: Run tests**

```bash
npm test
```
Expected: all 11 tests pass.

If any fail, adjust the test data shapes to match real `ProposalBlueprint` type (check `features/al-app-factory/types/blueprint.ts` for required fields).

- [ ] **Step 3: Commit**

```bash
git add features/al-app-factory/lib/__tests__/validate-blueprint.test.ts
git commit -m "test(al-app-factory): unit tests for validate-blueprint"
```

---

### Task 3.3: Unit tests — id-registry

**Files:**
- Create: `features/al-app-factory/lib/__tests__/id-registry.test.ts`

- [ ] **Step 1: Read lib to confirm exports**

```bash
cat features/al-app-factory/lib/id-registry.ts
```

- [ ] **Step 2: Write tests**

```ts
// features/al-app-factory/lib/__tests__/id-registry.test.ts
import { describe, test, expect } from "vitest";
import { createEmptyRegistry, getOrAssignId, getOrAssignFieldId, resolveDefaultIdStart } from "../id-registry";
import type { ProposalManifest } from "@/features/al-app-factory/types/blueprint";

describe("id-registry", () => {
    test("createEmptyRegistry starts with empty buckets and provided nextId", () => {
        const r = createEmptyRegistry(50100);
        expect(r.nextId).toBe(50100);
        expect(r.tables).toEqual({});
        expect(r.pages).toEqual({});
        expect(r.codeunits).toEqual({});
        expect(r.enums).toEqual({});
        expect(r.fields).toEqual({});
    });

    test("getOrAssignId returns same ID for same key, different for new", () => {
        const r = createEmptyRegistry(50100);
        const id1 = getOrAssignId(r, "tables", "Customer");
        const id2 = getOrAssignId(r, "tables", "Customer");
        const id3 = getOrAssignId(r, "tables", "Vendor");
        expect(id1).toBe(50100);
        expect(id2).toBe(50100);
        expect(id3).toBe(50101);
        expect(r.nextId).toBe(50102);
    });

    test("getOrAssignFieldId counts 1..N per table", () => {
        const r = createEmptyRegistry(50100);
        const f1 = getOrAssignFieldId(r, "Customer", "Name");
        const f2 = getOrAssignFieldId(r, "Customer", "Address");
        const f3 = getOrAssignFieldId(r, "Vendor", "Name");
        expect(f1).toBe(1);
        expect(f2).toBe(2);
        expect(f3).toBe(1);
    });

    test("getOrAssignFieldId reuses existing assignment", () => {
        const r = createEmptyRegistry(50100);
        getOrAssignFieldId(r, "Customer", "Name");
        const repeat = getOrAssignFieldId(r, "Customer", "Name");
        expect(repeat).toBe(1);
    });

    test("resolveDefaultIdStart prefers manifest over env over default", () => {
        const manifest: ProposalManifest = { idRange: { from: 70000, to: 70099 } } as any;
        expect(resolveDefaultIdStart(manifest)).toBe(70000);

        process.env.AL_ID_DEFAULT_START = "60000";
        expect(resolveDefaultIdStart({} as ProposalManifest)).toBe(60000);
        delete process.env.AL_ID_DEFAULT_START;

        expect(resolveDefaultIdStart({} as ProposalManifest)).toBe(50100);
    });
});
```

- [ ] **Step 3: Run tests**

```bash
npm test
```
Expected: all 5 id-registry tests pass.

- [ ] **Step 4: Commit**

```bash
git add features/al-app-factory/lib/__tests__/id-registry.test.ts
git commit -m "test(al-app-factory): unit tests for id-registry"
```

---

### Task 3.4: Unit tests — blueprint-migration

**Files:**
- Create: `features/al-app-factory/lib/__tests__/blueprint-migration.test.ts`

- [ ] **Step 1: Write tests**

```ts
// features/al-app-factory/lib/__tests__/blueprint-migration.test.ts
import { describe, test, expect } from "vitest";
import { migrateBlueprint } from "../blueprint-migration";

describe("migrateBlueprint", () => {
    test("is idempotent", () => {
        const bp: any = {
            title: "X",
            tables: [{ name: "T", id: 50100, fields: [] }],
            pages: [],
            enums: [],
            codeunits: [],
            appManifest: { idRange: { from: 50100, to: 50199 } },
        };
        const once = migrateBlueprint(bp);
        const twice = migrateBlueprint(once);
        expect(JSON.parse(JSON.stringify(twice))).toEqual(JSON.parse(JSON.stringify(once)));
    });

    test("converts legacy flat layout to layoutGroups", () => {
        const bp: any = {
            title: "X",
            tables: [],
            pages: [{ name: "P", type: "Card", sourceTable: "T", layout: ["A", "B"] }],
            enums: [],
            codeunits: [],
        };
        const migrated = migrateBlueprint(bp);
        expect(migrated.pages[0].layoutGroups).toBeDefined();
        expect(migrated.pages[0].layoutGroups!.length).toBeGreaterThan(0);
        expect(migrated.pages[0].layoutGroups![0].fields).toContain("A");
    });

    test("reconstructs idRegistry from existing object IDs", () => {
        const bp: any = {
            title: "X",
            tables: [{ name: "T", id: 50120, fields: [] }],
            pages: [],
            enums: [],
            codeunits: [{ name: "CU", id: 50130 }],
        };
        const migrated = migrateBlueprint(bp);
        expect(migrated.idRegistry).toBeDefined();
        expect(migrated.idRegistry!.tables["T"]).toBe(50120);
        expect(migrated.idRegistry!.codeunits["CU"]).toBe(50130);
        expect(migrated.idRegistry!.nextId).toBeGreaterThan(50130);
    });

    test("sets default tableType = 'Normal'", () => {
        const bp: any = {
            title: "X",
            tables: [{ name: "T", id: 50100, fields: [] }],
            pages: [],
            enums: [],
            codeunits: [],
        };
        const migrated = migrateBlueprint(bp);
        expect(migrated.tables[0].tableType).toBe("Normal");
    });

    test("handles blueprint with no tables/pages gracefully", () => {
        const bp: any = { title: "Empty", tables: [], pages: [], enums: [], codeunits: [] };
        const migrated = migrateBlueprint(bp);
        expect(migrated.idRegistry).toBeDefined();
        expect(migrated.tables).toEqual([]);
    });
});
```

- [ ] **Step 2: Run tests**

```bash
npm test
```
Expected: all 5 blueprint-migration tests pass.

- [ ] **Step 3: Commit**

```bash
git add features/al-app-factory/lib/__tests__/blueprint-migration.test.ts
git commit -m "test(al-app-factory): unit tests for blueprint-migration"
```

---

### Task 3.5: Unit tests — al-generator

**Files:**
- Create: `features/al-app-factory/lib/__tests__/al-generator.test.ts`

- [ ] **Step 1: Write tests**

```ts
// features/al-app-factory/lib/__tests__/al-generator.test.ts
import { describe, test, expect } from "vitest";
import { ALGenerator } from "../al-generator";
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

function blueprintWithOneTable(): ProposalBlueprint {
    return {
        title: "ColorExt",
        description: "Adds color to items",
        tables: [
            {
                name: "Item Color Ext",
                fields: [
                    { name: "Entry No", type: "Integer", caption: "Entry No" },
                    { name: "Color Code", type: "Code", caption: "Color Code" },
                ],
                keys: [{ fields: ["Entry No"] }],
            },
        ],
        pages: [],
        enums: [],
        codeunits: [],
        appManifest: { name: "ColorExt", publisher: "RSM", version: "1.0.0.0", idRange: { from: 50100, to: 50199 } },
    } as any;
}

describe("ALGenerator", () => {
    test("generate() produces app.json", () => {
        const { files } = ALGenerator.generate(blueprintWithOneTable());
        expect(files.some(f => f.path === "app.json")).toBe(true);
        const appJson = JSON.parse(files.find(f => f.path === "app.json")!.content);
        expect(appJson.name).toBe("ColorExt");
    });

    test("generate() produces table .al with all fields", () => {
        const { files } = ALGenerator.generate(blueprintWithOneTable());
        const tableFile = files.find(f => /src\/.*Item Color Ext.*\.al$/.test(f.path) || /table.*\.al$/i.test(f.path));
        expect(tableFile).toBeDefined();
        expect(tableFile!.content).toContain("Item Color Ext");
        expect(tableFile!.content).toContain("Entry No");
        expect(tableFile!.content).toContain("Color Code");
    });

    test("ID preservation: same blueprint + same registry → same IDs twice", () => {
        const bp1 = blueprintWithOneTable();
        const { registry } = ALGenerator.generate(bp1);
        const firstId = registry.tables["Item Color Ext"];

        const bp2 = blueprintWithOneTable();
        const { registry: registry2 } = ALGenerator.generate(bp2, registry);
        expect(registry2.tables["Item Color Ext"]).toBe(firstId);
    });

    test("ID preservation: new table → new ID, old table unchanged", () => {
        const bp1 = blueprintWithOneTable();
        const { registry } = ALGenerator.generate(bp1);
        const firstId = registry.tables["Item Color Ext"];

        const bp2: ProposalBlueprint = {
            ...blueprintWithOneTable(),
            tables: [
                ...blueprintWithOneTable().tables,
                {
                    name: "Color Log",
                    fields: [{ name: "Id", type: "Integer" }],
                    keys: [{ fields: ["Id"] }],
                } as any,
            ],
        };
        const { registry: r2 } = ALGenerator.generate(bp2, registry);
        expect(r2.tables["Item Color Ext"]).toBe(firstId);
        expect(r2.tables["Color Log"]).not.toBe(firstId);
        expect(r2.tables["Color Log"]).toBeGreaterThan(firstId);
    });

    test("generateSpec produces markdown with title and field list", () => {
        const md = ALGenerator.generateSpec(blueprintWithOneTable());
        expect(md).toContain("# ColorExt");
        expect(md).toContain("Item Color Ext");
        expect(md).toContain("Entry No");
    });
});
```

- [ ] **Step 2: Run tests**

```bash
npm test
```
Expected: all 5 al-generator tests pass. If property names differ in the real `ProposalBlueprint` type (e.g. `tableType` required, `fields[].type` is an enum not string), adjust the test fixtures accordingly.

- [ ] **Step 3: Commit**

```bash
git add features/al-app-factory/lib/__tests__/al-generator.test.ts
git commit -m "test(al-app-factory): unit tests for al-generator"
```

---

### Task 3.6: Cross-platform temp dir in create-app

**Files:**
- Modify: `app/api/al-app-factory/create-app/route.ts`

- [ ] **Step 1: Add imports at top**

After the existing imports, add:
```ts
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
```

- [ ] **Step 2: Replace the `executeClaudeCode` invocation**

Find this block:
```ts
const result = await executeClaudeCode({
    prompt,
    outputDir: '/tmp/al-gen',
    model: modelId,
    apiKey: process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_API_KEY
});
```

Replace with:
```ts
const workDir = await mkdtemp(path.join(tmpdir(), "al-gen-"));
try {
    const result = await executeClaudeCode({
        prompt,
        outputDir: workDir,
        model: modelId,
        apiKey: process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_API_KEY
    });
    if (result.success && result.files) {
        files = result.files;
        sendLog('success', `Claude generated ${files.length} AL files`);
        if (result.logs) result.logs.forEach(msg => sendLog('info', `[Claude] ${msg}`));
    } else {
        sendLog('warning', `Claude Code failed: ${result.error}. Falling back to template generator.`);
        const genResult = ALGenerator.generate(blueprint);
        files = genResult.files;
        blueprint.idRegistry = genResult.registry;
    }
} finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
}
```

(Delete the original `if (result.success && result.files) { ... }` block that follows the old invocation — it's now inside the try block.)

- [ ] **Step 3: Smoke-test**

```bash
npm run dev
```
With `USE_CLAUDE_CODE=true` in `.env.local` (optional), trigger a New-Flow build. Verify no `/tmp/al-gen` in project and `os.tmpdir()` used instead. On Windows, confirm build works.

- [ ] **Step 4: Commit**

```bash
git add app/api/al-app-factory/create-app/route.ts
git commit -m "fix(al-app-factory): cross-platform temp dir with mkdtemp + cleanup"
```

---

### Task 3.7: Configurable build timeout

**Files:**
- Modify: `app/api/al-app-factory/create-app/route.ts`

- [ ] **Step 1: Replace the maxAttempts calculation**

Find:
```ts
let attempts = 0;
const maxAttempts = 30; // 30 * 10s = 5 minutes
```

Replace with:
```ts
let attempts = 0;
const pollIntervalMs = 10_000;
const timeoutMs = Number(process.env.AL_BUILD_TIMEOUT_MS) || 600_000; // default 10 min
const maxAttempts = Math.ceil(timeoutMs / pollIntervalMs);
```

And the corresponding `setTimeout`:
```ts
await new Promise(r => setTimeout(r, 10000));
```
→
```ts
await new Promise(r => setTimeout(r, pollIntervalMs));
```

- [ ] **Step 2: Commit**

```bash
git add app/api/al-app-factory/create-app/route.ts
git commit -m "feat(al-app-factory): configurable build timeout via AL_BUILD_TIMEOUT_MS"
```

---

### Task 3.8: Automator idempotency

**Files:**
- Modify: `app/api/al-app-factory/automator/route.ts`

- [ ] **Step 1: Check if a recent auto-fix commit already exists**

After `const buildStatus = await buildMonitor.checkBuild(owner, repo);` and the "healthy" early-return, insert:

```ts
    // Idempotency: if the target branch already has an "AI auto-fix by Debug Agent"
    // commit newer than the failing run, don't apply again.
    if (failingRunId) {
        try {
            const commits = await githubService.listRecentCommits(owner, repo, branch, 5);
            const autofixCommit = commits.find(c => c.message.startsWith("AI auto-fix by Debug Agent"));
            if (autofixCommit) {
                const failingRun = await githubService.getWorkflowRun(owner, repo, failingRunId);
                if (failingRun && new Date(autofixCommit.authorDate).getTime() > new Date(failingRun.createdAt).getTime()) {
                    return NextResponse.json({
                        status: "already_fixed",
                        message: "Auto-fix for this run already applied",
                        skipped: true,
                        failingRunId,
                    });
                }
            }
        } catch (e) {
            console.warn("Idempotency check failed, proceeding anyway:", e);
        }
    }
```

- [ ] **Step 2: Add helpers to `github-service`**

In `shared/lib/services/github-service.ts` add (if they don't exist):

```ts
export async function listRecentCommits(owner: string, repo: string, sha: string, perPage = 5) {
    const res = await octokit.repos.listCommits({ owner, repo, sha, per_page: perPage });
    return res.data.map(c => ({
        sha: c.sha,
        message: c.commit.message,
        authorDate: c.commit.author?.date || "",
    }));
}

export async function getWorkflowRun(owner: string, repo: string, run_id: number) {
    const res = await octokit.actions.getWorkflowRun({ owner, repo, run_id });
    return { id: res.data.id, createdAt: res.data.created_at, status: res.data.status };
}
```

Expose these on the `githubService` object that's already exported from this file (match the existing export pattern — inspect the file first to see if it's a named export or object-with-methods).

- [ ] **Step 3: Commit**

```bash
git add app/api/al-app-factory/automator/route.ts shared/lib/services/github-service.ts
git commit -m "fix(al-app-factory): automator idempotency via GitHub commit log"
```

---

### Task 3.9: Loosen Automator regex

**Files:**
- Modify: `app/api/al-app-factory/automator/route.ts`

- [ ] **Step 1: Replace regex**

Find:
```ts
const codeBlockMatch = fix.suggestion.match(/```(?:al)?\n([\s\S]*?)\n```/);
```

Replace with:
```ts
const codeBlockMatch = fix.suggestion.match(/```(?:al)?\s*([\s\S]*?)\s*```/);
```

- [ ] **Step 2: Commit**

```bash
git add app/api/al-app-factory/automator/route.ts
git commit -m "fix(al-app-factory): loosen automator code-block regex"
```

---

### Task 3.10: GH Actions test workflow

**Files:**
- Create: `.github/workflows/test.yml`

- [ ] **Step 1: Create workflow**

```yaml
name: Unit Tests

on:
    push:
        branches: ["**"]
    pull_request:
        branches: [main]

jobs:
    test:
        runs-on: ubuntu-latest
        steps:
            - uses: actions/checkout@v4
            - uses: actions/setup-node@v4
              with:
                  node-version: "20"
                  cache: "npm"
            - run: npm ci
            - run: npm test
```

- [ ] **Step 2: Commit**

```bash
git add .github/workflows/test.yml
git commit -m "ci: add GH Actions workflow for npm test"
```

---

### Task 3.11: Deploy M3

- [ ] **Step 1: Open PR**

```bash
git push
gh pr create --title "improve(al-app-factory): M3 reliability + unit tests" --body "$(cat <<'EOF'
## Summary
- Cross-platform temp dir via `mkdtemp(tmpdir() + 'al-gen-')` + cleanup
- Build timeout configurable via `AL_BUILD_TIMEOUT_MS` (default 10 min)
- Automator idempotency: skip if latest commit on branch already contains auto-fix newer than failing run
- Automator regex loosened to handle whitespace variations in code blocks
- Vitest installed; 26 unit tests for validate-blueprint, id-registry, blueprint-migration, al-generator
- GH Actions workflow runs tests on push + PR

Spec: `docs/superpowers/specs/2026-04-22-al-app-factory-rund-machen-design.md` — M3

## Test plan
- [ ] `npm test` — alle 26 Tests grün
- [ ] Build auf Windows/Linux lokal → keine `/tmp/al-gen`-Referenzen, kein Temp-Leck
- [ ] Env `AL_BUILD_TIMEOUT_MS=120000` → Timeout greift nach 2 min
- [ ] Automator zweimal gegen gleichen failingRunId → zweiter Call `status: "already_fixed"`
- [ ] Code-Block mit Inline-Whitespace aus LLM → Regex extrahiert trotzdem
- [ ] GH-Actions-Status-Check auf PR sichtbar

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 2: Merge + Deploy**

```bash
gh pr merge --squash --delete-branch
gh workflow run deploy.yml -f environment=production
```

---

## Post-Rollout Cleanup

- [ ] Delete worktree: `cd ../../.. && git worktree remove Nexus-App/.worktrees/al-factory-rund`
- [ ] Update Obsidian-Projekt-Datei unter `02 Projekte/.../AL-App-Factory.md` mit dem "rund machen"-Pass
- [ ] Zeiterfassungs-Eintrag für diese Session (Kunden-Mapping beachten)
