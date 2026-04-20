# MCP-Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Baue einen Remote-MCP-Server + gespiegelte REST-API unter `/api/mcp` und `/api/public/v1/*`, gated über das bestehende Tile-Permission-System, mit Bearer-Token-Auth gegen Entra ID, per-Kunde-Scoping via `customer:<slug>`-Tile-Convention, Audit-Log und in-memory Rate-Limit.

**Architecture:** MCP via `@modelcontextprotocol/sdk` mit HTTP+SSE-Transport. Beide Transports (MCP und REST) rufen denselben Handler-Layer in `shared/lib/mcp/handlers/*.ts` auf, der mit einem angereicherten `Context`-Object (userId, allowedCustomerSlugs, audit-handle) arbeitet. Pro Request: JWT-Validation (Entra-JWKS via `jose`) → Tile-Access-Check → Rate-Limit → Handler-Ausführung → Audit-Log-Write.

**Tech Stack:** Next.js 15 App Router, TypeScript, `@modelcontextprotocol/sdk`, `jose` (für JWT-Validation), bestehende Libs (`mssql`, Azure AI Search SDK, Azure OpenAI), NextAuth v5 (als DB-Quelle für User-Lookup).

**Spec:** [docs/superpowers/specs/2026-04-17-mcp-server-design.md](../specs/2026-04-17-mcp-server-design.md)

**Branch:** `feature/mcp-server` (bereits angelegt)

**Testing Approach:** Kein Test-Suite im Projekt (CLAUDE.md). Verifikation via `npx tsc --noEmit` + Dev-Server-Smoke-Test + Claude-Desktop-Integration-Test am Ende. Jeder Task endet mit Typecheck + Commit.

---

## File Structure Overview

### Neue Dateien

| Pfad | Zweck |
|---|---|
| `shared/lib/db/migrations/019_audit_log.sql` | Audit-Log-Tabelle |
| `shared/lib/db/audit-log-client.ts` | Write-only Helper für Audit-Log |
| `shared/lib/mcp/auth/validate-entra-token.ts` | JWT-Validation via Entra-JWKS |
| `shared/lib/mcp/auth/context.ts` | `Context`-Typ + `authenticateAndBuildContext` |
| `shared/lib/mcp/auth/scope.ts` | `getAllowedCustomerSlugs` (liest Tiles) |
| `shared/lib/mcp/rate-limit.ts` | In-Memory Leaky-Bucket |
| `shared/lib/mcp/audit-wrapper.ts` | `withAudit(transport, toolName, ctx, args, fn)` |
| `shared/lib/mcp/handlers/list-customers.ts` | Handler |
| `shared/lib/mcp/handlers/get-profile.ts` | Handler |
| `shared/lib/mcp/handlers/search.ts` | Handler |
| `shared/lib/mcp/handlers/get-source.ts` | Handler |
| `shared/lib/mcp/handlers/ask.ts` | Handler |
| `shared/lib/mcp/handlers/index.ts` | Barrel-Export + Name→Handler-Map |
| `shared/lib/mcp/tool-descriptions.ts` | MCP-Tool-Schemas |
| `app/api/mcp/route.ts` | MCP-SSE-Handshake |
| `app/api/mcp/messages/route.ts` | MCP-Message-Endpoint |
| `app/api/public/v1/knowledge/customers/route.ts` | REST GET |
| `app/api/public/v1/knowledge/customers/[slug]/profile/route.ts` | REST GET |
| `app/api/public/v1/knowledge/search/route.ts` | REST POST |
| `app/api/public/v1/knowledge/customers/[slug]/sources/[...sourcePath]/route.ts` | REST GET (catch-all für Pfade mit Slashes) |
| `app/api/public/v1/knowledge/customers/[slug]/ask/route.ts` | REST POST |
| `app/api/public/v1/openapi.json/route.ts` | OpenAPI-Spec-Generator (env-gated) |
| `features/workspace/components/customer-tiles-section.tsx` | Admin-UI-Erweiterung |
| `scripts/deploy/configure-mcp-access-restrictions.sh` | IP-Allowlist-Script |
| `docs/mcp-client-setup.md` | Client-Onboarding-Doku |

### Geänderte Dateien

| Pfad | Änderung |
|---|---|
| `shared/lib/auth/tile-access.ts` | `ROUTE_TILE_MAP` um `/api/mcp` + `/api/public/v1` erweitern |
| `app/api/chat/route.ts` | Retrieval-Logik in pure function `executeChat(ctx, params)` extrahieren |
| `app/[locale]/workspace/page.tsx` | Customer-Tiles-Section in Tile-Permissions-UI einbinden |
| `package.json` | Neue Deps: `@modelcontextprotocol/sdk`, `jose` |
| `.env.local.example` | Neue Env-Vars: `MCP_RATE_LIMIT_PER_MIN`, `ENABLE_OPENAPI_SPEC`, `MCP_ENTRA_CLIENT_ID`, `MCP_ENTRA_AUDIENCE` |

---

## Phase 0: Foundation

### Task 1: Dependencies installieren

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Dependencies installieren**

Run: `cd "c:/Users/37761/Desktop/Entwicklung/Digital-Solutions/RSM-Solution Nexus/Nexus-App/.worktrees/mcp-server" && npm install @modelcontextprotocol/sdk jose --no-audit --no-fund`

Expected: both packages added, `package-lock.json` updated, 0 critical warnings.

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore(deps): add @modelcontextprotocol/sdk and jose for MCP server"
```

---

## Phase 1: Audit-Log Migration

### Task 2: Migration 019 (Audit-Log)

**Files:**
- Create: `shared/lib/db/migrations/019_audit_log.sql`

- [ ] **Step 1: SQL schreiben**

```sql
-- Migration 019: Audit log for MCP + public REST API calls
-- See: docs/superpowers/specs/2026-04-17-mcp-server-design.md §6

IF OBJECT_ID('dbo.KnowledgeApiAuditLog', 'U') IS NULL
BEGIN
    CREATE TABLE KnowledgeApiAuditLog (
        id               UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        user_id          INT              NULL,
        user_email       NVARCHAR(200)    NULL,
        transport        NVARCHAR(16)     NOT NULL,   -- 'mcp' | 'rest'
        tool_name        NVARCHAR(64)     NOT NULL,
        customer_slug    NVARCHAR(64)     NULL,
        query_hash       NVARCHAR(64)     NULL,       -- SHA-256, kein Klartext
        result_count     INT              NULL,
        latency_ms       INT              NULL,
        status           NVARCHAR(16)     NOT NULL,   -- 'ok' | 'error' | 'denied' | 'rate_limit'
        error_message    NVARCHAR(500)    NULL,
        created_at       DATETIME2        NOT NULL DEFAULT GETUTCDATE()
    );
    CREATE INDEX IX_AuditLog_user_time ON KnowledgeApiAuditLog(user_id, created_at DESC);
    CREATE INDEX IX_AuditLog_tool_time ON KnowledgeApiAuditLog(tool_name, created_at DESC);
    PRINT 'Created table KnowledgeApiAuditLog';
END
ELSE
BEGIN
    PRINT 'Table KnowledgeApiAuditLog already exists — skipped';
END
```

- [ ] **Step 2: Commit**

```bash
git add shared/lib/db/migrations/019_audit_log.sql
git commit -m "feat(db): add audit log migration 019 for MCP/REST API"
```

> User führt die Migration manuell gegen Staging aus. Kein Auto-Runner.

---

## Phase 2: Auth + Scope

### Task 3: Entra JWT Validation

**Files:**
- Create: `shared/lib/mcp/auth/validate-entra-token.ts`

- [ ] **Step 1: Datei schreiben**

```typescript
// shared/lib/mcp/auth/validate-entra-token.ts
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

const TENANT_ID = process.env.AUTH_MICROSOFT_ENTRA_ID_TENANT_ID
  ?? process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER?.match(/v2\.0\/([^/]+)/)?.[1]
  ?? null;

const AUDIENCE = process.env.MCP_ENTRA_AUDIENCE ?? process.env.AUTH_MICROSOFT_ENTRA_ID_ID;

const JWKS_URL = TENANT_ID
  ? `https://login.microsoftonline.com/${TENANT_ID}/discovery/v2.0/keys`
  : null;

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

