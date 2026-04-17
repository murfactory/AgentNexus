# Knowledge Base MCP-Server — Design Spec (V1)

**Status:** Draft → pending User-Review
**Datum:** 2026-04-17
**Branch:** `feature/mcp-server`
**Author:** Claude + Jonas

---

## 1. Kontext und Motivation

Die Knowledge Base (Kunden-Indices + `nexus-patterns-global`) ist aktuell nur über das eigene Web-UI erreichbar. Berater arbeiten aber in Claude Desktop, Claude Code, Copilot, Teams, VS Code, Outlook. Ziel: **die Indices von überall abrufbar** machen — ohne pro Tool einen eigenen Connector zu schreiben.

### Threat-Landschaft und Design-Constraints

Der User hat explizit "sensible Daten" als Constraint gesetzt:
- **Kein Zugriff von außerhalb der Firma** — niemand, der nicht RSM-Mitarbeiter ist
- **Kein neuer LLM-Vendor** — wir routen nur über bereits akzeptierte Vendoren (Anthropic/Z.ai via bestehende Chat-API, MS Azure OpenAI), aber nicht über OpenAI-direkt, da das ein neuer Datenprozessor wäre
- **Spätere per-User-Kundenscope-Einschränkung vorgesehen** — heute sehen alle Berater alle Kunden, V1 muss dafür aber Fundament haben

### Nord-Stern für V1
> Ein RSM-Mitarbeiter öffnet Claude Desktop oder Claude Code, loggt sich mit seinem Entra-Konto ein, und hat sofort eine Tool-Palette zur Verfügung die Kunden-Wissen, -Profile und -Chat liefert. Kein Leak an Dritte, jede Query auditiert, Missbrauch rate-limited.

---

## 2. Scope

### In-Scope (V1)

1. **Remote-MCP-Server** unter `/api/mcp` — HTTP + SSE Transport (MCP spec 2025-06-18)
2. **Parallele REST-API** unter `/api/public/v1/*` mit OpenAPI-Spec — dieselben Operationen, aber für spätere Teams-Bot-Nutzung (V2) und für potentielle MS-Copilot-Integration; **NICHT öffentlich beworben** in V1 (d.h. kein "GPT-Action"-Marketplace etc.)
3. **Auth:** OAuth 2.1 Authorization Code + PKCE gegen Entra ID (reused: bestehende `NextAuth`-Konfiguration mit Entra-Provider)
4. **Tools** (5 Stück):
   - `list_customers()` — alle Kunden im Scope des Users
   - `get_customer_profile(slug)` — Kunden-Details + auto-generiertes Profil + Notizen
   - `search(slug?, query, topK?)` — federated Semantic Search über Kunden-Index + Global-Patterns
   - `get_source(slug, source_path)` — kompletter Inhalt einer Quelle (File), max 100KB
   - `ask(slug, messages, threadId?)` — Multi-Turn-Chat (reused `/api/chat`-Backend) mit Quellenangaben
5. **Per-User-Scoping-Foundation:** neue Tabelle `CustomerAccess(user_id, customer_slug, role)` + Default-Regel "wenn keine Zeile für User → er sieht alle Kunden". V1 lässt die Tabelle leer (alle sehen alles), aber alle Such-Code-Pfade gehen bereits durch die Scope-Funktion
6. **Audit-Log:** neue Tabelle `KnowledgeApiAuditLog` — jede MCP-/REST-Query mit (user_id, email, tool_name, customer_slug, query_hash, result_count, latency_ms, timestamp)
7. **Rate-Limit:** In-Memory Leaky-Bucket, default 60 Requests/Minute pro User. Mit Env-Var overridbar. Bei Überschreitung: HTTP 429 mit `Retry-After`-Header
8. **IP-Allowlist (Azure App Service):** Scripting + Dokumentation wie Firmen-IPs + VPN-Range eingetragen werden. Als optional-deployable Step (nicht hart erzwungen in V1-Code, aber empfohlen in Deployment-Anleitung)
9. **Client-Onboarding-Doku:** wie Claude Desktop konfiguriert wird (`.claude/mcp.json`), wie Claude Code den Server nutzt, wie der Token-Flow aussieht