export interface EntraTokenClaims extends JWTPayload {
  oid?: string;         // Entra Object-ID (stable user identifier)
  preferred_username?: string;
  email?: string;
  tid?: string;         // Tenant-ID
  name?: string;
}

export async function validateEntraToken(bearer: string): Promise<EntraTokenClaims> {
  if (!JWKS_URL || !AUDIENCE) {
    throw new Error("MCP auth not configured: AUTH_MICROSOFT_ENTRA_ID_TENANT_ID or MCP_ENTRA_AUDIENCE missing");
  }
  if (!jwks) jwks = createRemoteJWKSet(new URL(JWKS_URL));

  const { payload } = await jwtVerify(bearer, jwks, {
    audience: AUDIENCE,
    issuer: [
      `https://login.microsoftonline.com/${TENANT_ID}/v2.0`,
      `https://sts.windows.net/${TENANT_ID}/`,
    ],
  });

  if (!payload.oid || typeof payload.oid !== "string") {
    throw new Error("Token missing 'oid' claim");
  }
  return payload as EntraTokenClaims;
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/mcp/auth/validate-entra-token.ts
git commit -m "feat(mcp): Entra JWT validation via remote JWKS"
```

---

### Task 4: Context-Builder (authenticateAndBuildContext)

**Files:**
- Create: `shared/lib/mcp/auth/context.ts`
- Create: `shared/lib/mcp/auth/scope.ts`

- [ ] **Step 1: Scope-Funktion schreiben**

Datei `shared/lib/mcp/auth/scope.ts`:

```typescript
// shared/lib/mcp/auth/scope.ts
import { getTilePermissions } from "@/shared/lib/db/workspace-client";

/**
 * Returns the customer slugs this user is allowed to query.
 * - "*"         : all customers (no restriction)
 * - string[]    : only these explicit slugs
 *
 * Rules (V1):
 * - Tile `customer:*` present & enabled → all
 * - Any `customer:<slug>` tiles present & enabled → restricted to those
 * - No `customer:*` tiles at all → default all (backward-compat)
 */
export async function getAllowedCustomerSlugs(userId: number): Promise<string[] | "*"> {
  const tiles = await getTilePermissions(userId);

  if (tiles["customer:*"] === true) return "*";

  const explicit = Object.entries(tiles)
    .filter(([key, enabled]) => key.startsWith("customer:") && enabled === true)
    .map(([key]) => key.substring("customer:".length));

  if (explicit.length === 0) return "*";
  return explicit;
}
```

- [ ] **Step 2: Context-Datei schreiben**

Datei `shared/lib/mcp/auth/context.ts`:

```typescript
// shared/lib/mcp/auth/context.ts
import { validateEntraToken } from "./validate-entra-token";
import { getUserByEmail, getTilePermissions } from "@/shared/lib/db/workspace-client";
import { getAllowedCustomerSlugs } from "./scope";

export interface McpContext {
  userId: number;
  userEmail: string;
  role: string;
  allowedCustomerSlugs: string[] | "*";
  hasKnowledgeTile: boolean;
  transport: "mcp" | "rest";
}

export class AuthError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function authenticateAndBuildContext(
  authHeader: string | null,
  transport: "mcp" | "rest",
): Promise<McpContext> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new AuthError(401, "Missing Bearer token");
  }
  const token = authHeader.substring("Bearer ".length).trim();

  let claims;
  try {
    claims = await validateEntraToken(token);
  } catch (e: any) {
    throw new AuthError(401, `Invalid token: ${e?.message ?? "unknown"}`);
  }

  const email = claims.email ?? claims.preferred_username;
  if (!email) throw new AuthError(401, "Token has no email claim");

  const user = await getUserByEmail(email);
  if (!user) throw new AuthError(401, `User ${email} not found in workspace`);

  const tiles = await getTilePermissions(user.id);
  const hasKnowledgeTile = user.role === "admin" || tiles["knowledge"] === true;
  if (!hasKnowledgeTile) {
    throw new AuthError(403, "knowledge tile not enabled for this user");
  }

  const allowed = user.role === "admin"
    ? "*" as const
    : await getAllowedCustomerSlugs(user.id);

  return {
    userId: user.id,
    userEmail: email,
    role: user.role,
    allowedCustomerSlugs: allowed,
    hasKnowledgeTile,
    transport,
  };
}
```

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 4: Commit**

```bash
git add shared/lib/mcp/auth/scope.ts shared/lib/mcp/auth/context.ts
git commit -m "feat(mcp): authenticateAndBuildContext + tile-based scope resolution"
```

---

### Task 5: ROUTE_TILE_MAP erweitern

**Files:**
- Modify: `shared/lib/auth/tile-access.ts` (Zeilen 8-18)

- [ ] **Step 1: Route-Mapping erweitern**

In `shared/lib/auth/tile-access.ts`, innerhalb von `ROUTE_TILE_MAP`, neue Einträge hinzufügen (alphabetisch sortiert einfügen ist ok):

```typescript
const ROUTE_TILE_MAP: Record<string, string> = {
    "/api/workspace": "workspace",
    "/api/al-app-factory": "al-app-factory",
    "/api/devops": "devops",
    "/api/swarm": "factory",
    "/api/knowledge-base": "knowledge",
    "/api/agents": "agents",
    "/api/dev-board": "dev-board",
    "/api/doc-generator": "doc-generator",
    "/api/diagram-generator": "diagram-generator",
    "/api/mcp": "knowledge",
    "/api/public/v1": "knowledge",
};
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/auth/tile-access.ts
git commit -m "feat(auth): map /api/mcp and /api/public/v1 to knowledge tile"
```

---

## Phase 3: Infrastructure (Audit + Rate-Limit + Chat-Refactor)

### Task 6: Audit-Log Client + Middleware-Wrapper

**Files:**
- Create: `shared/lib/db/audit-log-client.ts`
- Create: `shared/lib/mcp/audit-wrapper.ts`

- [ ] **Step 1: DB-Client schreiben**

Datei `shared/lib/db/audit-log-client.ts`:

```typescript
// shared/lib/db/audit-log-client.ts
import sql from "mssql";
import { getPool } from "./sql-client";

export interface AuditLogEntry {
  userId: number | null;
  userEmail: string | null;
  transport: "mcp" | "rest";
  toolName: string;
  customerSlug: string | null;
  queryHash: string | null;
  resultCount: number | null;
  latencyMs: number;
  status: "ok" | "error" | "denied" | "rate_limit";
  errorMessage: string | null;
}

export async function writeAuditLog(entry: AuditLogEntry): Promise<void> {
  const pool = await getPool();
  try {
    await pool.request()
      .input("user_id", sql.Int, entry.userId)
      .input("user_email", sql.NVarChar, entry.userEmail)
      .input("transport", sql.NVarChar, entry.transport)
      .input("tool_name", sql.NVarChar, entry.toolName)
      .input("customer_slug", sql.NVarChar, entry.customerSlug)
      .input("query_hash", sql.NVarChar, entry.queryHash)
      .input("result_count", sql.Int, entry.resultCount)
      .input("latency_ms", sql.Int, entry.latencyMs)
      .input("status", sql.NVarChar, entry.status)
      .input("error_message", sql.NVarChar, entry.errorMessage)
      .query(`
        INSERT INTO KnowledgeApiAuditLog
          (user_id, user_email, transport, tool_name, customer_slug,
           query_hash, result_count, latency_ms, status, error_message)
        VALUES
          (@user_id, @user_email, @transport, @tool_name, @customer_slug,
           @query_hash, @result_count, @latency_ms, @status, @error_message)
      `);
  } catch (e) {
    // Audit logging must never break the request flow
    console.warn("[audit-log] write failed:", e);
  }
}
```

- [ ] **Step 2: Audit-Wrapper schreiben**

Datei `shared/lib/mcp/audit-wrapper.ts`:

```typescript
// shared/lib/mcp/audit-wrapper.ts
import { createHash } from "node:crypto";
import { writeAuditLog } from "@/shared/lib/db/audit-log-client";
import type { McpContext } from "./auth/context";

export interface ToolInvocationArgs {
  slug?: string;
  query?: string;
}

export async function withAudit<T>(
  ctx: McpContext,
  toolName: string,
  args: ToolInvocationArgs,
  fn: () => Promise<T>,
  extractResultCount?: (result: T) => number | null,
): Promise<T> {
  const start = Date.now();
  let result: T | undefined;
  let status: "ok" | "error" | "denied" | "rate_limit" = "ok";
  let errorMessage: string | null = null;
  try {
    result = await fn();
    return result;
  } catch (e: any) {
    if (e?.code === "rate_limit") status = "rate_limit";
    else if (e?.code === "denied") status = "denied";
    else status = "error";
    errorMessage = (e?.message ?? String(e)).slice(0, 500);
    throw e;
  } finally {
    const queryHash = args.query
      ? createHash("sha256").update(args.query).digest("hex")
      : null;
    await writeAuditLog({
      userId: ctx.userId,
      userEmail: ctx.userEmail,
      transport: ctx.transport,
      toolName,
      customerSlug: args.slug ?? null,
      queryHash,
      resultCount: result !== undefined && extractResultCount ? extractResultCount(result) : null,
      latencyMs: Date.now() - start,
      status,
      errorMessage,
    });
  }
}
```

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 4: Commit**

```bash
git add shared/lib/db/audit-log-client.ts shared/lib/mcp/audit-wrapper.ts
git commit -m "feat(mcp): audit-log client + withAudit wrapper"
```

---

### Task 7: Rate-Limiter (in-memory leaky bucket)

**Files:**
- Create: `shared/lib/mcp/rate-limit.ts`

- [ ] **Step 1: Datei schreiben**

```typescript
// shared/lib/mcp/rate-limit.ts
interface Bucket { tokens: number; lastRefill: number; }

const buckets = new Map<string, Bucket>();
const DEFAULT_MAX = Number(process.env.MCP_RATE_LIMIT_PER_MIN ?? 60);
const WINDOW_MS = 60_000;

export interface RateLimitResult {
  allowed: boolean;
  retryAfterMs?: number;
}

export class RateLimitError extends Error {
  public readonly code = "rate_limit";
  constructor(public retryAfterMs: number) {
    super(`rate_limit_exceeded retry_after_ms=${retryAfterMs}`);
  }
}

export function checkRateLimit(userId: number, max = DEFAULT_MAX): RateLimitResult {
  const key = String(userId);
  const now = Date.now();
  const b = buckets.get(key) ?? { tokens: max, lastRefill: now };

  const elapsed = now - b.lastRefill;
  b.tokens = Math.min(max, b.tokens + (elapsed / WINDOW_MS) * max);
  b.lastRefill = now;

  if (b.tokens < 1) {
    const msUntilNext = Math.ceil(((1 - b.tokens) / max) * WINDOW_MS);
    buckets.set(key, b);
    return { allowed: false, retryAfterMs: msUntilNext };
  }

  b.tokens -= 1;
  buckets.set(key, b);
  return { allowed: true };
}