### Out-of-Scope (V1, kommt später)

- **OpenAPI-Spec öffentlich erreichbar / ChatGPT-Actions-Integration** — gezielt nein, weil OpenAI neuer Datenprozessor wäre
- **Teams-Bot** — eigenes Feature V2. Das REST-API-Fundament (Punkt 2 oben) wird dort wiederverwendet
- **MS-Copilot-Extension / Declarative-Agent** — V3, braucht erst Teams-Bot als Referenzimplementierung
- **Per-Tool-Granular-Scopes** (z.B. "nur lesen" vs "lesen+chat") — V1 alle Tools oder gar nicht, per-User-Bool via `CustomerAccess`-Tabelle. Granulare Scopes später
- **Outlook-Add-In / VS-Code-Extension** — separate Features, nutzen eigene Protokolle
- **Redis-basiertes Distributed-Rate-Limit** — V1 in-memory reicht, weil App Service erstmal mit 1-2 Instanzen läuft
- **Full-Text-Audit-Log mit Query-Content** — V1 nur Hash + Metadaten; kompletter Query-Text sammeln = DSGVO-relevant, separates Compliance-Feature
- **Tool-Calling mit Streaming-Responses** — MCP SDK unterstützt das, aber V1 liefert komplette Responses (einfacher zu implementieren und zu testen)

---

## 3. Architektur

### 3.1 Schichtenbild

```
┌─ Claude Desktop ─┐   ┌─ Claude Code ─┐   ┌─ (V2) Teams-Bot ─┐
│  MCP Client      │   │  MCP Client   │   │  REST Client     │
└────────┬─────────┘   └───────┬───────┘   └─────────┬────────┘
         │                     │                     │
         │ HTTPS + OAuth 2.1   │                     │
         └─────┬───────────────┴─────────────────────┘
               │
    ┌──────────▼───────────────────────────────────────┐
    │  /api/mcp  (SSE + HTTP)    /api/public/v1/*      │
    │  ──────────────────────    ──────────────────── │
    │  @modelcontextprotocol/sdk  Plain Next.js routes │
    └────┬──────────────────────────────────┬──────────┘
         │                                  │
         └────────► shared/lib/mcp/* ◄──────┘  (gemeinsamer
                    Tool-Implementations        Handler-Layer)
                    │
    ┌───────────────▼──────────────────────────────┐
    │  Auth Middleware (Entra OAuth 2.1)           │
    │  Rate Limiter (60/min/user)                  │
    │  CustomerAccess Guard                        │
    │  Audit Logger                                │
    └───────────────┬──────────────────────────────┘
                    │
    ┌───────────────▼───────────────────────────────┐
    │  Existing Services:                            │
    │  - customers-client.ts  (Customers + Profile)  │
    │  - indexManager (Azure AI Search)              │
    │  - /api/chat-Handler  (als Funktion refactored)│
    └────────────────────────────────────────────────┘
```

### 3.2 Shared Handler-Layer

Um MCP und REST parallel sauber zu halten: jede Tool-Operation wird als pure TypeScript-Funktion in `shared/lib/mcp/handlers/*.ts` implementiert. Beide Transport-Schichten (MCP-SDK-Server und REST-Routes) rufen dieselben Handler auf.

```
shared/lib/mcp/handlers/list-customers.ts    → listCustomersHandler(ctx)
shared/lib/mcp/handlers/get-profile.ts       → getProfileHandler(ctx, { slug })
shared/lib/mcp/handlers/search.ts            → searchHandler(ctx, { slug?, query, topK })
shared/lib/mcp/handlers/get-source.ts        → getSourceHandler(ctx, { slug, source })
shared/lib/mcp/handlers/ask.ts               → askHandler(ctx, { slug, messages, threadId })
```