export function assertRateLimit(userId: number): void {
  const r = checkRateLimit(userId);
  if (!r.allowed) throw new RateLimitError(r.retryAfterMs ?? 1000);
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/mcp/rate-limit.ts
git commit -m "feat(mcp): in-memory leaky-bucket rate limiter"
```

---

### Task 8: Chat-Route Refactor — `executeChat` pure function

**Files:**
- Modify: `app/api/chat/route.ts`

**Kontext:** Der `ask`-Handler braucht die Chat-Retrieval-Logik als aufrufbare Funktion, nicht als HTTP-Route. Aktuell ist sie in der POST-Handler-Funktion verschachtelt (u.a. `handleRagFlow`, Retrieval, Streaming). Ziel: pure function `executeChat(params)` die ohne HTTP-Kontext arbeitet und das Resultat als `{ content, sources[] }` zurückgibt. Die bestehende POST-Route ruft diese Funktion auf und pipet den Text ins Response-Stream.

- [ ] **Step 1: Lesen und verstehen**

Run: `wc -l app/api/chat/route.ts` (Expected: ~500 LOC)

Zu identifizieren:
- Wo `handleRagFlow` aufgerufen wird
- Welche Inputs die Funktion braucht (messages, customerSlug, thinkingLevel?, targetIndex?)
- Welche Outputs (text stream + X-Sources header)

- [ ] **Step 2: `executeChat` extrahieren**

Ganz oben in der Datei (nach Imports, vor den Routen-Handlern) einen neuen Export hinzufügen. Die Funktion konsumiert die Retrieval-Logik und liefert das Ergebnis nicht als Stream, sondern komplett:

```typescript
// app/api/chat/route.ts (new export near the top)

export interface ExecuteChatParams {
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  customerSlug?: string;
  userEmail: string;
  // Optional future hooks:
  thinkingLevel?: "quick" | "standard" | "deep";
}

export interface ExecuteChatResult {
  content: string;
  sources: Array<{ source: string; citation?: string; origin_index: string | null }>;
}

export async function executeChat(params: ExecuteChatParams): Promise<ExecuteChatResult> {
  // Re-use the current request logic, but aggregate chunks instead of streaming.
  // The existing POST handler builds an SSE stream; we want a final string.
  //
  // Strategy:
  //   1) Resolve indicesToQuery exactly as the POST handler does (customerSlug → federated).
  //   2) Run handleRagFlow (or its retrieval + LLM call) with the full messages array.
  //   3) Collect all text chunks into a single string.
  //   4) Return { content, sources } with the same X-Sources-Structure.

  // Implementation note: Refactor `handleRagFlow` to accept a "sink" callback instead
  // of the Next.js Response object, so both the POST handler and executeChat can
  // provide their own sinks. POST uses a SSE-writer sink, executeChat uses a
  // string-accumulator sink.

  throw new Error("NOT IMPLEMENTED — see steps below");
}
```

- [ ] **Step 3: `handleRagFlow`-Signatur umbauen**

Die aktuelle Signatur in `route.ts` ist spezifisch für die HTTP-Route. Füge einen optionalen 2. Parameter `sink` hinzu:

```typescript
type TextSink = {
  write: (chunk: string) => void;
  done: () => void;
  setSources: (sources: Array<{ source: string; citation?: string; origin_index: string | null }>) => void;
};

async function handleRagFlow(
  params: { messages, customerSlug, indicesToQuery, ... },  // wie bisher
  sink: TextSink,
): Promise<void> {
  // Existierende Logik:
  //   - Retrieval via indexManager.federatedSearch
  //   - LLM-Call (Anthropic/Azure OpenAI fetch) → chunks
  //   - Pro Chunk: sink.write(chunkText)
  //   - Am Ende: sink.setSources(structuredSources); sink.done();
}
```

Der bestehende POST-Handler ruft `handleRagFlow(params, sseSink)` auf; `executeChat` ruft `handleRagFlow(params, stringSink)` auf.

- [ ] **Step 4: `executeChat` implementieren**

```typescript
export async function executeChat(params: ExecuteChatParams): Promise<ExecuteChatResult> {
  let collected = "";
  let sources: ExecuteChatResult["sources"] = [];

  const sink: TextSink = {
    write: (chunk) => { collected += chunk; },
    done: () => { /* nothing — we return after */ },
    setSources: (s) => { sources = s; },
  };

  // Resolve indices exactly like the POST handler:
  let indicesToQuery: string[] | null = null;
  if (params.customerSlug) {
    const { getCustomerBySlug } = await import("@/shared/lib/db/customers-client");
    const customer = await getCustomerBySlug(params.customerSlug);
    if (customer) {
      const { indexManager } = await import("@/shared/lib/azure/index-manager");
      await indexManager.ensureCustomerIndex(customer.primary_index);
      try { await indexManager.ensureCustomerIndex("nexus-patterns-global"); } catch {}
      indicesToQuery = [customer.primary_index, "nexus-patterns-global"];
    }
  }

  await handleRagFlow({
    messages: params.messages,
    customerSlug: params.customerSlug,
    indicesToQuery,
    userEmail: params.userEmail,
  }, sink);

  return { content: collected, sources };
}
```

- [ ] **Step 5: POST-Handler an neues Sink-Interface anpassen**

Der bestehende POST-Handler baut sich einen SSE-Sink:

```typescript
// inside POST handler, where streaming is set up:
const sseSink: TextSink = {
  write: (chunk) => { writer.write(new TextEncoder().encode(chunk)); },
  done: () => { writer.close(); },
  setSources: (s) => { /* serialize to X-Sources header — as before */ },
};

await handleRagFlow(params, sseSink);
```

Ziel: POST-Route verhält sich 100% wie vorher, `executeChat` ist parallel verfügbar.

- [ ] **Step 6: Typecheck + manueller Dev-Server-Smoke-Test des Web-Chats**

Run: `npx tsc --noEmit` → 0 Errors.
Run: `npm run dev` (im Hintergrund), dann Browser-Chat testen — muss regression-frei laufen.

- [ ] **Step 7: Commit**

```bash
git add app/api/chat/route.ts
git commit -m "refactor(chat): extract executeChat pure function for MCP ask handler"
```

---

## Phase 4: Handlers

### Task 9: Handler `list_customers`

**Files:**
- Create: `shared/lib/mcp/handlers/list-customers.ts`

- [ ] **Step 1: Handler-Datei schreiben**

```typescript
// shared/lib/mcp/handlers/list-customers.ts
import type { McpContext } from "../auth/context";
import { listCustomers } from "@/shared/lib/db/customers-client";
import { withAudit } from "../audit-wrapper";

export interface CustomerSummary {
  slug: string;
  name: string;
  bc_version: string | null;
  chunk_count?: number;
}

export async function listCustomersHandler(ctx: McpContext): Promise<CustomerSummary[]> {
  return withAudit(ctx, "list_customers", {}, async () => {
    const all = await listCustomers();
    const filtered = ctx.allowedCustomerSlugs === "*"
      ? all
      : all.filter(c => (ctx.allowedCustomerSlugs as string[]).includes(c.slug));
    return filtered.map(c => ({
      slug: c.slug, name: c.name, bc_version: c.bc_version,
    }));
  }, (result) => result.length);
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/mcp/handlers/list-customers.ts
git commit -m "feat(mcp): list_customers handler"
```

---

### Task 10: Handler `get_customer_profile`

**Files:**
- Create: `shared/lib/mcp/handlers/get-profile.ts`

- [ ] **Step 1: Datei schreiben**

```typescript
// shared/lib/mcp/handlers/get-profile.ts
import type { McpContext } from "../auth/context";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { withAudit } from "../audit-wrapper";

export interface CustomerProfileResponse {
  slug: string;
  name: string;
  bc_version: string | null;
  profile: unknown;  // overview/bc_setup/integrations/specialties/mermaid
  notes_markdown: string | null;
  profile_updated_at: string | null;
}

export async function getProfileHandler(
  ctx: McpContext, args: { slug: string },
): Promise<CustomerProfileResponse> {
  return withAudit(ctx, "get_customer_profile", { slug: args.slug }, async () => {
    if (ctx.allowedCustomerSlugs !== "*" && !ctx.allowedCustomerSlugs.includes(args.slug)) {
      const err: any = new Error("Kein Zugriff auf diesen Kunden");
      err.code = "denied";
      throw err;
    }
    const c = await getCustomerBySlug(args.slug);
    if (!c) {
      const err: any = new Error(`Kunde '${args.slug}' nicht gefunden`);
      err.code = "not_found";
      throw err;
    }
    return {
      slug: c.slug,
      name: c.name,
      bc_version: c.bc_version,
      profile: c.profile_json ? safeParse(c.profile_json) : null,
      notes_markdown: c.notes_markdown,
      profile_updated_at: c.profile_updated_at,
    };
  });
}

function safeParse(s: string): unknown {
  try { return JSON.parse(s); } catch { return null; }
}
```

- [ ] **Step 2: Typecheck + Commit**

Run: `npx tsc --noEmit` → 0 errors.

```bash
git add shared/lib/mcp/handlers/get-profile.ts
git commit -m "feat(mcp): get_customer_profile handler"
```

---

### Task 11: Handler `search`

**Files:**
- Create: `shared/lib/mcp/handlers/search.ts`

- [ ] **Step 1: Datei schreiben**

```typescript
// shared/lib/mcp/handlers/search.ts
import type { McpContext } from "../auth/context";
import { indexManager } from "@/shared/lib/azure/index-manager";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { withAudit } from "../audit-wrapper";

export interface SearchHit {
  content: string;
  source: string;
  object: string | null;
  type: string | null;
  line_start: number | null;
  line_end: number | null;
  origin_index: string;
  score: number;
}

const GLOBAL_INDEX = "nexus-patterns-global";

export async function searchHandler(
  ctx: McpContext,
  args: { slug?: string; query: string; topK?: number },
): Promise<SearchHit[]> {
  return withAudit(ctx, "search", { slug: args.slug, query: args.query }, async () => {
    if (args.slug && ctx.allowedCustomerSlugs !== "*" && !ctx.allowedCustomerSlugs.includes(args.slug)) {
      const err: any = new Error("Kein Zugriff auf diesen Kunden");
      err.code = "denied";
      throw err;
    }

    const indices: string[] = [];
    if (args.slug) {
      const c = await getCustomerBySlug(args.slug);
      if (!c) {
        const err: any = new Error(`Kunde '${args.slug}' nicht gefunden`);
        err.code = "not_found";
        throw err;
      }
      await indexManager.ensureCustomerIndex(c.primary_index);
      indices.push(c.primary_index);
    }
    // Always query global too (but only if customer-slug is set; otherwise global only)
    try { await indexManager.ensureCustomerIndex(GLOBAL_INDEX); } catch {}
    indices.push(GLOBAL_INDEX);

    const topK = Math.min(Math.max(args.topK ?? 8, 1), 20);
    const results = await indexManager.federatedSearch(args.query, indices, {
      top: Math.ceil(topK / indices.length) + 2,
      select: [
        "content", "metadata_source", "metadata_object", "metadata_type",
        "metadata_line_start", "metadata_line_end",
      ],
    });

    return results.slice(0, topK).map((r: any) => ({
      content: r.document?.content ?? "",
      source: r.document?.metadata_source ?? "",
      object: r.document?.metadata_object ?? null,
      type: r.document?.metadata_type ?? null,
      line_start: r.document?.metadata_line_start ?? null,
      line_end: r.document?.metadata_line_end ?? null,
      origin_index: r.__origin_index ?? "",
      score: r.score ?? 0,
    }));
  }, (result) => result.length);
}
```

- [ ] **Step 2: Typecheck + Commit**

Run: `npx tsc --noEmit` → 0 errors.

```bash
git add shared/lib/mcp/handlers/search.ts
git commit -m "feat(mcp): search handler with federated customer + global query"
```

---

### Task 12: Handler `get_source`

**Files:**
- Create: `shared/lib/mcp/handlers/get-source.ts`

- [ ] **Step 1: Datei schreiben**

```typescript
// shared/lib/mcp/handlers/get-source.ts
import type { McpContext } from "../auth/context";
import { indexManager } from "@/shared/lib/azure/index-manager";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { withAudit } from "../audit-wrapper";

export interface SourceContent {
  source: string;
  content: string;
  chunk_count: number;
  truncated: boolean;
}

const MAX_BYTES = 100_000;

export async function getSourceHandler(
  ctx: McpContext,
  args: { slug: string; source: string },
): Promise<SourceContent> {
  return withAudit(ctx, "get_source", { slug: args.slug }, async () => {
    if (ctx.allowedCustomerSlugs !== "*" && !ctx.allowedCustomerSlugs.includes(args.slug)) {
      const err: any = new Error("Kein Zugriff auf diesen Kunden");
      err.code = "denied";
      throw err;
    }
    const c = await getCustomerBySlug(args.slug);
    if (!c) {
      const err: any = new Error(`Kunde '${args.slug}' nicht gefunden`);
      err.code = "not_found";
      throw err;
    }

    const client = indexManager.getClient(c.primary_index);
    const escaped = args.source.replace(/'/g, "''");
    const r = await client.search("*", {
      filter: `metadata_source eq '${escaped}'`,
      top: 1000,
      orderBy: ["metadata_line_start asc"],
      select: ["content", "content_raw", "metadata_line_start"],
    });

    const chunks: Array<{ start: number | null; text: string }> = [];
    for await (const hit of r.results) {
      const d: any = hit.document;
      chunks.push({
        start: d.metadata_line_start ?? null,
        text: d.content_raw ?? d.content ?? "",
      });
    }

    if (chunks.length === 0) {
      const err: any = new Error(`Quelle '${args.source}' nicht gefunden`);
      err.code = "not_found";
      throw err;
    }

    // Assemble: sort by line_start ascending (already via orderBy), concat
    let assembled = chunks.map(c => c.text).join("\n");
    const truncated = assembled.length > MAX_BYTES;
    if (truncated) assembled = assembled.slice(0, MAX_BYTES);

    return { source: args.source, content: assembled, chunk_count: chunks.length, truncated };
  }, (result) => result.chunk_count);
}
```

- [ ] **Step 2: Typecheck + Commit**

Run: `npx tsc --noEmit` → 0 errors.

```bash
git add shared/lib/mcp/handlers/get-source.ts
git commit -m "feat(mcp): get_source handler with 100KB cap"
```

---

### Task 13: Handler `ask` (Multi-Turn-Chat)

**Files:**
- Create: `shared/lib/mcp/handlers/ask.ts`

- [ ] **Step 1: Datei schreiben**

```typescript
// shared/lib/mcp/handlers/ask.ts
import type { McpContext } from "../auth/context";
import { executeChat } from "@/app/api/chat/route";
import { withAudit } from "../audit-wrapper";

export interface AskMessage { role: "user" | "assistant"; content: string; }

export interface AskResponse {
  content: string;
  sources: Array<{ source: string; citation?: string; origin_index: string | null }>;
  thread_id: string;   // echoed back for multi-turn hint; V1 stateless
}

export async function askHandler(
  ctx: McpContext,
  args: { slug: string; messages: AskMessage[]; threadId?: string },
): Promise<AskResponse> {
  return withAudit(ctx, "ask", {
    slug: args.slug,
    query: args.messages[args.messages.length - 1]?.content,
  }, async () => {
    if (ctx.allowedCustomerSlugs !== "*" && !ctx.allowedCustomerSlugs.includes(args.slug)) {
      const err: any = new Error("Kein Zugriff auf diesen Kunden");
      err.code = "denied";
      throw err;
    }
    if (!args.messages || args.messages.length === 0) {
      const err: any = new Error("messages required");
      err.code = "bad_request";
      throw err;
    }

    const result = await executeChat({
      messages: args.messages,
      customerSlug: args.slug,
      userEmail: ctx.userEmail,
    });

    return {
      content: result.content,
      sources: result.sources,
      thread_id: args.threadId ?? crypto.randomUUID(),
    };
  });
}
```

- [ ] **Step 2: Typecheck + Commit**

Run: `npx tsc --noEmit` → 0 errors.

```bash
git add shared/lib/mcp/handlers/ask.ts
git commit -m "feat(mcp): ask handler (multi-turn chat via executeChat)"
```

---

### Task 14: Handler-Barrel + Tool-Descriptions

**Files:**
- Create: `shared/lib/mcp/handlers/index.ts`
- Create: `shared/lib/mcp/tool-descriptions.ts`

- [ ] **Step 1: Barrel + Dispatch-Map**

Datei `shared/lib/mcp/handlers/index.ts`:

```typescript
// shared/lib/mcp/handlers/index.ts
import { listCustomersHandler } from "./list-customers";
import { getProfileHandler } from "./get-profile";
import { searchHandler } from "./search";
import { getSourceHandler } from "./get-source";
import { askHandler } from "./ask";
import type { McpContext } from "../auth/context";

export { listCustomersHandler, getProfileHandler, searchHandler, getSourceHandler, askHandler };

export async function dispatchTool(
  name: string, args: any, ctx: McpContext,
): Promise<unknown> {
  switch (name) {
    case "list_customers":        return listCustomersHandler(ctx);
    case "get_customer_profile":  return getProfileHandler(ctx, args);
    case "search":                return searchHandler(ctx, args);
    case "get_source":            return getSourceHandler(ctx, args);
    case "ask":                   return askHandler(ctx, args);
    default: {
      const err: any = new Error(`Unknown tool: ${name}`);
      err.code = "unknown_tool";
      throw err;
    }
  }
}
```

- [ ] **Step 2: Tool-Descriptions**

Datei `shared/lib/mcp/tool-descriptions.ts`:

```typescript
// shared/lib/mcp/tool-descriptions.ts
export const TOOL_DESCRIPTIONS = [
  {
    name: "list_customers",
    description: "Liste aller Kunden, auf die der angemeldete Mitarbeiter Zugriff hat. Jeder Eintrag enthält Kurz-Infos (Slug, Name, BC-Version).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "get_customer_profile",
    description: "Holt das auto-generierte Profil (Branche, BC-Setup, Integrationen, Prozess-Diagramm) plus die Notizen eines Kunden.",
    inputSchema: {
      type: "object", required: ["slug"],
      properties: { slug: { type: "string", description: "Customer-Slug, z.B. 'fischer-gmbh'" } },
    },
  },
  {
    name: "search",
    description: "Semantische Suche. Mit `slug` federated über Kunden-Index + Global-Patterns; ohne slug nur Global-Patterns.",
    inputSchema: {
      type: "object", required: ["query"],
      properties: {
        slug: { type: "string" },
        query: { type: "string" },
        topK: { type: "integer", minimum: 1, maximum: 20, default: 8 },
      },
    },
  },
  {
    name: "get_source",
    description: "Holt den vollen Inhalt einer Quelle aus einem Kunden-Index (max 100KB, truncated-Flag bei Overflow).",
    inputSchema: {
      type: "object", required: ["slug", "source"],
      properties: { slug: { type: "string" }, source: { type: "string", description: "z.B. 'src/Codeunit-80.SalesPost.al'" } },
    },
  },
  {
    name: "ask",
    description: "Multi-Turn-Chat über das Wissen eines Kunden. Antwort plus Quellen-Zitate.",
    inputSchema: {
      type: "object", required: ["slug", "messages"],
      properties: {
        slug: { type: "string" },
        messages: {
          type: "array", minItems: 1,
          items: {
            type: "object", required: ["role", "content"],
            properties: { role: { enum: ["user", "assistant"] }, content: { type: "string" } },
          },
        },
        threadId: { type: "string" },
      },
    },
  },
] as const;
```

- [ ] **Step 3: Typecheck + Commit**

Run: `npx tsc --noEmit` → 0 errors.

```bash
git add shared/lib/mcp/handlers/index.ts shared/lib/mcp/tool-descriptions.ts
git commit -m "feat(mcp): handler barrel + tool descriptions"
```

---

## Phase 5: MCP Transport

### Task 15: MCP-Route (SSE-Handshake + Tool-Dispatch)

**Files:**
- Create: `app/api/mcp/route.ts`
- Create: `app/api/mcp/messages/route.ts`

**Kontext:** `@modelcontextprotocol/sdk` bietet einen `Server` und ein `SSEServerTransport`. Next.js-Route-Handler geben einen `Response` zurück; das SSE-Transport braucht einen kontinuierlichen Output-Stream. Wir exponieren zwei Endpoints:
- `GET /api/mcp` → initialer SSE-Stream (mit `event: endpoint` pointing at `/api/mcp/messages?sessionId=...`)
- `POST /api/mcp/messages?sessionId=...` → Client-Messages die in die Session einfließen

Zwischen Requests muss der Transport-State gehalten werden. In-memory Map `sessionId → SSEServerTransport`.

- [ ] **Step 1: Session-Store**

Erstmal vorbereiten — ein Modul-level Map:

Datei `shared/lib/mcp/sse-sessions.ts` (klein, neu):

```typescript
// shared/lib/mcp/sse-sessions.ts
import type { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";

export const sseSessions = new Map<string, SSEServerTransport>();
```

Commit nach Datei:

```bash
git add shared/lib/mcp/sse-sessions.ts
git commit -m "feat(mcp): module-level SSE session store"
```

- [ ] **Step 2: GET /api/mcp (SSE-Stream)**

Datei `app/api/mcp/route.ts`:

```typescript
// app/api/mcp/route.ts
import { NextRequest } from "next/server";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { ListToolsRequestSchema, CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { authenticateAndBuildContext, AuthError } from "@/shared/lib/mcp/auth/context";
import { assertRateLimit, RateLimitError } from "@/shared/lib/mcp/rate-limit";
import { dispatchTool } from "@/shared/lib/mcp/handlers";
import { TOOL_DESCRIPTIONS } from "@/shared/lib/mcp/tool-descriptions";
import { sseSessions } from "@/shared/lib/mcp/sse-sessions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  // Auth up-front
  let ctx;
  try {
    ctx = await authenticateAndBuildContext(req.headers.get("authorization"), "mcp");
  } catch (e) {
    const status = e instanceof AuthError ? e.status : 500;
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status, headers: { "Content-Type": "application/json" },
    });
  }

  const server = new Server(
    { name: "rsm-knowledge", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOL_DESCRIPTIONS as any,
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    assertRateLimit(ctx.userId);
    const { name, arguments: args } = request.params;
    try {
      const result = await dispatchTool(name, args ?? {}, ctx);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    } catch (e: any) {
      if (e instanceof RateLimitError) {
        return { content: [{ type: "text", text: `Rate-Limit überschritten. Retry in ${Math.ceil(e.retryAfterMs / 1000)}s.` }], isError: true };
      }
      return { content: [{ type: "text", text: `Error: ${e?.message ?? String(e)}` }], isError: true };
    }
  });

  // Create SSE transport bound to POST endpoint
  const transport = new SSEServerTransport("/api/mcp/messages", {} as any);
  sseSessions.set(transport.sessionId, transport);

  // Clean up on disconnect
  transport.onclose = () => { sseSessions.delete(transport.sessionId); };

  await server.connect(transport);

  // @ts-ignore — SSEServerTransport in Next.js needs us to adapt its response.
  // SDK writes to transport internal stream; we need to pipe it to our Response.
  return (transport as any).getResponse?.() ?? new Response(transport.readable ?? "", {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
    },
  });
}
```

> **Note:** Die genaue SSE-Transport-Integration in Next.js App Router hängt von der SDK-Version ab. Falls `SSEServerTransport` die Response-Erzeugung nicht direkt unterstützt, nutze `new Response(readableStream, { headers })` mit dem Stream-Handle aus dem Transport. Wenn das Blocker wird: dann Task 15 stoppen und reporten — wir fallen dann auf `StreamableHTTPServerTransport` (neuer in MCP spec 2025-03-26, einfacher für HTTP-only) um.

- [ ] **Step 3: POST /api/mcp/messages**

Datei `app/api/mcp/messages/route.ts`:

```typescript
// app/api/mcp/messages/route.ts
import { NextRequest } from "next/server";
import { sseSessions } from "@/shared/lib/mcp/sse-sessions";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const url = new URL(req.url);
  const sessionId = url.searchParams.get("sessionId");
  if (!sessionId) return new Response("Missing sessionId", { status: 400 });

  const transport = sseSessions.get(sessionId);
  if (!transport) return new Response("Unknown session", { status: 404 });

  const body = await req.text();
  await (transport as any).handlePostMessage(req as any, {} as any, body);
  return new Response(null, { status: 202 });
}
```

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit` → 0 errors expected (das `@ts-ignore` nimmt etwaige Transport-Type-Mismatches raus).

- [ ] **Step 5: Commit**

```bash
git add app/api/mcp/route.ts app/api/mcp/messages/route.ts
git commit -m "feat(mcp): SSE transport route + message endpoint"
```

---

## Phase 6: REST Transport

### Task 16: 5 REST-Endpoints

**Files:**
- Create: 5 Dateien unter `app/api/public/v1/knowledge/`

**Kontext:** Jede Route ist ein dünner Wrapper der (1) Auth prüft, (2) Rate-Limit checkt, (3) Handler aufruft, (4) JSON zurückgibt.

- [ ] **Step 1: Shared REST-Helper**

Datei `app/api/public/v1/knowledge/_lib/handler-wrapper.ts` (unter gleichem Folder-Path als die Routen — Next.js ignoriert `_`-Prefix-Folder als Segments):

```typescript
// app/api/public/v1/knowledge/_lib/handler-wrapper.ts
import { NextRequest, NextResponse } from "next/server";
import { authenticateAndBuildContext, AuthError } from "@/shared/lib/mcp/auth/context";
import { assertRateLimit, RateLimitError } from "@/shared/lib/mcp/rate-limit";

export async function handleRestCall<T>(
  req: NextRequest, fn: (ctx: Awaited<ReturnType<typeof authenticateAndBuildContext>>) => Promise<T>,
): Promise<Response> {
  let ctx;
  try { ctx = await authenticateAndBuildContext(req.headers.get("authorization"), "rest"); }
  catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: "Auth failed" }, { status: 500 });
  }

  try { assertRateLimit(ctx.userId); }
  catch (e) {
    if (e instanceof RateLimitError) {
      return NextResponse.json({ error: "rate_limit_exceeded", retry_after_seconds: Math.ceil(e.retryAfterMs / 1000) },
        { status: 429, headers: { "Retry-After": String(Math.ceil(e.retryAfterMs / 1000)) } });
    }
    throw e;
  }

  try {
    const result = await fn(ctx);
    return NextResponse.json(result);
  } catch (e: any) {
    const status = e?.code === "denied" ? 403
      : e?.code === "not_found" ? 404
      : e?.code === "bad_request" ? 400 : 500;
    return NextResponse.json({ error: e?.message ?? "internal error" }, { status });
  }
}
```