Der `ctx` enthält: `userId`, `userEmail`, `allowedCustomerSlugs: string[] | "*"`, `rateLimit`-Handle, `audit`-Handle.

Vorteil: Unit-testbar ohne HTTP-Gewurschtel; wenn später V2 Teams-Bot dazukommt, importiert der Bot diese Handler direkt.

### 3.3 MCP-Server-Implementierung

Paket: `@modelcontextprotocol/sdk` (Anthropics Referenz-SDK, TS)

Transport: **HTTP mit SSE-Streaming** (MCP 2025-03-26+ spec). Nicht stdio (weil wir Team-weit + remote wollen).

Route: `/api/mcp` (Next.js API-Route, läuft in Node.js-Runtime — nicht Edge, weil wir `mssql` brauchen)

Struktur:
```typescript
// app/api/mcp/route.ts
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { handlers } from "@/shared/lib/mcp/handlers";

export async function GET(req: NextRequest) {
  const ctx = await authenticateAndBuildContext(req); // Entra-Token-Validation + userId lookup
  const server = new Server({ name: "rsm-knowledge", version: "1.0.0" }, {
    capabilities: { tools: {} },
  });
  server.setRequestHandler(/* tools/list */, () => ({ tools: TOOL_DESCRIPTIONS }));
  server.setRequestHandler(/* tools/call */, async (req) => {
    return dispatchTool(req.params.name, req.params.arguments, ctx);
  });
  const transport = new SSEServerTransport("/api/mcp/messages", req);
  await server.connect(transport);
  return transport.getResponse();
}
```

### 3.4 REST-API (gespiegelt)

Alle Endpoints unter `/api/public/v1/knowledge/`:

| Tool (MCP) | REST |
|---|---|
| `list_customers()` | `GET /customers` |
| `get_customer_profile({slug})` | `GET /customers/{slug}/profile` |
| `search({slug?, query, topK?})` | `POST /search` (JSON-Body) |
| `get_source({slug, source})` | `GET /customers/{slug}/sources/{sourcePath}` (`sourcePath` URL-encoded) |
| `ask({slug, messages, threadId?})` | `POST /customers/{slug}/ask` |

Beide Transport-Schichten: gleicher Auth-Header (`Authorization: Bearer <entra-token>`), gleicher Rate-Limit-Counter (Key = `userId`), gleicher Audit-Log.