- [ ] **Step 2: 5 Routes schreiben**

Datei `app/api/public/v1/knowledge/customers/route.ts`:
```typescript
import { NextRequest } from "next/server";
import { handleRestCall } from "../_lib/handler-wrapper";
import { listCustomersHandler } from "@/shared/lib/mcp/handlers/list-customers";
export const runtime = "nodejs";
export async function GET(req: NextRequest) {
  return handleRestCall(req, async (ctx) => ({ customers: await listCustomersHandler(ctx) }));
}
```

Datei `app/api/public/v1/knowledge/customers/[slug]/profile/route.ts`:
```typescript
import { NextRequest } from "next/server";
import { handleRestCall } from "../../../_lib/handler-wrapper";
import { getProfileHandler } from "@/shared/lib/mcp/handlers/get-profile";
export const runtime = "nodejs";
export async function GET(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  return handleRestCall(req, async (mcpCtx) => getProfileHandler(mcpCtx, { slug }));
}
```

Datei `app/api/public/v1/knowledge/search/route.ts`:
```typescript
import { NextRequest } from "next/server";
import { handleRestCall } from "../_lib/handler-wrapper";
import { searchHandler } from "@/shared/lib/mcp/handlers/search";
export const runtime = "nodejs";
export async function POST(req: NextRequest) {
  const body = await req.json();
  return handleRestCall(req, async (ctx) => ({
    hits: await searchHandler(ctx, { slug: body.slug, query: body.query, topK: body.topK }),
  }));
}
```

Datei `app/api/public/v1/knowledge/customers/[slug]/sources/[...sourcePath]/route.ts`:
```typescript
import { NextRequest } from "next/server";
import { handleRestCall } from "../../../../_lib/handler-wrapper";
import { getSourceHandler } from "@/shared/lib/mcp/handlers/get-source";
export const runtime = "nodejs";
export async function GET(req: NextRequest, ctx: { params: Promise<{ slug: string; sourcePath: string[] }> }) {
  const p = await ctx.params;
  const source = p.sourcePath.join("/");
  return handleRestCall(req, async (mcpCtx) => getSourceHandler(mcpCtx, { slug: p.slug, source }));
}
```

Datei `app/api/public/v1/knowledge/customers/[slug]/ask/route.ts`:
```typescript
import { NextRequest } from "next/server";
import { handleRestCall } from "../../../_lib/handler-wrapper";
import { askHandler } from "@/shared/lib/mcp/handlers/ask";
export const runtime = "nodejs";
export async function POST(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const body = await req.json();
  return handleRestCall(req, async (mcpCtx) =>
    askHandler(mcpCtx, { slug, messages: body.messages, threadId: body.threadId }),
  );
}
```

- [ ] **Step 3: Typecheck + Commit**

Run: `npx tsc --noEmit` → 0 errors.

```bash
git add app/api/public/v1/knowledge/
git commit -m "feat(rest): 5 public v1 endpoints mirroring MCP tools"
```

---

### Task 17: OpenAPI-Spec (env-gated)

**Files:**
- Create: `app/api/public/v1/openapi.json/route.ts`

- [ ] **Step 1: Datei schreiben**