**OpenAPI-Spec:** generiert zur Build-Zeit, abgelegt unter `/api/public/v1/openapi.json` (nur bei gesetztem Env-Var `ENABLE_OPENAPI_SPEC=true` served — damit man's in V2 aktivieren kann ohne Code-Change).

---

## 4. Authentifizierung (Entra ID, OAuth 2.1)

### 4.1 Vorhandenes wiederverwenden

Das Repo nutzt `NextAuth v5` + `@auth/core` mit Entra-ID-Provider. Dafür existiert bereits:
- Entra App Registration mit Client-ID + Secret
- Redirect URL: `https://rsm-nxs-prd-8r2.azurewebsites.net/api/auth/callback/microsoft-entra-id`
- Scopes: `openid profile email User.Read`

Für MCP brauchen wir **zusätzlich** den Flow "Bearer-Token-Validation" — d.h. nicht Login per Browser, sondern Token das der Client präsentiert und wir prüfen.

### 4.2 Zwei Token-Flows

**Flow A — MCP Dynamic Client Registration (MCP spec-konform):**
- Client (z.B. Claude Desktop) kontaktiert `/api/mcp/.well-known/oauth-authorization-server`
- Metadata zeigt: Authorization-Endpoint + Token-Endpoint + PKCE-Support
- Client macht Authorization Code + PKCE Flow
- Uns: neue Route `/api/mcp/oauth/authorize` die auf unser Entra weiterleitet + Callback unter `/api/mcp/oauth/callback` die den Entra-Code gegen einen Entra-Access-Token tauscht und den dem MCP-Client zurückgibt

**Flow B — Vereinfacht: Entra-Token direkt akzeptieren**
- Client bekommt auf anderem Weg einen Entra-Token (z.B. User macht einmal `az login` im Terminal, nutzt `az account get-access-token --resource https://rsm-nxs-prd-8r2.azurewebsites.net`)
- Claude Desktop Config: `{"headers": {"Authorization": "Bearer <token>"}}`

**Wahl für V1:** **Flow A** (spec-konform, user-friendly) + Flow B als Fallback für technische User

### 4.3 Token-Validation

Middleware `authenticateAndBuildContext(req)`:
1. `Authorization: Bearer <jwt>` Header extrahieren
2. JWT dekodieren, `iss` und `aud` gegen Entra-JWKS prüfen (via `jose`-Package, schon im Projekt für NextAuth)
3. `oid` (Object-ID) aus JWT = eindeutige User-ID in Entra-Tenant
4. DB-Lookup `Users` (bestehende Tabelle) → `userId` + `email` + `role`
5. `CustomerAccess`-Lookup → Liste der erlaubten Kunden-Slugs (oder `*` wenn Admin / leere Tabelle)
6. Rückgabe: Context-Object oder HTTP 401

---

## 5. Per-User-Scoping (Foundation)

### 5.1 Neue Tabelle

Migration `019_customer_access.sql`:

```sql
CREATE TABLE CustomerAccess (
    user_id         UNIQUEIDENTIFIER NOT NULL,
    customer_slug   NVARCHAR(64)     NOT NULL,
    role            NVARCHAR(16)     NOT NULL DEFAULT 'read',  -- read | chat | admin
    created_at      DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
    CONSTRAINT PK_CustomerAccess PRIMARY KEY (user_id, customer_slug),
    CONSTRAINT FK_CustomerAccess_User FOREIGN KEY (user_id) REFERENCES Users(id)
);

CREATE INDEX IX_CustomerAccess_user ON CustomerAccess(user_id);
```

### 5.2 Scope-Funktion

```typescript
// shared/lib/mcp/auth/scope.ts
export async function getAllowedCustomerSlugs(userId: string): Promise<string[] | "*"> {
  const explicitRows = await pool.request()
    .input("u", sql.UniqueIdentifier, userId)
    .query(`SELECT customer_slug FROM CustomerAccess WHERE user_id = @u`);
  
  if (explicitRows.recordset.length === 0) {
    // Default: kein expliziter Access-Eintrag → User sieht alle Kunden
    // (backward-compat für V1; wenn man später alle User einschränken will,
    // muss man explizit alle CustomerAccess-Rows befüllen)
    return "*";
  }
  
  return explicitRows.recordset.map(r => r.customer_slug);
}
```

### 5.3 Guard in jedem Handler

```typescript
export async function searchHandler(ctx: Context, args: { slug?: string }) {
  if (args.slug && ctx.allowedCustomerSlugs !== "*" 
      && !ctx.allowedCustomerSlugs.includes(args.slug)) {
    throw new McpError(ErrorCode.InvalidRequest, "Kein Zugriff auf diesen Kunden");
  }
  // ... weiter mit Suche
}
```

Bei `list_customers`: wenn `allowedCustomerSlugs === "*"`, alle zurück — sonst nur die explizit erlaubten.

---

## 6. Audit-Log

### 6.1 Tabelle

Migration `020_audit_log.sql`:

```sql
CREATE TABLE KnowledgeApiAuditLog (
    id               UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    user_id          UNIQUEIDENTIFIER NULL,
    user_email       NVARCHAR(200)    NULL,
    transport        NVARCHAR(16)     NOT NULL,  -- 'mcp' | 'rest'
    tool_name        NVARCHAR(64)     NOT NULL,
    customer_slug    NVARCHAR(64)     NULL,
    query_hash       NVARCHAR(64)     NULL,      -- SHA-256 des Query-Strings (nicht Klartext)
    result_count     INT              NULL,
    latency_ms       INT              NULL,
    status           NVARCHAR(16)     NOT NULL,  -- 'ok' | 'error' | 'denied' | 'rate_limit'
    error_message    NVARCHAR(500)    NULL,
    created_at       DATETIME2        NOT NULL DEFAULT GETUTCDATE()
);

CREATE INDEX IX_AuditLog_user_time ON KnowledgeApiAuditLog(user_id, created_at DESC);
CREATE INDEX IX_AuditLog_tool_time ON KnowledgeApiAuditLog(tool_name, created_at DESC);
```

### 6.2 Middleware

Jeder Handler-Aufruf wird umschlossen:
```typescript
const start = Date.now();
let result, error, status = "ok";
try {
  result = await handler(ctx, args);
} catch (e) {
  error = e.message;
  status = e.code === "rate_limit" ? "rate_limit" : "error";
  throw e;
} finally {
  await writeAuditLog({
    userId: ctx.userId, userEmail: ctx.userEmail,
    transport, toolName, customerSlug: args.slug,
    queryHash: args.query ? sha256(args.query) : null,
    resultCount: result?.length ?? null,
    latencyMs: Date.now() - start,
    status, errorMessage: error,
  });
}
```

### 6.3 Was wir NICHT speichern
- Kein Query-Klartext (DSGVO-sensitiv) — nur Hash
- Keine Response-Inhalte (würde KB-Content dublizieren)
- Nach 90 Tagen: Cron-basiertes Cleanup (separates Follow-up, nicht in V1)

---

## 7. Rate-Limit

### 7.1 Leaky-Bucket in-memory

```typescript
// shared/lib/mcp/rate-limit.ts
const buckets = new Map<string, { tokens: number; lastRefill: number }>();
const MAX = Number(process.env.MCP_RATE_LIMIT_PER_MIN ?? 60);
const WINDOW_MS = 60_000;

export function checkRateLimit(userId: string): { allowed: boolean; retryAfterMs?: number } {
  const now = Date.now();
  const b = buckets.get(userId) ?? { tokens: MAX, lastRefill: now };
  const elapsed = now - b.lastRefill;
  const refill = (elapsed / WINDOW_MS) * MAX;
  b.tokens = Math.min(MAX, b.tokens + refill);
  b.lastRefill = now;
  
  if (b.tokens < 1) {
    const msUntilNext = ((1 - b.tokens) / MAX) * WINDOW_MS;
    return { allowed: false, retryAfterMs: Math.ceil(msUntilNext) };
  }
  b.tokens -= 1;
  buckets.set(userId, b);
  return { allowed: true };
}
```

**Caveat:** Bei Multi-Instance Deployment sind die Buckets pro Instance separat. Azure App Service B1 hat eine Instance — OK für V1. Follow-up: Redis-basiert bei Scale-out.

### 7.2 HTTP-Response bei Überschreitung

```
HTTP 429 Too Many Requests
Retry-After: 12
Content-Type: application/json
{ "error": "rate_limit_exceeded", "retry_after_seconds": 12 }
```

Im MCP-Kontext: `McpError(ErrorCode.InternalError, "rate_limit_exceeded", { retryAfterMs: … })`.

---

## 8. IP-Allowlist (deployment-side)

Kein Code — Dokumentation + Azure-CLI-Scripts unter `scripts/deploy/configure-mcp-access-restrictions.sh`.

Setzt auf dem App-Service folgende Access-Restrictions:
- Allow: Firmen-Gateway-IP-Bereich (laut RSM-IT)
- Allow: Service-Tag `VirtualNetwork` (falls später VPN mit Azure VPN-Gateway)
- Allow: Azure-Service-Tag `AzureCloud.westeurope` (nur wenn MCP-Traffic auch von innerhalb Azure kommt)
- Deny: all other (Azure default)

Wird als **Empfehlung** im README-Abschnitt "MCP deployment" dokumentiert, nicht automatisch beim Build getriggert.

---

## 9. Tool-Definitionen (für MCP tools/list)

### 9.1 `list_customers`

```json
{
  "name": "list_customers",
  "description": "Liste aller Kunden, auf die der angemeldete Mitarbeiter Zugriff hat. Jeder Eintrag enthält Kurz-Infos (Slug, Name, BC-Version) — für Details nutze get_customer_profile.",
  "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false }
}
```

### 9.2 `get_customer_profile`

```json
{
  "name": "get_customer_profile",
  "description": "Holt das auto-generierte Profil eines Kunden (Branche, BC-Setup, Integrationen, Besonderheiten, Prozess-Diagramm) plus die aktuellen Notizen. Wenn noch kein Profil generiert wurde, wird `profile: null` zurückgegeben.",
  "inputSchema": {
    "type": "object", "required": ["slug"],
    "properties": { "slug": { "type": "string", "description": "Customer-Slug (URL-safe, z.B. 'fischer-gmbh')" } }
  }
}
```

### 9.3 `search`

```json
{
  "name": "search",
  "description": "Semantische Suche über den Wissensspeicher. Ohne `slug` wird nur der Global-Patterns-Index durchsucht. Mit `slug` wird federated über Kunden-Index + Global-Patterns gesucht und pro Treffer markiert, aus welchem Index er kommt.",
  "inputSchema": {
    "type": "object", "required": ["query"],
    "properties": {
      "slug": { "type": "string" },
      "query": { "type": "string", "description": "Natürlich-sprachliche Frage oder Stichwortsuche" },
      "topK": { "type": "integer", "minimum": 1, "maximum": 20, "default": 8 }
    }
  }
}
```

### 9.4 `get_source`

```json
{
  "name": "get_source",
  "description": "Holt den kompletten Inhalt einer Quelle (z.B. einer AL-Datei) aus einem Kunden-Index. Max 100KB, bei größeren Dateien wird abgeschnitten und mit `truncated: true` markiert.",
  "inputSchema": {
    "type": "object", "required": ["slug", "source"],
    "properties": { "slug": { "type": "string" }, "source": { "type": "string", "description": "Source-Pfad (z.B. 'src/Codeunit-80.SalesPost.al')" } }
  }
}
```

### 9.5 `ask`

```json
{
  "name": "ask",
  "description": "Multi-Turn-Chat über das Wissen eines Kunden. Kombiniert Kunden-Index + Global-Patterns, liefert Antwort + Quellen-Zitate. Für Folge-Fragen `threadId` mitgeben den der vorherige Call zurückgegeben hat.",
  "inputSchema": {
    "type": "object", "required": ["slug", "messages"],
    "properties": {
      "slug": { "type": "string" },
      "messages": {
        "type": "array", "minItems": 1,
        "items": { "type": "object", "required": ["role", "content"], "properties": { "role": { "enum": ["user", "assistant"] }, "content": { "type": "string" } } }
      },
      "threadId": { "type": "string" }
    }
  }
}
```

---

## 10. Client-Onboarding-Doku

### 10.1 Claude Desktop

Datei `~/.config/claude/claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "rsm-knowledge": {
      "type": "http",
      "url": "https://rsm-nxs-prd-8r2.azurewebsites.net/api/mcp",
      "oauth": {
        "clientId": "<wird automatisch via Dynamic Client Registration>",
        "scopes": ["openid", "email", "knowledge.read", "knowledge.chat"]
      }
    }
  }
}
```

### 10.2 Claude Code

Analog: `.mcp.json` im Projekt oder user-level.

### 10.3 Copilot / ChatGPT / Teams
- **Copilot:** erfordert Declarative Agent (V3)
- **ChatGPT:** explizit ausgeschlossen
- **Teams-Bot:** V2

Onboarding-Doku als `docs/mcp-client-setup.md`.

---

## 11. Dateien (neu / geändert)

### Neu

- `shared/lib/db/migrations/019_customer_access.sql`
- `shared/lib/db/migrations/020_audit_log.sql`
- `shared/lib/db/customer-access-client.ts` — CRUD für CustomerAccess
- `shared/lib/db/audit-log-client.ts` — write-only Audit-Funktion
- `shared/lib/mcp/auth/validate-entra-token.ts` — JWT-Validation via JWKS
- `shared/lib/mcp/auth/context.ts` — `authenticateAndBuildContext` + Context-Type
- `shared/lib/mcp/auth/scope.ts` — `getAllowedCustomerSlugs`
- `shared/lib/mcp/rate-limit.ts` — Leaky-Bucket-Impl
- `shared/lib/mcp/audit.ts` — Middleware-Wrapper
- `shared/lib/mcp/handlers/list-customers.ts`
- `shared/lib/mcp/handlers/get-profile.ts`
- `shared/lib/mcp/handlers/search.ts`
- `shared/lib/mcp/handlers/get-source.ts`
- `shared/lib/mcp/handlers/ask.ts`
- `shared/lib/mcp/tool-descriptions.ts` — MCP-Tool-Definitions (§9)
- `app/api/mcp/route.ts` — MCP SSE-Server
- `app/api/mcp/messages/route.ts` — MCP Message-Endpoint
- `app/api/mcp/.well-known/oauth-authorization-server/route.ts` — OAuth-Metadata
- `app/api/mcp/oauth/authorize/route.ts` — Auth-Redirect zu Entra
- `app/api/mcp/oauth/callback/route.ts` — Entra-Callback → Token-Exchange
- `app/api/public/v1/knowledge/customers/route.ts` — REST GET/list
- `app/api/public/v1/knowledge/customers/[slug]/profile/route.ts` — REST GET
- `app/api/public/v1/knowledge/search/route.ts` — REST POST
- `app/api/public/v1/knowledge/customers/[slug]/sources/[sourcePath]/route.ts` — REST GET
- `app/api/public/v1/knowledge/customers/[slug]/ask/route.ts` — REST POST
- `app/api/public/v1/openapi.json/route.ts` — OpenAPI-Spec-Generator (gated by env)
- `scripts/deploy/configure-mcp-access-restrictions.sh` — IP-Allowlist-Script
- `docs/mcp-client-setup.md` — Client-Onboarding

### Geändert

- `app/api/chat/route.ts` — refactor: Retrieval-Logik in pure Function `executeChat(ctx, params)` extrahieren, damit `askHandler` sie direkt aufrufen kann
- `package.json` — neue Dep: `@modelcontextprotocol/sdk`
- `.env.example` — neue Env-Vars: `MCP_RATE_LIMIT_PER_MIN`, `ENABLE_OPENAPI_SPEC`, ggf. Entra-Audience

---

## 12. Erfolgskriterien

- [ ] Migrationen 019 + 020 auf Staging ausgeführt, Tabellen da
- [ ] `GET /api/mcp/.well-known/oauth-authorization-server` liefert korrekte Metadata
- [ ] Claude Desktop kann sich erfolgreich per OAuth einloggen (Flow A) gegen Staging-URL
- [ ] In Claude Desktop: `rsm-knowledge` erscheint in der Tool-Palette, alle 5 Tools sichtbar
- [ ] Test-Query via Claude Desktop: "Liste alle Kunden" → `list_customers` liefert Einträge
- [ ] Test-Query: "Suche bei Kunde X nach Y" → `search` mit korrektem Slug liefert Ergebnisse + Quellen
- [ ] Audit-Log-Tabelle wird nach jedem Call befüllt
- [ ] Rate-Limit greift: 60+ Requests/Min → HTTP 429
- [ ] REST-API parallel erreichbar, gleiche Ergebnisse wie MCP
- [ ] Ein Berater ohne `CustomerAccess`-Einträge sieht alle Kunden (Default-Regel)
- [ ] Ein Berater MIT expliziten Einträgen sieht nur seine Kunden
- [ ] Ein externer (nicht-Entra) Request wird mit HTTP 401 abgewiesen

---

## 13. Risiken und Mitigationen

| Risiko | Mitigation |
|---|---|
| OAuth Dynamic Client Registration ist komplex und hat viele Edge-Cases (Redirect-URIs, Token-Scopes) | Erst Flow B (Token direkt akzeptieren) als MVP, dann Flow A. V1-Implementierung plant Flow A, aber wenn im Plan zu groß wird, splitten wir |
| Entra-Token-JWKS-Caching — erste Requests langsam, danach schnell | `jose.createRemoteJWKSet` cached 5 Min default, das reicht |
| MCP-SDK-Version-Drift (Protokoll-Upgrades) | SDK-Version pinnen, in `package.json` bewusst `~x.y.z` statt `^x.y.z` |
| Rate-Limit pro Instance bei Scale-out | V1 mit einer Instance leben; `MCP_RATE_LIMIT_PER_MIN` als Env dokumentiert |
| User-Scope-Regression: wenn jemand eine Access-Row anlegt, verliert User plötzlich Zugriff auf nicht-gelistete Kunden | Klar kommunizieren in Admin-UI (später) + Warnung in der DB-Migration-Doku. In V1 lassen wir die Tabelle leer |
| Audit-Log-Tabelle wächst unbegrenzt | Cleanup-Cron als Follow-up. 1 Row pro Query ≈ wenige KB. 10k Queries/Tag = ~10MB/Tag — bei 90 Tagen Retention ~900MB. Tolerabel |
| Chat-Handler-Refactor bricht bestehenden Web-Chat | Pure-Function-Extraction ist mechanisch; Typecheck + manueller Browser-Test vor Merge |
| MCP Dynamic Client Registration benötigt Entra-Konfig-Anpassung | Dokumentation, was im Entra-Portal einzustellen ist (neue Redirect-URIs, Allow-Public-Clients-Flag) |

---

## 14. Offene Fragen

1. **Entra-App: eigene App für MCP oder reuse der bestehenden NextAuth-App?**
   - Empfehlung: **eigene App** (getrennte Client-ID + Scopes `knowledge.read`/`knowledge.chat`), damit wir die Permissions sauber auditieren können. Bedeutet IT-Ticket für Entra-Admin.
2. **Welche Gruppe in Entra darf einloggen?**
   - Empfehlung: neue Entra-Gruppe `rsm-knowledge-users` — alle RSM-Mitarbeiter, die Knowledge nutzen dürfen. Admin kann gezielt rein/raus.
3. **Rate-Limit-Default 60/min — OK oder zu niedrig?**
   - Claude Desktop macht bei aktiver Nutzung schnell 10-30 Tool-Calls/Minute. 60 gibt Puffer für Bursts
4. **OpenAPI-Spec in V1 live-serven oder nur intern?**
   - Empfehlung: intern (env-gated), da wir OpenAPI-Konsumenten (ChatGPT-Public) in V1 explizit ausschließen

---

## 15. Nächste Schritte (nach Spec-Approval)

1. User reviewt diese Spec
2. Nach Approval: writing-plans-Skill → detaillierter Implementierungs-Plan
3. Implementation in 6 Phasen (Migrationen → Auth-Layer → Handler-Layer → MCP-Transport → REST-Transport → Polish) mit Zwischenstand-Commits auf `feature/mcp-server`
4. Staging-Deploy + Test mit Claude Desktop
5. IT-Ticket für Entra-Gruppen + eigene App-Registration
6. Prod-Rollout