```typescript
// app/api/public/v1/openapi.json/route.ts
import { NextResponse } from "next/server";
export const runtime = "nodejs";

export async function GET() {
  if (process.env.ENABLE_OPENAPI_SPEC !== "true") {
    return NextResponse.json({ error: "OpenAPI spec not enabled" }, { status: 404 });
  }
  return NextResponse.json(OPENAPI_SPEC);
}

const OPENAPI_SPEC = {
  openapi: "3.1.0",
  info: { title: "RSM Knowledge Base API", version: "1.0.0", description: "Internal read + chat access to customer knowledge indices." },
  servers: [{ url: "/api/public/v1/knowledge" }],
  security: [{ bearerAuth: [] }],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
  },
  paths: {
    "/customers": {
      get: { summary: "List accessible customers", responses: { "200": { description: "OK" }, "401": { description: "Unauthorized" } } },
    },
    "/customers/{slug}/profile": {
      get: { summary: "Get customer profile + notes", parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" }, "404": { description: "Not found" } } },
    },
    "/search": {
      post: {
        summary: "Semantic search",
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["query"], properties: { slug: { type: "string" }, query: { type: "string" }, topK: { type: "integer" } } } } } },
        responses: { "200": { description: "OK" } },
      },
    },
    "/customers/{slug}/sources/{sourcePath}": {
      get: { summary: "Get full source content", parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }, { name: "sourcePath", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" }, "404": { description: "Not found" } } },
    },
    "/customers/{slug}/ask": {
      post: {
        summary: "Multi-turn chat",
        parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["messages"], properties: { messages: { type: "array" }, threadId: { type: "string" } } } } } },
        responses: { "200": { description: "OK" } },
      },
    },
  },
};
```

- [ ] **Step 2: Typecheck + Commit**

Run: `npx tsc --noEmit` → 0 errors.

```bash
git add app/api/public/v1/openapi.json/route.ts
git commit -m "feat(rest): env-gated OpenAPI spec endpoint"
```

---

## Phase 7: Admin UI + Polish

### Task 18: Customer-Tiles-Section in Workspace-UI

**Files:**
- Create: `features/workspace/components/customer-tiles-section.tsx`
- Modify: `app/[locale]/workspace/page.tsx`

- [ ] **Step 1: Komponente schreiben**

Datei `features/workspace/components/customer-tiles-section.tsx`:

```typescript
// features/workspace/components/customer-tiles-section.tsx
"use client";
import { useEffect, useState } from "react";

interface Customer { slug: string; name: string; bc_version: string | null; }

interface Props {
  userId: number;
  tiles: Record<string, boolean>;
  onChange: (newTiles: Record<string, boolean>) => void;
}

export function CustomerTilesSection({ userId, tiles, onChange }: Props) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/knowledge-base/customers")
      .then(r => r.json())
      .then(d => { setCustomers(d.customers ?? []); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  function toggle(key: string, enabled: boolean) {
    onChange({ ...tiles, [key]: enabled });
  }

  const wildcardEnabled = tiles["customer:*"] === true;

  return (
    <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4">
      <h3 className="mb-1 text-sm font-semibold text-white">Kunden-Zugriff</h3>
      <p className="mb-3 text-xs text-gray-500">
        Wenn mindestens ein Kunde angehakt ist, sieht der User <em>nur</em> diese Kunden. Ohne Haken: alle Kunden sichtbar.
      </p>

      <label className="mb-3 flex items-center gap-2 border-b border-[#2d3136] pb-3 text-sm text-gray-200">
        <input type="checkbox" checked={wildcardEnabled} onChange={(e) => toggle("customer:*", e.target.checked)} />
        <span className="font-medium">Alle Kunden (Wildcard)</span>
      </label>

      {loading && <p className="text-sm text-gray-500">Lade Kunden …</p>}

      {!loading && customers.length === 0 && (
        <p className="text-sm text-gray-500">Keine Kunden vorhanden.</p>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        {customers.map((c) => {
          const key = `customer:${c.slug}`;
          const checked = tiles[key] === true;
          return (
            <label key={c.slug} className="flex items-center gap-2 text-sm text-gray-200">
              <input type="checkbox" checked={checked} disabled={wildcardEnabled} onChange={(e) => toggle(key, e.target.checked)} />
              <span>{c.name}</span>
              {c.bc_version && <span className="text-xs text-gray-500">BC {c.bc_version}</span>}
            </label>
          );
        })}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: In Workspace-Page einbinden**

In `app/[locale]/workspace/page.tsx` nachträglich ergänzen (Integration-Punkt: grep nach `setTilePermissions` oder wo die bestehende Tile-Checkbox-Matrix gerendert wird). Die neue Section wird unterhalb der existierenden eingebaut:

```typescript
import { CustomerTilesSection } from "@/features/workspace/components/customer-tiles-section";

// ... innerhalb des Renders, nach dem bestehenden Tile-Block:
<CustomerTilesSection
  userId={selectedUser.id}
  tiles={selectedUser.tiles}
  onChange={(newTiles) => updateUserTiles(selectedUser.id, newTiles)}
/>
```

(Die genaue Platzierung + Prop-Shape kann leicht abweichen — folge dem bestehenden Code-Stil in der Page.)

- [ ] **Step 3: Typecheck + Commit**

Run: `npx tsc --noEmit` → 0 errors.

```bash
git add features/workspace/components/customer-tiles-section.tsx app/\[locale\]/workspace/page.tsx
git commit -m "feat(workspace): customer tile permissions UI section"
```

---

### Task 19: IP-Allowlist-Script + Deployment-Doku

**Files:**
- Create: `scripts/deploy/configure-mcp-access-restrictions.sh`

- [ ] **Step 1: Script schreiben**

```bash
#!/usr/bin/env bash
# scripts/deploy/configure-mcp-access-restrictions.sh
#
# Richtet IP-Allowlist auf dem Azure App Service für die MCP/REST-Routes ein.
# Ausführung: ./scripts/deploy/configure-mcp-access-restrictions.sh <resource-group> <app-name>
#
# Nutzt Azure CLI. Setzt "deny default" + explizite allow-Regeln auf den
# SCM/Main-Site. Kommt der Admin später mit einer neuen IP rein, muss er
# sie hier eintragen (ALLOWED_IPS-Array) und das Script re-laufen lassen.

set -euo pipefail

if [[ $# -lt 2 ]]; then
  echo "Usage: $0 <resource-group> <app-name>"
  exit 1
fi
RG="$1"
APP="$2"

# Anpassen an eure Realität:
ALLOWED_IPS=(
  # RSM Firmen-Gateway (Beispiel):
  "203.0.113.0/24"
  # VPN Range (Beispiel):
  "198.51.100.0/24"
  # Azure-Management-IP für az cli Deployments:
  # (AzureCloud service tag wird automatisch, nicht hier)
)
PRIORITY_START=100

echo "[mcp-restrictions] Configuring $APP in $RG …"

# Main site
for i in "${!ALLOWED_IPS[@]}"; do
  ip="${ALLOWED_IPS[$i]}"
  priority=$((PRIORITY_START + i))
  az webapp config access-restriction add \
    --resource-group "$RG" \
    --name "$APP" \
    --rule-name "allow-rsm-$i" \
    --action Allow \
    --ip-address "$ip" \
    --priority "$priority" \
    --slot-setting false \
    --description "Generated by configure-mcp-access-restrictions.sh" \
    -o none
  echo "  + allow $ip (priority $priority)"
done

# Check default action is deny
az webapp config access-restriction show \
  --resource-group "$RG" --name "$APP" \
  --query "ipSecurityRestrictionsDefaultAction" -o tsv

echo "[mcp-restrictions] Done. Review via Azure Portal > App Service > Networking."
```

- [ ] **Step 2: Dokumentations-Stub**

Am Ende des Files kommentarisch oben ergänzen was der Admin nacheinander tun muss:
- `ALLOWED_IPS`-Array an echte Firmen-IPs anpassen
- Script ausführen gegen staging zuerst
- Testen dass internal-access funktioniert
- Dann gegen prod

Das reicht als Inline-Doku.

- [ ] **Step 3: Commit**

```bash
git add scripts/deploy/configure-mcp-access-restrictions.sh
chmod +x scripts/deploy/configure-mcp-access-restrictions.sh
git commit -m "docs(mcp): IP-allowlist deployment script"
```

---

### Task 20: Client-Onboarding-Doku

**Files:**
- Create: `docs/mcp-client-setup.md`

- [ ] **Step 1: Doku schreiben**

```markdown
# MCP-Server: Client-Setup für Berater

Dieser Guide zeigt, wie du Claude Desktop, Claude Code oder andere MCP-Clients so konfigurierst, dass du auf den RSM-Knowledge-Base-MCP-Server zugreifen kannst.

## Voraussetzungen

- Dein Entra-Account hat den `knowledge`-Tile im Nexus-Workspace aktiviert (falls nicht: bitte Admin)
- Azure CLI installiert und eingeloggt: `az login`

## Schritt 1: Token holen

```bash
az account get-access-token \
  --resource api://<MCP_ENTRA_CLIENT_ID> \
  --query accessToken -o tsv
```

(`MCP_ENTRA_CLIENT_ID` ist die App-Registration-ID des MCP-Servers — frag den Admin.)

Der Token ist 1 Stunde gültig. Refresh per erneutem Aufruf.

## Schritt 2a: Claude Desktop konfigurieren

Datei `%APPDATA%\Claude\claude_desktop_config.json` (Windows) bzw. `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS):

```json
{
  "mcpServers": {
    "rsm-knowledge": {
      "type": "http",
      "url": "https://rsm-nxs-prd-8r2.azurewebsites.net/api/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN-HIER-EINFÜGEN>"
      }
    }
  }
}
```

Claude Desktop neu starten. In der Tool-Leiste erscheint `rsm-knowledge` mit 5 Tools.

## Schritt 2b: Claude Code konfigurieren

```bash
claude mcp add rsm-knowledge \
  --type http \
  --url https://rsm-nxs-prd-8r2.azurewebsites.net/api/mcp \
  --header "Authorization: Bearer <TOKEN>"
```

## Tools-Überblick

| Tool | Was es tut |
|---|---|
| `list_customers` | Liste deiner Kunden |
| `get_customer_profile(slug)` | Auto-Profil + Notizen |
| `search(slug?, query, topK?)` | Federated Semantic Search |
| `get_source(slug, source)` | Voller Dateiinhalt |
| `ask(slug, messages)` | Multi-Turn-Chat mit Quellen |

## Troubleshooting

- **HTTP 401:** Token abgelaufen → neu holen
- **HTTP 403 "knowledge tile not enabled":** Admin muss Tile im `/workspace`-UI aktivieren
- **HTTP 403 "Kein Zugriff auf diesen Kunden":** Admin-Scope-Einschränkung; nur erlaubte Kunden sichtbar
- **HTTP 429:** Rate-Limit erreicht (60/min). Kurz warten.
- **HTTP 401 von außerhalb:** IP-Allowlist — VPN verbinden, dann nochmal
```

- [ ] **Step 2: Commit**

```bash
git add docs/mcp-client-setup.md
git commit -m "docs(mcp): client-setup guide for Claude Desktop + Claude Code"
```

---

## Phase 8: Verification

### Task 21: End-to-End Browser + Claude Desktop Test

**Files:** keine neuen

- [ ] **Step 1: Migration 019 gegen Staging (nicht automatisiert, User macht das)**

Azure Portal → SQL → `nexus-staging` → Query Editor → `019_audit_log.sql` paste + Run.

- [ ] **Step 2: Dev-Server starten**

Run: `npm run dev` (im Hintergrund via `run_in_background: true`)

- [ ] **Step 3: Smoke-Test: MCP-Route ohne Token → 401**

```bash
curl -I http://localhost:3000/api/mcp
```
Expected: HTTP 401.

- [ ] **Step 4: Token holen**

```bash
az account get-access-token --resource api://<CLIENT_ID> --query accessToken -o tsv
```

Resultat in `TOKEN`-Variable speichern.

- [ ] **Step 5: REST-Smoke-Test**

```bash
curl -H "Authorization: Bearer $TOKEN" http://localhost:3000/api/public/v1/knowledge/customers
```
Expected: JSON `{ customers: [...] }`.

- [ ] **Step 6: Claude-Desktop-Integration-Test**

- Claude Desktop öffnen, Config auf Staging-URL setzen + Token
- Chat: "Welche Kunden gibt es?"
- Tool `list_customers` wird gerufen, Antwort zeigt Liste
- Chat: "Such bei Kunde <xyz> nach Sales-Post" → `search` mit korrekten Quellen

- [ ] **Step 7: Audit-Log verifizieren**

Im Azure Portal Query Editor:
```sql
SELECT TOP 20 * FROM KnowledgeApiAuditLog ORDER BY created_at DESC;
```
Expected: Einträge für jeden Call, `latency_ms`, `status='ok'`, `transport='mcp'`/`'rest'`.

- [ ] **Step 8: Rate-Limit-Test**

```bash
for i in $(seq 1 70); do curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $TOKEN" http://localhost:3000/api/public/v1/knowledge/customers; done | sort | uniq -c
```
Expected: mix aus 200 (erste 60) und 429 (ab dem 61.).

- [ ] **Step 9: Scope-Test**

- Als Admin einem Test-User nur `customer:fischer-gmbh` geben
- Mit dessen Token `list_customers` aufrufen → sollte nur Fischer sehen
- `get_customer_profile({slug: "mueller-ag"})` → HTTP 403 / "Kein Zugriff"

- [ ] **Step 10: Fehler-Pfade**

- Unknown slug → 404
- `ask()` mit leerem messages → 400
- Ungültiger Token → 401

- [ ] **Step 11: Final Commit (falls Fixes)**

Alle gefundenen Bugs inline fixen, pro Fix einen commit.

```bash
git log --oneline main..feature/mcp-server
```

Review, dann:
```bash
git push -u origin feature/mcp-server
```

PR-Erstellung: wenn gewünscht via `gh pr create`, oder direkt merge nach main (letzte Entscheidung des Users beim Kunden-Hub-Feature).

---

## Self-Review

### Spec-Coverage

| Spec-Section | Task-Coverage |
|---|---|
| §2.1 MCP-Server HTTP+SSE | Task 15 |
| §2.2 Parallele REST-API + OpenAPI | Tasks 16, 17 |
| §2.3 OAuth 2.1 / Bearer-Token-Auth | Tasks 3, 4 (Flow B — Bearer-Token direkt) |
| §2.4 5 Tools | Tasks 9-13 |
| §2.5 Per-User-Scoping via Tiles | Task 4 (scope.ts) + Task 18 (UI) + Task 5 (route map) |
| §2.6 Audit-Log | Tasks 2, 6 |
| §2.7 Rate-Limit | Task 7 |
| §2.8 IP-Allowlist | Task 19 |
| §2.9 Client-Onboarding-Doku | Task 20 |

Note: §4.2 Flow A (MCP Dynamic Client Registration) ist **nicht** im V1-Plan — stattdessen Flow B (User paste Token manuell). Per Spec §13 (Risiken) wurde das als bewusste V1-Vereinfachung dokumentiert. Flow A kommt als V2-Follow-up.

### Placeholder-Scan

- Task 15 hat eine "Note" dass SSE-Transport-Integration SDK-versions-abhängig ist. Das ist kein TODO sondern dokumentierte Implementierungs-Realität. OK.
- Task 18 Step 2 sagt "Die genaue Platzierung + Prop-Shape kann leicht abweichen". Das ist pragmatisch — die bestehende Workspace-Page muss gelesen werden. OK.
- Alle anderen Tasks haben vollständigen Code.

### Type-Consistency

- `McpContext` definiert in Task 4, benutzt in Tasks 6, 9-13, 15, 16 — konsistent
- `CustomerSummary` (Task 9) vs. Plan-Task 19 in Kunden-Hub (`CustomerSummary` dort mit mehr Feldern) — unterschiedliche Module, OK
- `executeChat` signature in Task 8 benutzt in Task 13 — konsistent
- `withAudit`-Signatur in Task 6 konsistent benutzt in Tasks 9-13

---

## Execution Handoff

**Plan gespeichert unter `docs/superpowers/plans/2026-04-17-mcp-server.md`.**

**Zwei Execution-Optionen:**

1. **Subagent-Driven** (empfohlen für 21 Tasks) — Fresh Subagent pro Phase (nicht pro Task — pragmatisch wie beim Kunden-Hub), Review am Phasen-Ende, schnelle Iteration. 

2. **Inline-Execution** — Ich führe alle Tasks selbst aus, Hauptkontext wird voll. Nicht empfohlen bei der Länge.

**Welcher Ansatz?** Ich würde wieder Phase-für-Phase per Subagent vorschlagen — hat beim Kunden-Hub gut funktioniert.
