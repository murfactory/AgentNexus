# Diagram Generator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Baue ein neues Feature "Diagram Generator": AI-Chat zu Mermaid-Diagrammen mit persistierten Sessions, Live-Preview-Canvas, direkt-editierbarem Code und hochwertigen Exporten (PNG 2x / SVG / Clipboard / .mmd).

**Architecture:** Client-side Mermaid-Rendering via `mermaid` npm package (v11+, dynamic import, SSR off). Backend: MSSQL-Tabellen für Sessions/Messages (user-scoped), REST-API via Next.js App-Router, AI-Generation via Vercel AI SDK mit Streaming. UI: 3-Spalten-Layout (Sessions / Chat / Canvas) im Dark-Theme der App, State via Zustand.

**Tech Stack:** Next.js 15 (App Router), TypeScript, Tailwind v4, Radix UI, Zustand, `ai` (Vercel AI SDK), `mermaid`, `mssql`, next-intl.

**Verification note:** Das Projekt hat keine Test-Suite (per `CLAUDE.md`). Jede Task endet mit einer konkreten Verifikation (Dev-Server-Check, `curl`, Browser-Klick, oder TypeScript-Check `npx tsc --noEmit`). Die Migration wird manuell auf der Ziel-DB ausgeführt — der lokale Dev-Server läuft gegen `nexus-prod` per `.env.local`.

**Working directory:** Alle Befehle gehen davon aus, dass du im Worktree-Root stehst: `Nexus-App/.worktrees/diagram-generator/`. Falls nicht, `cd` dort hin vor jedem Befehl.

---

## Milestone Overview

1. **Milestone 1 — Fundament:** Dependency installiert, Feature-Ordner-Skeleton, Stub-Page unter `/diagram-generator`, Tile-Registrierung, Migration-Draft. Am Ende: Feature ist navigierbar (leer), Infrastruktur steht.
2. **Milestone 2 — DB & Types:** Migration anwenden, DB-Client (`diagram-generator-client.ts`), gemeinsame Types.
3. **Milestone 3 — REST-API:** Sessions CRUD + Messages Endpoints inkl. Streaming.
4. **Milestone 4 — Frontend Skeleton & Store:** Zustand-Store, 3-Spalten-Layout, Sessions-Sidebar funktional.
5. **Milestone 5 — Chat-Panel & AI-Flow:** Chat-UI, Streaming-Anzeige, Settings-Popover (Modell).
6. **Milestone 6 — Canvas & Code-Editor:** Mermaid-Renderer, Pan/Zoom, Collapsible Editor mit Debounce-Persistenz.
7. **Milestone 7 — Exporte:** SVG/PNG/Clipboard/.mmd inkl. Hintergrund-Toggle.
8. **Milestone 8 — Landing-Tile, i18n, Responsive, Smoke-Test:** Tile auf Dashboard, deutsche+englische Strings, Drawer-Modus, Screenshot-Smoke-Test.

Jedes Milestone endet mit einem **Commit** und einem klaren Verifikationsschritt.

---

## Milestone 1 — Fundament

### Task 1.1: Mermaid-Dependency installieren

**Files:**
- Modify: `package.json`, `package-lock.json`

- [ ] **Step 1: Install mermaid**

Run:
```bash
npm install mermaid@^11
```

Expected: `package.json` zeigt `"mermaid": "^11.x.x"` unter `dependencies`, `package-lock.json` ist aktualisiert.

- [ ] **Step 2: Verify install**

Run:
```bash
node -e "console.log(require('mermaid/package.json').version)"
```

Expected: Eine Version `11.x.x` wird ausgegeben.

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore(diagram-generator): add mermaid dependency"
```

---

### Task 1.2: Feature-Ordner-Skeleton & Stub-Page

**Files:**
- Create: `features/diagram-generator/components/diagram-dashboard.tsx`
- Create: `features/diagram-generator/lib/types.ts` (minimal stub)
- Create: `app/[locale]/diagram-generator/page.tsx`

- [ ] **Step 1: Create minimal types stub**

Write `features/diagram-generator/lib/types.ts`:

```ts
export type DiagramType =
    | "flowchart"
    | "sequence"
    | "class"
    | "state"
    | "er"
    | "gantt"
    | "pie"
    | "journey"
    | "mindmap"
    | "other";

export interface DiagramSession {
    id: string;
    user_id: number;
    title: string;
    diagram_type: DiagramType;
    current_code: string;
    model: string;
    created_at: string;
    updated_at: string;
}

export interface DiagramMessage {
    id: string;
    session_id: string;
    role: "user" | "assistant";
    content: string;
    mermaid_code: string | null;
    created_at: string;
}
```

- [ ] **Step 2: Create stub dashboard component**

Write `features/diagram-generator/components/diagram-dashboard.tsx`:

```tsx
"use client";

import { Link } from "@/i18n/navigation";
import { ArrowLeft } from "lucide-react";

export function DiagramDashboard() {
    return (
        <div className="min-h-screen bg-[#0B1120] text-white">
            <header className="sticky top-0 z-10 flex items-center gap-4 border-b border-[#2d3136] bg-[#0B1120]/80 px-6 py-4 backdrop-blur">
                <Link href="/" className="flex items-center gap-2 text-slate-400 hover:text-white">
                    <ArrowLeft className="h-4 w-4" />
                    <span>Zurück</span>
                </Link>
                <h1 className="text-xl font-semibold">Diagram Generator</h1>
            </header>
            <main className="p-6">
                <p className="text-slate-400">
                    Feature wird gerade aufgebaut.
                </p>
            </main>
        </div>
    );
}
```

- [ ] **Step 3: Create page route**

Write `app/[locale]/diagram-generator/page.tsx`:

```tsx
import { UserBadge } from "@/shared/components/user-badge";
import { DiagramDashboard } from "@/features/diagram-generator/components/diagram-dashboard";

export default function DiagramGeneratorPage() {
    return (
        <>
            <UserBadge />
            <DiagramDashboard />
        </>
    );
}
```

- [ ] **Step 4: Type-check**

Run:
```bash
npx tsc --noEmit
```

Expected: Keine neuen Fehler durch `features/diagram-generator/` oder `app/[locale]/diagram-generator/`. (Pre-existing Fehler aus anderen Features ignorieren.)

- [ ] **Step 5: Dev-Server + Browser-Check**

Run (im Hintergrund):
```bash
npm run dev
```

Expected: Server startet auf `http://localhost:3000`. In neuem Terminal:

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/de/diagram-generator
```

Expected Output: `200`. (Bei `SKIP_AUTH=false` ggf. `302`/`307` wegen Login-Redirect — dann Test-Account nutzen.)

Stop dev-server via Ctrl+C (oder im zweiten Terminal `kill %1`) nach der Verifikation.

- [ ] **Step 6: Commit**

```bash
git add features/diagram-generator app/\[locale\]/diagram-generator
git commit -m "feat(diagram-generator): scaffold feature folder and page route"
```

---

### Task 1.3: Tile-Access-Mapping & Default-Tile

**Files:**
- Modify: `shared/lib/auth/tile-access.ts`
- Modify: `shared/lib/db/workspace-client.ts`

- [ ] **Step 1: Add route-to-tile entry**

Edit `shared/lib/auth/tile-access.ts`, im `ROUTE_TILE_MAP`-Object nach der Zeile `"/api/doc-generator": "doc-generator",` diese Zeile einfügen:

```ts
    "/api/diagram-generator": "diagram-generator",
```

- [ ] **Step 2: Add to DEFAULT_TILES**

Edit `shared/lib/db/workspace-client.ts`, ersetze die Zeile:

```ts
const DEFAULT_TILES = ['workspace', 'al-app-factory', 'devops'];
```

mit:

```ts
const DEFAULT_TILES = ['workspace', 'al-app-factory', 'devops', 'diagram-generator'];
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`

Expected: Keine neuen Fehler in den beiden Files.

- [ ] **Step 4: Commit**

```bash
git add shared/lib/auth/tile-access.ts shared/lib/db/workspace-client.ts
git commit -m "feat(diagram-generator): register tile and route permission"
```

---

### Task 1.4: Migration-SQL anlegen

**Files:**
- Create: `shared/lib/db/migrations/015_diagram_generator.sql`

- [ ] **Step 1: Write migration**

Write `shared/lib/db/migrations/015_diagram_generator.sql`:

```sql
-- =============================================
-- 015: Diagram Generator - Sessions & Messages
-- AI-chat sessions that produce Mermaid diagrams,
-- persisted per user.
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('DiagramSessions') AND type = 'U')
BEGIN
    CREATE TABLE DiagramSessions (
        id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        user_id INT NOT NULL,
        title NVARCHAR(500) NOT NULL,
        diagram_type NVARCHAR(50) NOT NULL DEFAULT 'other',
        current_code NVARCHAR(MAX) NOT NULL DEFAULT '',
        model NVARCHAR(100) NOT NULL DEFAULT 'azure-openai',
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        updated_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_DiagramSessions_User FOREIGN KEY (user_id) REFERENCES WorkspaceUsers(id) ON DELETE CASCADE
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DiagramSessions_UserUpdated' AND object_id = OBJECT_ID('DiagramSessions'))
BEGIN
    CREATE INDEX IX_DiagramSessions_UserUpdated ON DiagramSessions(user_id, updated_at DESC);
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('DiagramMessages') AND type = 'U')
BEGIN
    CREATE TABLE DiagramMessages (
        id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        session_id UNIQUEIDENTIFIER NOT NULL,
        role NVARCHAR(20) NOT NULL,
        content NVARCHAR(MAX) NOT NULL,
        mermaid_code NVARCHAR(MAX) NULL,
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_DiagramMessages_Session FOREIGN KEY (session_id) REFERENCES DiagramSessions(id) ON DELETE CASCADE
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DiagramMessages_SessionCreated' AND object_id = OBJECT_ID('DiagramMessages'))
BEGIN
    CREATE INDEX IX_DiagramMessages_SessionCreated ON DiagramMessages(session_id, created_at ASC);
END
GO

-- Backfill default tile permission for existing non-admin users
IF EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('WorkspaceTilePermissions') AND type = 'U')
BEGIN
    INSERT INTO WorkspaceTilePermissions (user_id, tile_key, is_enabled)
    SELECT u.id, 'diagram-generator', 1
    FROM WorkspaceUsers u
    WHERE NOT EXISTS (
        SELECT 1 FROM WorkspaceTilePermissions p
        WHERE p.user_id = u.id AND p.tile_key = 'diagram-generator'
    );
END
GO
```

- [ ] **Step 2: Manuelle Ausführung dokumentieren**

Per `CLAUDE.md`: Migrationen werden manuell ausgeführt. Der Implementierer (oder User) muss die Migration auf der Ziel-DB anwenden, bevor API-Tasks getestet werden. Notiz an den User am Ende des Milestones.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/db/migrations/015_diagram_generator.sql
git commit -m "feat(diagram-generator): add sessions + messages migration"
```

---

### Task 1.5: Milestone 1 Verifikation + User-Checkpoint

- [ ] **Step 1: Dev-Server starten und Route testen**

Run (im Hintergrund):
```bash
npm run dev
```

Expected: Server startet ohne Build-Errors.

- [ ] **Step 2: Browser-Check**

Navigiere zu `http://localhost:3000/de/diagram-generator`. Bei aktiver Auth: Test-Account nutzen (Email `test@rsm-nexus.dev`, PW aus `TEST_ACCOUNT_PASSWORD`, default `NexusTest2026!`).

Expected: Die Stub-Page rendert mit Header "Diagram Generator" und Text "Feature wird gerade aufgebaut."

- [ ] **Step 3: USER-CHECKPOINT — Migration ausführen**

Der User muss die Migration `015_diagram_generator.sql` **manuell** auf der lokalen Dev-DB (`nexus-prod`, wie in `.env.local` konfiguriert) ausführen (via Azure Data Studio / sqlcmd / ADS). Plan pausiert hier bis User bestätigt "Migration ausgeführt". Ohne sie schlägt Milestone 2+ fehl.

- [ ] **Step 4: Verify migration**

Nach User-Bestätigung im DB-Client:

```sql
SELECT COUNT(*) FROM DiagramSessions;  -- Expected: 0
SELECT COUNT(*) FROM DiagramMessages;  -- Expected: 0
```

Beide Queries müssen ohne Fehler `0` zurückliefern.

---

## Milestone 2 — Types, DB-Client

### Task 2.1: DB-Client für Sessions & Messages

**Files:**
- Create: `shared/lib/db/diagram-generator-client.ts`

- [ ] **Step 1: Write client with Session CRUD**

Write `shared/lib/db/diagram-generator-client.ts`:

```ts
import sql from "mssql";
import { getPool } from "./sql-client";
import type { DiagramSession, DiagramMessage, DiagramType } from "@/features/diagram-generator/lib/types";

const ALLOWED_DIAGRAM_TYPES: DiagramType[] = [
    "flowchart",
    "sequence",
    "class",
    "state",
    "er",
    "gantt",
    "pie",
    "journey",
    "mindmap",
    "other",
];

function normalizeType(t: unknown): DiagramType {
    return ALLOWED_DIAGRAM_TYPES.includes(t as DiagramType) ? (t as DiagramType) : "other";
}

function mapSession(row: Record<string, unknown>): DiagramSession {
    return {
        id: String(row.id),
        user_id: Number(row.user_id),
        title: String(row.title),
        diagram_type: normalizeType(row.diagram_type),
        current_code: String(row.current_code ?? ""),
        model: String(row.model ?? "azure-openai"),
        created_at: new Date(row.created_at as string | Date).toISOString(),
        updated_at: new Date(row.updated_at as string | Date).toISOString(),
    };
}

function mapMessage(row: Record<string, unknown>): DiagramMessage {
    return {
        id: String(row.id),
        session_id: String(row.session_id),
        role: (row.role === "assistant" ? "assistant" : "user"),
        content: String(row.content ?? ""),
        mermaid_code: row.mermaid_code == null ? null : String(row.mermaid_code),
        created_at: new Date(row.created_at as string | Date).toISOString(),
    };
}

export async function listSessionsForUser(userId: number, limit = 100): Promise<DiagramSession[]> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("userId", sql.Int, userId)
        .input("lim", sql.Int, limit)
        .query(`
            SELECT TOP (@lim) id, user_id, title, diagram_type, current_code, model, created_at, updated_at
            FROM DiagramSessions
            WHERE user_id = @userId
            ORDER BY updated_at DESC
        `);
    return res.recordset.map(mapSession);
}

export async function createSession(
    userId: number,
    title: string,
    model: string
): Promise<DiagramSession> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("userId", sql.Int, userId)
        .input("title", sql.NVarChar, title)
        .input("model", sql.NVarChar, model)
        .query(`
            INSERT INTO DiagramSessions (user_id, title, diagram_type, current_code, model)
            OUTPUT INSERTED.*
            VALUES (@userId, @title, 'other', '', @model)
        `);
    return mapSession(res.recordset[0]);
}

export async function getSessionById(id: string, userId: number): Promise<DiagramSession | null> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("id", sql.UniqueIdentifier, id)
        .input("userId", sql.Int, userId)
        .query(`
            SELECT TOP 1 * FROM DiagramSessions
            WHERE id = @id AND user_id = @userId
        `);
    return res.recordset.length ? mapSession(res.recordset[0]) : null;
}

export async function updateSession(
    id: string,
    userId: number,
    patch: {
        title?: string;
        current_code?: string;
        diagram_type?: DiagramType;
        model?: string;
    }
): Promise<DiagramSession | null> {
    const pool = await getPool();
    const sets: string[] = ["updated_at = GETUTCDATE()"];
    const request = pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .input("userId", sql.Int, userId);

    if (patch.title !== undefined) {
        sets.push("title = @title");
        request.input("title", sql.NVarChar, patch.title);
    }
    if (patch.current_code !== undefined) {
        sets.push("current_code = @current_code");
        request.input("current_code", sql.NVarChar, patch.current_code);
    }
    if (patch.diagram_type !== undefined) {
        sets.push("diagram_type = @diagram_type");
        request.input("diagram_type", sql.NVarChar, patch.diagram_type);
    }
    if (patch.model !== undefined) {
        sets.push("model = @model");
        request.input("model", sql.NVarChar, patch.model);
    }

    const res = await request.query(`
        UPDATE DiagramSessions
        SET ${sets.join(", ")}
        OUTPUT INSERTED.*
        WHERE id = @id AND user_id = @userId
    `);

    return res.recordset.length ? mapSession(res.recordset[0]) : null;
}

export async function deleteSession(id: string, userId: number): Promise<boolean> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("id", sql.UniqueIdentifier, id)
        .input("userId", sql.Int, userId)
        .query(`DELETE FROM DiagramSessions WHERE id = @id AND user_id = @userId`);
    return (res.rowsAffected?.[0] ?? 0) > 0;
}

export async function listMessagesForSession(sessionId: string): Promise<DiagramMessage[]> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("sessionId", sql.UniqueIdentifier, sessionId)
        .query(`
            SELECT id, session_id, role, content, mermaid_code, created_at
            FROM DiagramMessages
            WHERE session_id = @sessionId
            ORDER BY created_at ASC
        `);
    return res.recordset.map(mapMessage);
}

export async function insertMessage(
    sessionId: string,
    role: "user" | "assistant",
    content: string,
    mermaidCode: string | null = null
): Promise<DiagramMessage> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("sessionId", sql.UniqueIdentifier, sessionId)
        .input("role", sql.NVarChar, role)
        .input("content", sql.NVarChar, content)
        .input("mermaidCode", sql.NVarChar, mermaidCode)
        .query(`
            INSERT INTO DiagramMessages (session_id, role, content, mermaid_code)
            OUTPUT INSERTED.*
            VALUES (@sessionId, @role, @content, @mermaidCode)
        `);
    return mapMessage(res.recordset[0]);
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`

Expected: Keine Fehler in `shared/lib/db/diagram-generator-client.ts` oder im Types-Import.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/db/diagram-generator-client.ts
git commit -m "feat(diagram-generator): add sessions+messages DB client"
```

---

### Task 2.2: Mermaid-Parse-Helper

**Files:**
- Create: `features/diagram-generator/lib/parse-mermaid.ts`

- [ ] **Step 1: Write parser**

Write `features/diagram-generator/lib/parse-mermaid.ts`:

```ts
import type { DiagramType } from "./types";

/**
 * Extracts the first ```mermaid fenced code block from an AI response.
 * Returns the trimmed code or null if no block is present.
 */
export function extractMermaidBlock(text: string): string | null {
    const match = text.match(/```mermaid\s*\n([\s\S]*?)```/i);
    if (!match) return null;
    const body = match[1].trim();
    return body.length ? body : null;
}

/**
 * Infers the diagram type from the first non-whitespace keyword.
 */
export function detectDiagramType(code: string): DiagramType {
    const firstToken = code
        .trim()
        .split(/\s|\n/)[0]
        ?.toLowerCase() ?? "";

    if (firstToken.startsWith("flowchart") || firstToken === "graph") return "flowchart";
    if (firstToken.startsWith("sequencediagram")) return "sequence";
    if (firstToken.startsWith("classdiagram")) return "class";
    if (firstToken.startsWith("statediagram")) return "state";
    if (firstToken.startsWith("erdiagram")) return "er";
    if (firstToken.startsWith("gantt")) return "gantt";
    if (firstToken.startsWith("pie")) return "pie";
    if (firstToken.startsWith("journey")) return "journey";
    if (firstToken.startsWith("mindmap")) return "mindmap";
    return "other";
}
```

- [ ] **Step 2: Ad-hoc sanity check via Node REPL**

Run:
```bash
node --input-type=module -e "import('./features/diagram-generator/lib/parse-mermaid.ts').catch(()=>null); console.log('node cannot run TS directly — rely on tsc check');"
```

Skip — since no test runner exists, rely on `tsc` plus integration via API later.

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`

Expected: Keine Fehler.

- [ ] **Step 4: Commit**

```bash
git add features/diagram-generator/lib/parse-mermaid.ts
git commit -m "feat(diagram-generator): add mermaid block extractor and type detector"
```

---

## Milestone 3 — REST-API

### Task 3.1: System-Prompt

**Files:**
- Create: `features/diagram-generator/lib/prompts.ts`

- [ ] **Step 1: Write prompt**

Write `features/diagram-generator/lib/prompts.ts`:

```ts
export function getDiagramSystemPrompt(currentCode: string, typeHint?: string): string {
    const codeContextPart = currentCode
        ? `Aktueller Stand des Diagramms (baue darauf auf, statt from scratch):\n\n\`\`\`mermaid\n${currentCode}\n\`\`\`\n`
        : "Bislang existiert kein Diagramm. Erstelle ein neues.";

    const typeHintPart = typeHint
        ? `\n\nZusätzliche User-Vorgabe: bevorzuge Diagramm-Typ **${typeHint}**, sofern sinnvoll.`
        : "";

    return `Du bist ein Mermaid-Diagramm-Assistent. Der User beschreibt ein Diagramm auf Deutsch, du antwortest mit einem gültigen Mermaid-Diagramm.

Regeln:
- Antworte IMMER mit genau einem Mermaid-Codeblock in \`\`\`mermaid Fences.
- Vor dem Codeblock darfst du 1–2 Sätze Erklärung schreiben (Deutsch, optional).
- Keine weiteren Code-Fences (kein \`\`\`js, \`\`\`ts etc.) in deiner Antwort.
- Halte den Code syntaktisch korrekt — der Client rendert ihn direkt per mermaid.js.
- Bei Iterationen: ändere nur das, worum der User bittet, und erhalte den Rest.
- Wähle einen passenden Diagramm-Typ (flowchart, sequenceDiagram, classDiagram, stateDiagram, erDiagram, gantt, pie, journey, mindmap).

${codeContextPart}${typeHintPart}`;
}

export const TITLE_GENERATION_PROMPT = `Fasse die folgende Diagramm-Anforderung in maximal 60 Zeichen als prägnanten Titel zusammen (Deutsch, keine Anführungszeichen, kein Punkt am Ende):`;
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`

Expected: Keine Fehler.

- [ ] **Step 3: Commit**

```bash
git add features/diagram-generator/lib/prompts.ts
git commit -m "feat(diagram-generator): add system + title prompts"
```

---

### Task 3.2: Sessions-List & Create API

**Files:**
- Create: `app/api/diagram-generator/sessions/route.ts`

- [ ] **Step 1: Write route**

Write `app/api/diagram-generator/sessions/route.ts`:

```ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    listSessionsForUser,
    createSession,
} from "@/shared/lib/db/diagram-generator-client";

const DEFAULT_MODEL = "azure-openai";

async function resolveUserId(): Promise<{ id: number; email: string } | { error: NextResponse }> {
    const denied = await requireTileAccess("diagram-generator");
    if (denied) return { error: denied };

    const session = await auth();
    if (!session?.user?.email) {
        return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    }
    const user = await getUserByEmail(session.user.email);
    if (!user) {
        return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    }
    return { id: user.id, email: user.email };
}

export async function GET() {
    const u = await resolveUserId();
    if ("error" in u) return u.error;

    const sessions = await listSessionsForUser(u.id);
    return NextResponse.json({ sessions });
}

export async function POST(request: NextRequest) {
    const u = await resolveUserId();
    if ("error" in u) return u.error;

    const body = (await request.json().catch(() => ({}))) as {
        title?: string;
        model?: string;
    };

    const title = (body.title ?? "Neues Diagramm").trim().slice(0, 500) || "Neues Diagramm";
    const model = (body.model ?? DEFAULT_MODEL).trim() || DEFAULT_MODEL;

    const created = await createSession(u.id, title, model);
    return NextResponse.json({ session: created }, { status: 201 });
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`

Expected: Keine Fehler.

- [ ] **Step 3: Smoke-test via curl**

Dev-Server in einem Terminal starten (`npm run dev`). In einem zweiten Terminal (Test-Account-Login vorher durchführen, Cookie speichern):

```bash
# GET leere Liste
curl -s -b cookies.txt http://localhost:3000/api/diagram-generator/sessions | head
```

Expected (bei Test-Account logged-in): `{"sessions":[]}` oder vorhandene Sessions.

```bash
# POST new session
curl -s -b cookies.txt -X POST http://localhost:3000/api/diagram-generator/sessions \
    -H "Content-Type: application/json" \
    -d '{"title":"Test","model":"azure-openai"}'
```

Expected: JSON mit `{"session": {...}}` und 201. Wenn `SKIP_AUTH=true` lokal: Cookie nicht nötig.

- [ ] **Step 4: Commit**

```bash
git add app/api/diagram-generator/sessions/route.ts
git commit -m "feat(diagram-generator): add sessions list + create endpoints"
```

---

### Task 3.3: Single-Session API (GET/PATCH/DELETE)

**Files:**
- Create: `app/api/diagram-generator/sessions/[id]/route.ts`

- [ ] **Step 1: Write route**

Write `app/api/diagram-generator/sessions/[id]/route.ts`:

```ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    getSessionById,
    updateSession,
    deleteSession,
} from "@/shared/lib/db/diagram-generator-client";
import { detectDiagramType } from "@/features/diagram-generator/lib/parse-mermaid";

async function resolveUserId(): Promise<{ id: number } | { error: NextResponse }> {
    const denied = await requireTileAccess("diagram-generator");
    if (denied) return { error: denied };

    const session = await auth();
    if (!session?.user?.email) {
        return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    }
    const user = await getUserByEmail(session.user.email);
    if (!user) {
        return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    }
    return { id: user.id };
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUserId();
    if ("error" in u) return u.error;

    const { id } = await ctx.params;
    const session = await getSessionById(id, u.id);
    if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });

    return NextResponse.json({ session });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUserId();
    if ("error" in u) return u.error;

    const { id } = await ctx.params;
    const body = (await req.json().catch(() => ({}))) as {
        title?: string;
        current_code?: string;
        model?: string;
    };

    const patch: { title?: string; current_code?: string; model?: string; diagram_type?: ReturnType<typeof detectDiagramType> } = {};

    if (typeof body.title === "string") {
        patch.title = body.title.trim().slice(0, 500);
        if (!patch.title) return NextResponse.json({ error: "title cannot be empty" }, { status: 400 });
    }
    if (typeof body.current_code === "string") {
        patch.current_code = body.current_code;
        patch.diagram_type = detectDiagramType(body.current_code);
    }
    if (typeof body.model === "string" && body.model.trim()) {
        patch.model = body.model.trim();
    }

    if (Object.keys(patch).length === 0) {
        return NextResponse.json({ error: "no fields to update" }, { status: 400 });
    }

    const updated = await updateSession(id, u.id, patch);
    if (!updated) return NextResponse.json({ error: "Not found" }, { status: 404 });

    return NextResponse.json({ session: updated });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUserId();
    if ("error" in u) return u.error;

    const { id } = await ctx.params;
    const ok = await deleteSession(id, u.id);
    if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });

    return NextResponse.json({ ok: true });
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`

Expected: Keine Fehler.

- [ ] **Step 3: Smoke-test**

Dev-Server laufen lassen. Mit einer aus Task 3.2 erstellten Session-ID:

```bash
SID="<id-aus-vorheriger-response>"
curl -s -b cookies.txt http://localhost:3000/api/diagram-generator/sessions/$SID
curl -s -b cookies.txt -X PATCH http://localhost:3000/api/diagram-generator/sessions/$SID \
    -H "Content-Type: application/json" -d '{"title":"Umbenannt"}'
curl -s -b cookies.txt -X PATCH http://localhost:3000/api/diagram-generator/sessions/$SID \
    -H "Content-Type: application/json" -d '{"current_code":"flowchart TD\n A --> B"}'
```

Expected:
- 1. Call: `{"session": {...}}` mit den angelegten Daten
- 2. Call: Session mit neuem Titel
- 3. Call: Session mit `current_code` und `diagram_type: "flowchart"`

- [ ] **Step 4: Commit**

```bash
git add app/api/diagram-generator/sessions/\[id\]/route.ts
git commit -m "feat(diagram-generator): add single-session GET/PATCH/DELETE"
```

---

### Task 3.4: Messages-List Endpoint

**Files:**
- Create: `app/api/diagram-generator/sessions/[id]/messages/route.ts`

- [ ] **Step 1: Write GET handler (POST follows in next task)**

Write `app/api/diagram-generator/sessions/[id]/messages/route.ts`:

```ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    getSessionById,
    listMessagesForSession,
    insertMessage,
    updateSession,
} from "@/shared/lib/db/diagram-generator-client";
import {
    extractMermaidBlock,
    detectDiagramType,
} from "@/features/diagram-generator/lib/parse-mermaid";
import { getDiagramSystemPrompt, TITLE_GENERATION_PROMPT } from "@/features/diagram-generator/lib/prompts";
import { generateCompletion } from "@/shared/lib/ai/ai-service";

async function resolveUser(): Promise<{ id: number } | { error: NextResponse }> {
    const denied = await requireTileAccess("diagram-generator");
    if (denied) return { error: denied };
    const session = await auth();
    if (!session?.user?.email) {
        return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    }
    const user = await getUserByEmail(session.user.email);
    if (!user) {
        return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    }
    return { id: user.id };
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUser();
    if ("error" in u) return u.error;

    const { id } = await ctx.params;
    const session = await getSessionById(id, u.id);
    if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const messages = await listMessagesForSession(id);
    return NextResponse.json({ messages });
}
```

(POST kommt in Task 3.5.)

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`

Expected: Keine Fehler (außer dass einige Imports noch nicht verwendet werden — das ist OK für diesen Zwischenschritt. Falls `noUnusedLocals` strict ist, Import-Liste ggf. reduzieren.)

Falls Linter meckert, die in Task 3.5 benutzten Symbole mit einem kurzen Kommentar markieren oder erst in Task 3.5 importieren. Dafür in dieser Task NUR die aktuell benutzten Imports drin lassen:

```ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    getSessionById,
    listMessagesForSession,
} from "@/shared/lib/db/diagram-generator-client";
```

Prüfe welche Variante der Tsconfig erlaubt und passe entsprechend an.

- [ ] **Step 3: Commit**

```bash
git add app/api/diagram-generator/sessions/\[id\]/messages/route.ts
git commit -m "feat(diagram-generator): add messages GET endpoint"
```

---

### Task 3.5: Messages-POST mit AI-Streaming

**Files:**
- Modify: `app/api/diagram-generator/sessions/[id]/messages/route.ts`

- [ ] **Step 1: Add streaming POST handler**

Ergänze die Datei um den folgenden POST-Handler (und füge fehlende Imports hinzu):

```ts
import { getVercelAIModel } from "@/shared/lib/ai/ai-service";
import { streamText } from "ai";
import { insertMessage, updateSession } from "@/shared/lib/db/diagram-generator-client";
import { extractMermaidBlock, detectDiagramType } from "@/features/diagram-generator/lib/parse-mermaid";
import { getDiagramSystemPrompt, TITLE_GENERATION_PROMPT } from "@/features/diagram-generator/lib/prompts";
import { generateCompletion } from "@/shared/lib/ai/ai-service";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUser();
    if ("error" in u) return u.error;

    const { id } = await ctx.params;
    const session = await getSessionById(id, u.id);
    if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const body = (await req.json().catch(() => ({}))) as {
        content?: string;
        model?: string;
        typeHint?: string;
    };
    const userContent = (body.content ?? "").trim();
    if (!userContent) {
        return NextResponse.json({ error: "content is required" }, { status: 400 });
    }
    const model = body.model?.trim() || session.model || "azure-openai";

    // 1. Save user message immediately
    await insertMessage(id, "user", userContent, null);

    // 2. Load history (includes the just-inserted user message)
    const history = await listMessagesForSession(id);
    const isFirstUserMessage = history.filter(m => m.role === "user").length === 1;

    const systemPrompt = getDiagramSystemPrompt(session.current_code, body.typeHint);

    const chatMessages = history.map(m => ({ role: m.role, content: m.content }));

    // 3. Stream response
    const aiModel = getVercelAIModel(model);
    const result = await streamText({
        model: aiModel as Parameters<typeof streamText>[0]["model"],
        system: systemPrompt,
        messages: chatMessages as Parameters<typeof streamText>[0]["messages"],
    });

    // 4. Wrap stream so we can persist after completion
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
        async start(controller) {
            let fullText = "";
            try {
                for await (const chunk of result.textStream) {
                    fullText += chunk;
                    controller.enqueue(encoder.encode(chunk));
                }
                controller.close();
            } catch (err) {
                controller.error(err);
                return;
            }

            // Persist assistant message + update session
            const mermaidCode = extractMermaidBlock(fullText);
            await insertMessage(id, "assistant", fullText, mermaidCode);

            const patch: Parameters<typeof updateSession>[2] = { model };
            if (mermaidCode) {
                patch.current_code = mermaidCode;
                patch.diagram_type = detectDiagramType(mermaidCode);
            }
            await updateSession(id, u.id, patch);

            // 5. Async title generation on first user message (fire-and-forget)
            if (isFirstUserMessage) {
                (async () => {
                    try {
                        const title = await generateCompletion(
                            model,
                            [{ role: "user", content: `${TITLE_GENERATION_PROMPT}\n\n${userContent}` }],
                        );
                        const clean = title.trim().replace(/^["']|["']$/g, "").slice(0, 60);
                        if (clean) await updateSession(id, u.id, { title: clean });
                    } catch {
                        // ignore — title is nice-to-have
                    }
                })();
            }
        },
    });

    return new Response(stream, {
        headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
        },
    });
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`

Expected: Keine Fehler. Wenn `streamText`-Model-Typing nicht kompatibel ist, prüfe Version: `@ai-sdk/azure` + `ai` müssen zusammen passen. Die `as Parameters<…>["model"]`-Casts fangen die häufigsten Inkompatibilitäten ab.

- [ ] **Step 3: Smoke-test**

Dev-Server läuft. Mit existierender Session-ID:

```bash
SID="<id>"
curl -N -b cookies.txt -X POST http://localhost:3000/api/diagram-generator/sessions/$SID/messages \
    -H "Content-Type: application/json" \
    -d '{"content":"Erstelle ein einfaches Flowchart mit drei Schritten: Start, Prüfen, Ende.","model":"azure-openai"}'
```

Expected: Text-Stream fließt (Tokens erscheinen schrittweise). Response enthält Prosa + ```mermaid-Block.

Anschließend:

```bash
curl -s -b cookies.txt http://localhost:3000/api/diagram-generator/sessions/$SID/messages
curl -s -b cookies.txt http://localhost:3000/api/diagram-generator/sessions/$SID
```

Expected:
- Messages-Liste enthält User + Assistant-Nachricht. Assistant hat `mermaid_code != null`.
- Session hat aktualisierten `current_code`, `diagram_type: "flowchart"` (o.ä.) und vermutlich neuen Titel.

- [ ] **Step 4: Commit**

```bash
git add app/api/diagram-generator/sessions/\[id\]/messages/route.ts
git commit -m "feat(diagram-generator): add AI chat streaming endpoint"
```

---

## Milestone 4 — Frontend Skeleton & Store

### Task 4.1: Zustand-Store

**Files:**
- Create: `features/diagram-generator/lib/store.ts`

- [ ] **Step 1: Write store**

Write `features/diagram-generator/lib/store.ts`:

```ts
"use client";

import { create } from "zustand";
import type { DiagramSession, DiagramMessage, DiagramType } from "./types";

interface CanvasState {
    zoom: number;
    panX: number;
    panY: number;
}

interface DiagramStore {
    // data
    sessions: DiagramSession[];
    activeSessionId: string | null;
    messages: DiagramMessage[];
    currentCode: string;
    diagramType: DiagramType;
    model: string;

    // ui
    isLoadingSessions: boolean;
    isStreaming: boolean;
    canvas: CanvasState;
    sidebarQuery: string;
    codeEditorOpen: boolean;

    // sync
    setSessions: (s: DiagramSession[]) => void;
    upsertSession: (s: DiagramSession) => void;
    removeSession: (id: string) => void;
    setActiveSession: (id: string | null) => void;
    setMessages: (m: DiagramMessage[]) => void;
    appendMessage: (m: DiagramMessage) => void;
    updateLastAssistantContent: (chunk: string) => void;
    setCurrentCode: (code: string) => void;
    setDiagramType: (t: DiagramType) => void;
    setModel: (m: string) => void;
    setIsLoadingSessions: (b: boolean) => void;
    setIsStreaming: (b: boolean) => void;
    setCanvas: (c: Partial<CanvasState>) => void;
    resetCanvas: () => void;
    setSidebarQuery: (q: string) => void;
    setCodeEditorOpen: (b: boolean) => void;
}

const initialCanvas: CanvasState = { zoom: 1, panX: 0, panY: 0 };

export const useDiagramStore = create<DiagramStore>((set) => ({
    sessions: [],
    activeSessionId: null,
    messages: [],
    currentCode: "",
    diagramType: "other",
    model: "azure-openai",

    isLoadingSessions: false,
    isStreaming: false,
    canvas: initialCanvas,
    sidebarQuery: "",
    codeEditorOpen: false,

    setSessions: (sessions) => set({ sessions }),
    upsertSession: (s) => set((state) => {
        const existing = state.sessions.findIndex((x) => x.id === s.id);
        if (existing === -1) return { sessions: [s, ...state.sessions] };
        const next = [...state.sessions];
        next[existing] = s;
        return { sessions: next };
    }),
    removeSession: (id) => set((state) => ({
        sessions: state.sessions.filter((s) => s.id !== id),
        activeSessionId: state.activeSessionId === id ? null : state.activeSessionId,
        messages: state.activeSessionId === id ? [] : state.messages,
        currentCode: state.activeSessionId === id ? "" : state.currentCode,
    })),
    setActiveSession: (id) => set({ activeSessionId: id }),
    setMessages: (messages) => set({ messages }),
    appendMessage: (m) => set((s) => ({ messages: [...s.messages, m] })),
    updateLastAssistantContent: (chunk) => set((s) => {
        const msgs = [...s.messages];
        const last = msgs[msgs.length - 1];
        if (last && last.role === "assistant") {
            msgs[msgs.length - 1] = { ...last, content: last.content + chunk };
        }
        return { messages: msgs };
    }),
    setCurrentCode: (currentCode) => set({ currentCode }),
    setDiagramType: (diagramType) => set({ diagramType }),
    setModel: (model) => set({ model }),
    setIsLoadingSessions: (isLoadingSessions) => set({ isLoadingSessions }),
    setIsStreaming: (isStreaming) => set({ isStreaming }),
    setCanvas: (c) => set((s) => ({ canvas: { ...s.canvas, ...c } })),
    resetCanvas: () => set({ canvas: initialCanvas }),
    setSidebarQuery: (sidebarQuery) => set({ sidebarQuery }),
    setCodeEditorOpen: (codeEditorOpen) => set({ codeEditorOpen }),
}));
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`

Expected: Keine Fehler (Zustand `v5` ist bereits in `package.json`).

- [ ] **Step 3: Commit**

```bash
git add features/diagram-generator/lib/store.ts
git commit -m "feat(diagram-generator): add zustand store"
```

---

### Task 4.2: Sessions-Sidebar-Komponente

**Files:**
- Create: `features/diagram-generator/components/sessions-sidebar.tsx`

- [ ] **Step 1: Write sidebar**

Write `features/diagram-generator/components/sessions-sidebar.tsx`:

```tsx
"use client";

import { useEffect } from "react";
import { Plus, Search, Trash2, Pencil, Loader2 } from "lucide-react";
import { useDiagramStore } from "../lib/store";
import type { DiagramType } from "../lib/types";

const TYPE_COLOR: Record<DiagramType, string> = {
    flowchart: "bg-cyan-500/20 text-cyan-300",
    sequence: "bg-blue-500/20 text-blue-300",
    class: "bg-purple-500/20 text-purple-300",
    state: "bg-pink-500/20 text-pink-300",
    er: "bg-emerald-500/20 text-emerald-300",
    gantt: "bg-amber-500/20 text-amber-300",
    pie: "bg-rose-500/20 text-rose-300",
    journey: "bg-orange-500/20 text-orange-300",
    mindmap: "bg-lime-500/20 text-lime-300",
    other: "bg-slate-500/20 text-slate-300",
};

function relativeTime(iso: string): string {
    const then = new Date(iso).getTime();
    const now = Date.now();
    const s = Math.max(1, Math.floor((now - then) / 1000));
    if (s < 60) return `vor ${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `vor ${m}min`;
    const h = Math.floor(m / 60);
    if (h < 24) return `vor ${h}h`;
    const d = Math.floor(h / 24);
    return `vor ${d}d`;
}

export function SessionsSidebar() {
    const sessions = useDiagramStore((s) => s.sessions);
    const activeId = useDiagramStore((s) => s.activeSessionId);
    const isLoading = useDiagramStore((s) => s.isLoadingSessions);
    const query = useDiagramStore((s) => s.sidebarQuery);
    const setSessions = useDiagramStore((s) => s.setSessions);
    const setActive = useDiagramStore((s) => s.setActiveSession);
    const upsertSession = useDiagramStore((s) => s.upsertSession);
    const removeSession = useDiagramStore((s) => s.removeSession);
    const setIsLoading = useDiagramStore((s) => s.setIsLoadingSessions);
    const setQuery = useDiagramStore((s) => s.setSidebarQuery);

    useEffect(() => {
        setIsLoading(true);
        fetch("/api/diagram-generator/sessions")
            .then((r) => r.json())
            .then((data) => setSessions(data.sessions ?? []))
            .finally(() => setIsLoading(false));
    }, [setSessions, setIsLoading]);

    const filtered = query
        ? sessions.filter((s) => s.title.toLowerCase().includes(query.toLowerCase()))
        : sessions;

    async function onCreate() {
        const res = await fetch("/api/diagram-generator/sessions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title: "Neues Diagramm" }),
        });
        const data = await res.json();
        if (data.session) {
            upsertSession(data.session);
            setActive(data.session.id);
        }
    }

    async function onDelete(id: string) {
        if (!confirm("Session wirklich löschen?")) return;
        const res = await fetch(`/api/diagram-generator/sessions/${id}`, { method: "DELETE" });
        if (res.ok) removeSession(id);
    }

    async function onRename(id: string, currentTitle: string) {
        const next = prompt("Neuer Titel:", currentTitle);
        if (!next || next.trim() === currentTitle) return;
        const res = await fetch(`/api/diagram-generator/sessions/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title: next.trim() }),
        });
        const data = await res.json();
        if (data.session) upsertSession(data.session);
    }

    return (
        <aside className="flex h-full w-full flex-col border-r border-[#2d3136] bg-[#0F1629]">
            <div className="sticky top-0 space-y-2 border-b border-[#2d3136] bg-[#0F1629] p-3">
                <div className="relative">
                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-500" />
                    <input
                        type="text"
                        placeholder="Sessions durchsuchen..."
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        className="w-full rounded-md border border-[#2d3136] bg-[#0B1120] py-2 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                </div>
                <button
                    onClick={onCreate}
                    className="flex w-full items-center justify-center gap-2 rounded-md bg-cyan-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-cyan-500"
                >
                    <Plus className="h-4 w-4" />
                    Neue Session
                </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2">
                {isLoading ? (
                    <div className="flex items-center gap-2 p-4 text-sm text-slate-400">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Lade Sessions...
                    </div>
                ) : filtered.length === 0 ? (
                    <div className="p-4 text-sm text-slate-500">
                        {query ? "Keine Treffer." : "Noch keine Sessions. Klick \"Neue Session\"."}
                    </div>
                ) : (
                    filtered.map((s) => {
                        const isActive = s.id === activeId;
                        return (
                            <div
                                key={s.id}
                                onClick={() => setActive(s.id)}
                                className={`group mb-1 cursor-pointer rounded-md border px-3 py-2 text-sm transition ${
                                    isActive
                                        ? "border-cyan-500 bg-cyan-500/10"
                                        : "border-transparent hover:border-[#2d3136] hover:bg-[#111827]"
                                }`}
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0 flex-1">
                                        <div className="truncate font-medium text-white">{s.title}</div>
                                        <div className="mt-1 flex items-center gap-2 text-xs">
                                            <span className={`rounded px-1.5 py-0.5 ${TYPE_COLOR[s.diagram_type]}`}>
                                                {s.diagram_type}
                                            </span>
                                            <span className="text-slate-500">{relativeTime(s.updated_at)}</span>
                                        </div>
                                    </div>
                                    <div className="hidden gap-1 group-hover:flex">
                                        <button
                                            onClick={(e) => { e.stopPropagation(); onRename(s.id, s.title); }}
                                            className="rounded p-1 text-slate-400 hover:bg-slate-700 hover:text-white"
                                            title="Umbenennen"
                                        >
                                            <Pencil className="h-3.5 w-3.5" />
                                        </button>
                                        <button
                                            onClick={(e) => { e.stopPropagation(); onDelete(s.id); }}
                                            className="rounded p-1 text-slate-400 hover:bg-red-900/50 hover:text-red-300"
                                            title="Löschen"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>
        </aside>
    );
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`

Expected: Keine Fehler.

- [ ] **Step 3: Commit**

```bash
git add features/diagram-generator/components/sessions-sidebar.tsx
git commit -m "feat(diagram-generator): add sessions sidebar"
```

---

### Task 4.3: Dashboard mit 3-Spalten-Layout (Skeleton)

**Files:**
- Modify: `features/diagram-generator/components/diagram-dashboard.tsx`

- [ ] **Step 1: Replace dashboard**

Write (überschreiben) `features/diagram-generator/components/diagram-dashboard.tsx`:

```tsx
"use client";

import { useEffect } from "react";
import { Link } from "@/i18n/navigation";
import { ArrowLeft } from "lucide-react";
import { SessionsSidebar } from "./sessions-sidebar";
import { useDiagramStore } from "../lib/store";

export function DiagramDashboard() {
    const activeId = useDiagramStore((s) => s.activeSessionId);
    const setMessages = useDiagramStore((s) => s.setMessages);
    const setCurrentCode = useDiagramStore((s) => s.setCurrentCode);
    const setDiagramType = useDiagramStore((s) => s.setDiagramType);
    const setModel = useDiagramStore((s) => s.setModel);
    const resetCanvas = useDiagramStore((s) => s.resetCanvas);

    // Whenever active session changes: load its session + messages
    useEffect(() => {
        if (!activeId) {
            setMessages([]);
            setCurrentCode("");
            setDiagramType("other");
            resetCanvas();
            return;
        }
        let cancelled = false;
        (async () => {
            const [sessRes, msgsRes] = await Promise.all([
                fetch(`/api/diagram-generator/sessions/${activeId}`).then((r) => r.json()),
                fetch(`/api/diagram-generator/sessions/${activeId}/messages`).then((r) => r.json()),
            ]);
            if (cancelled) return;
            if (sessRes.session) {
                setCurrentCode(sessRes.session.current_code ?? "");
                setDiagramType(sessRes.session.diagram_type ?? "other");
                setModel(sessRes.session.model ?? "azure-openai");
            }
            setMessages(msgsRes.messages ?? []);
            resetCanvas();
        })();
        return () => { cancelled = true; };
    }, [activeId, setMessages, setCurrentCode, setDiagramType, setModel, resetCanvas]);

    return (
        <div className="flex h-screen flex-col bg-[#0B1120] text-white">
            <header className="flex items-center gap-4 border-b border-[#2d3136] px-6 py-3">
                <Link href="/" className="flex items-center gap-2 text-slate-400 hover:text-white">
                    <ArrowLeft className="h-4 w-4" />
                    <span>Zurück</span>
                </Link>
                <h1 className="text-lg font-semibold">Diagram Generator</h1>
            </header>

            <div className="flex min-h-0 flex-1">
                <div className="w-[280px] flex-shrink-0">
                    <SessionsSidebar />
                </div>
                <div className="flex min-w-0 flex-[2] flex-col border-r border-[#2d3136] bg-[#0F1629]">
                    <div className="p-6 text-slate-400">
                        {activeId ? "Chat-Panel kommt in Milestone 5." : "Wähle oder erstelle eine Session."}
                    </div>
                </div>
                <div className="flex min-w-0 flex-[3] flex-col bg-[#0B1120]">
                    <div className="p-6 text-slate-400">
                        {activeId ? "Canvas kommt in Milestone 6." : "Hier erscheint dein Diagramm."}
                    </div>
                </div>
            </div>
        </div>
    );
}
```

- [ ] **Step 2: Type-check + Browser-Check**

Run: `npx tsc --noEmit`, dann `npm run dev`, dann browser `http://localhost:3000/de/diagram-generator`.

Expected: 3 Spalten sichtbar. Sidebar lädt leere Session-Liste. "Neue Session"-Button legt eine an, sie erscheint in der Liste und wird aktiv markiert.

- [ ] **Step 3: Commit**

```bash
git add features/diagram-generator/components/diagram-dashboard.tsx
git commit -m "feat(diagram-generator): wire 3-column layout with sessions sidebar"
```

---

## Milestone 5 — Chat-Panel & AI-Flow

### Task 5.1: Chat-Panel-Komponente (statisch)

**Files:**
- Create: `features/diagram-generator/components/chat-panel.tsx`

- [ ] **Step 1: Write chat panel**

Write `features/diagram-generator/components/chat-panel.tsx`:

```tsx
"use client";

import { useEffect, useRef, useState } from "react";
import { Send, Loader2, Settings, CheckCircle2 } from "lucide-react";
import { AVAILABLE_MODELS } from "@/shared/config/models";
import { useDiagramStore } from "../lib/store";
import type { DiagramMessage } from "../lib/types";

const DIAGRAM_TYPE_HINTS = ["(auto)", "flowchart", "sequenceDiagram", "classDiagram", "stateDiagram", "erDiagram", "gantt", "pie", "journey", "mindmap"];

/**
 * Replaces the first ```mermaid fenced block with a neutral chip marker
 * so the user sees "Diagramm aktualisiert" instead of a duplicate code wall.
 */
function stripMermaidBlock(content: string): { before: string; hasBlock: boolean; after: string } {
    const m = content.match(/```mermaid\s*\n[\s\S]*?```/);
    if (!m) return { before: content, hasBlock: false, after: "" };
    const idx = content.indexOf(m[0]);
    return {
        before: content.slice(0, idx).trim(),
        hasBlock: true,
        after: content.slice(idx + m[0].length).trim(),
    };
}

function MessageBubble({ m }: { m: DiagramMessage }) {
    const isUser = m.role === "user";
    const parts = isUser ? { before: m.content, hasBlock: false, after: "" } : stripMermaidBlock(m.content);

    return (
        <div className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-lg border px-3 py-2 text-sm ${
                isUser
                    ? "border-cyan-500/30 bg-cyan-500/10 text-white"
                    : "border-[#2d3136] bg-[#111827] text-slate-100"
            }`}>
                {parts.before && <div className="whitespace-pre-wrap">{parts.before}</div>}
                {parts.hasBlock && (
                    <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        Diagramm aktualisiert
                    </div>
                )}
                {parts.after && <div className="mt-2 whitespace-pre-wrap">{parts.after}</div>}
            </div>
        </div>
    );
}

export function ChatPanel() {
    const activeId = useDiagramStore((s) => s.activeSessionId);
    const messages = useDiagramStore((s) => s.messages);
    const isStreaming = useDiagramStore((s) => s.isStreaming);
    const model = useDiagramStore((s) => s.model);
    const setModel = useDiagramStore((s) => s.setModel);

    const appendMessage = useDiagramStore((s) => s.appendMessage);
    const updateLastAssistantContent = useDiagramStore((s) => s.updateLastAssistantContent);
    const setIsStreaming = useDiagramStore((s) => s.setIsStreaming);
    const setCurrentCode = useDiagramStore((s) => s.setCurrentCode);
    const setDiagramType = useDiagramStore((s) => s.setDiagramType);
    const upsertSession = useDiagramStore((s) => s.upsertSession);

    const [input, setInput] = useState("");
    const [typeHint, setTypeHint] = useState<string>("(auto)");
    const [settingsOpen, setSettingsOpen] = useState(false);
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }, [messages]);

    async function onSend() {
        if (!activeId || !input.trim() || isStreaming) return;
        const content = input.trim();
        setInput("");
        setIsStreaming(true);

        // Optimistically add user + placeholder assistant message
        const nowIso = new Date().toISOString();
        appendMessage({
            id: `tmp-u-${Date.now()}`,
            session_id: activeId,
            role: "user",
            content,
            mermaid_code: null,
            created_at: nowIso,
        });
        appendMessage({
            id: `tmp-a-${Date.now()}`,
            session_id: activeId,
            role: "assistant",
            content: "",
            mermaid_code: null,
            created_at: nowIso,
        });

        try {
            const resp = await fetch(`/api/diagram-generator/sessions/${activeId}/messages`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    content,
                    model,
                    typeHint: typeHint === "(auto)" ? undefined : typeHint,
                }),
            });

            if (!resp.ok || !resp.body) {
                throw new Error(`Request failed: ${resp.status}`);
            }

            const reader = resp.body.getReader();
            const decoder = new TextDecoder();
            let full = "";
            while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                const chunk = decoder.decode(value, { stream: true });
                full += chunk;
                updateLastAssistantContent(chunk);
            }

            // After stream: re-fetch session to sync current_code + type + title
            const sessRes = await fetch(`/api/diagram-generator/sessions/${activeId}`).then((r) => r.json());
            if (sessRes.session) {
                setCurrentCode(sessRes.session.current_code ?? "");
                setDiagramType(sessRes.session.diagram_type ?? "other");
                upsertSession(sessRes.session);
            }
        } catch (err) {
            alert(`Generierung fehlgeschlagen: ${(err as Error).message}`);
        } finally {
            setIsStreaming(false);
        }
    }

    if (!activeId) {
        return (
            <div className="flex h-full items-center justify-center text-slate-500">
                Wähle links eine Session oder lege eine neue an.
            </div>
        );
    }

    return (
        <div className="flex h-full flex-col">
            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4">
                {messages.length === 0 ? (
                    <div className="rounded-lg border border-[#2d3136] bg-[#111827] p-4 text-sm text-slate-400">
                        Beschreibe das Diagramm, das du erstellen möchtest.
                    </div>
                ) : (
                    messages.map((m) => <MessageBubble key={m.id} m={m} />)
                )}
                {isStreaming && (
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        AI generiert...
                    </div>
                )}
            </div>

            <div className="border-t border-[#2d3136] bg-[#0F1629] p-3">
                {settingsOpen && (
                    <div className="mb-2 grid grid-cols-2 gap-2 rounded-md border border-[#2d3136] bg-[#0B1120] p-2 text-xs">
                        <label className="flex flex-col gap-1">
                            <span className="text-slate-400">Modell</span>
                            <select
                                value={model}
                                onChange={(e) => setModel(e.target.value)}
                                className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1 text-white"
                            >
                                {AVAILABLE_MODELS.map((m) => (
                                    <option key={m.value} value={m.value}>{m.label}</option>
                                ))}
                            </select>
                        </label>
                        <label className="flex flex-col gap-1">
                            <span className="text-slate-400">Diagramm-Typ (Hint)</span>
                            <select
                                value={typeHint}
                                onChange={(e) => setTypeHint(e.target.value)}
                                className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1 text-white"
                            >
                                {DIAGRAM_TYPE_HINTS.map((t) => <option key={t} value={t}>{t}</option>)}
                            </select>
                        </label>
                    </div>
                )}

                <div className="flex items-end gap-2">
                    <button
                        onClick={() => setSettingsOpen((v) => !v)}
                        className="rounded p-2 text-slate-400 hover:bg-[#111827] hover:text-white"
                        title="Einstellungen"
                    >
                        <Settings className="h-4 w-4" />
                    </button>
                    <textarea
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey) {
                                e.preventDefault();
                                onSend();
                            }
                        }}
                        placeholder="Beschreibe dein Diagramm..."
                        rows={2}
                        disabled={isStreaming}
                        className="flex-1 resize-none rounded-md border border-[#2d3136] bg-[#111827] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none disabled:opacity-50"
                    />
                    <button
                        onClick={onSend}
                        disabled={!input.trim() || isStreaming}
                        className="rounded-md bg-cyan-600 p-2 text-white transition hover:bg-cyan-500 disabled:opacity-50"
                        title="Senden (Enter)"
                    >
                        <Send className="h-4 w-4" />
                    </button>
                </div>
            </div>
        </div>
    );
}
```

- [ ] **Step 2: Wire into dashboard**

Edit `features/diagram-generator/components/diagram-dashboard.tsx` — ersetze den mittleren-Spalten-Placeholder:

```tsx
<div className="flex min-w-0 flex-[2] flex-col border-r border-[#2d3136] bg-[#0F1629]">
    <ChatPanel />
</div>
```

Und am Top des Files Import hinzufügen:

```tsx
import { ChatPanel } from "./chat-panel";
```

- [ ] **Step 3: Type-check + Browser-Test**

Run: `npx tsc --noEmit`, dann `npm run dev`.

Im Browser: Session anlegen, Nachricht schicken ("Erstelle ein Flowchart mit drei Schritten"). Erwartung:
- User-Nachricht erscheint sofort rechts
- Assistant-Antwort streamt zeichenweise links
- Am Ende wird der Mermaid-Codeblock durch "Diagramm aktualisiert"-Chip ersetzt
- In der Sidebar erscheint der neu generierte Session-Titel

- [ ] **Step 4: Commit**

```bash
git add features/diagram-generator/components/chat-panel.tsx features/diagram-generator/components/diagram-dashboard.tsx
git commit -m "feat(diagram-generator): add chat panel with streaming"
```

---

## Milestone 6 — Canvas & Code-Editor

### Task 6.1: Mermaid-Preview-Komponente (dynamic import)

**Files:**
- Create: `features/diagram-generator/components/mermaid-preview.tsx`

- [ ] **Step 1: Write renderer**

Write `features/diagram-generator/components/mermaid-preview.tsx`:

```tsx
"use client";

import { forwardRef, useEffect, useRef, useState } from "react";
import mermaid from "mermaid";

let initialized = false;
function initOnce() {
    if (initialized) return;
    mermaid.initialize({
        startOnLoad: false,
        theme: "dark",
        securityLevel: "loose",
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
    });
    initialized = true;
}

interface Props {
    code: string;
    onSvgReady?: (svgEl: SVGSVGElement) => void;
}

export const MermaidPreview = forwardRef<HTMLDivElement, Props>(function MermaidPreview({ code, onSvgReady }, ref) {
    const [error, setError] = useState<string | null>(null);
    const [svg, setSvg] = useState<string>("");
    const innerRef = useRef<HTMLDivElement>(null);
    const idCounter = useRef(0);

    useEffect(() => {
        initOnce();
        if (!code.trim()) {
            setSvg("");
            setError(null);
            return;
        }
        let cancelled = false;
        idCounter.current += 1;
        const id = `mermaid-${idCounter.current}-${Date.now()}`;
        mermaid
            .render(id, code)
            .then(({ svg }) => {
                if (cancelled) return;
                setSvg(svg);
                setError(null);
                // Notify parent next tick (after DOM paint)
                setTimeout(() => {
                    const svgEl = innerRef.current?.querySelector("svg") as SVGSVGElement | null;
                    if (svgEl && onSvgReady) onSvgReady(svgEl);
                }, 0);
            })
            .catch((err: unknown) => {
                if (cancelled) return;
                setError((err as Error).message || "Mermaid-Fehler");
                setSvg("");
            });
        return () => { cancelled = true; };
    }, [code, onSvgReady]);

    if (error) {
        return (
            <div className="rounded border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">
                <div className="font-semibold mb-1">Mermaid Syntax-Fehler</div>
                <pre className="whitespace-pre-wrap text-xs">{error}</pre>
            </div>
        );
    }

    if (!code.trim()) {
        return <div className="text-sm text-slate-500">Noch kein Diagramm — beschreibe etwas im Chat.</div>;
    }

    return (
        <div
            ref={ref ?? innerRef}
            className="flex h-full w-full items-center justify-center"
            dangerouslySetInnerHTML={{ __html: svg }}
        />
    );
});
```

Hinweis: `mermaid` wird nur client-seitig gebündelt, weil die Komponente `"use client"` ist. Für garantiertes SSR-Ausblenden wird sie in Task 6.2 dynamisch geladen.

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`

Expected: Keine Fehler.

- [ ] **Step 3: Commit**

```bash
git add features/diagram-generator/components/mermaid-preview.tsx
git commit -m "feat(diagram-generator): add mermaid preview renderer"
```

---

### Task 6.2: Canvas-Panel mit Pan/Zoom + Code-Editor

**Files:**
- Create: `features/diagram-generator/components/canvas-panel.tsx`
- Modify: `features/diagram-generator/components/diagram-dashboard.tsx`

- [ ] **Step 1: Write canvas panel**

Write `features/diagram-generator/components/canvas-panel.tsx`:

```tsx
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ZoomIn, ZoomOut, Maximize2, Code2, ChevronDown, ChevronUp } from "lucide-react";
import { useDiagramStore } from "../lib/store";

const MermaidPreview = dynamic(
    () => import("./mermaid-preview").then((m) => m.MermaidPreview),
    { ssr: false, loading: () => <div className="text-slate-500 text-sm">Lade Mermaid…</div> }
);

export function CanvasPanel() {
    const activeId = useDiagramStore((s) => s.activeSessionId);
    const code = useDiagramStore((s) => s.currentCode);
    const setCode = useDiagramStore((s) => s.setCurrentCode);
    const canvas = useDiagramStore((s) => s.canvas);
    const setCanvas = useDiagramStore((s) => s.setCanvas);
    const resetCanvas = useDiagramStore((s) => s.resetCanvas);
    const editorOpen = useDiagramStore((s) => s.codeEditorOpen);
    const setEditorOpen = useDiagramStore((s) => s.setCodeEditorOpen);
    const setDiagramType = useDiagramStore((s) => s.setDiagramType);

    const [renderCode, setRenderCode] = useState(code);
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const svgRef = useRef<SVGSVGElement | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

    // Keep renderCode synced with store's code; debounce during typing
    useEffect(() => {
        setRenderCode(code);
    }, [code]);

    // PATCH to server when user edits (debounced, only if session is active)
    const schedulePersist = useCallback((next: string) => {
        if (!activeId) return;
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(async () => {
            const res = await fetch(`/api/diagram-generator/sessions/${activeId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ current_code: next }),
            });
            const data = await res.json();
            if (data.session?.diagram_type) setDiagramType(data.session.diagram_type);
        }, 500);
    }, [activeId, setDiagramType]);

    function onCodeChange(v: string) {
        setCode(v);
        setRenderCode(v);
        schedulePersist(v);
    }

    function onWheel(e: React.WheelEvent) {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
        setCanvas({ zoom: Math.max(0.2, Math.min(5, canvas.zoom * factor)) });
    }

    function onMouseDown(e: React.MouseEvent) {
        dragRef.current = { x: e.clientX, y: e.clientY, panX: canvas.panX, panY: canvas.panY };
    }

    useEffect(() => {
        function onMove(e: MouseEvent) {
            if (!dragRef.current) return;
            const dx = e.clientX - dragRef.current.x;
            const dy = e.clientY - dragRef.current.y;
            setCanvas({ panX: dragRef.current.panX + dx, panY: dragRef.current.panY + dy });
        }
        function onUp() { dragRef.current = null; }
        window.addEventListener("mousemove", onMove);
        window.addEventListener("mouseup", onUp);
        return () => {
            window.removeEventListener("mousemove", onMove);
            window.removeEventListener("mouseup", onUp);
        };
    }, [setCanvas]);

    if (!activeId) {
        return (
            <div className="flex h-full items-center justify-center text-slate-500">
                Kein Diagramm ausgewählt.
            </div>
        );
    }

    return (
        <div className="flex h-full flex-col">
            <div className="flex items-center gap-2 border-b border-[#2d3136] bg-[#0F1629] px-3 py-2">
                <button
                    onClick={() => setCanvas({ zoom: canvas.zoom * 1.1 })}
                    className="rounded p-1 text-slate-400 hover:bg-[#111827] hover:text-white" title="Zoom in"
                ><ZoomIn className="h-4 w-4" /></button>
                <button
                    onClick={() => setCanvas({ zoom: canvas.zoom / 1.1 })}
                    className="rounded p-1 text-slate-400 hover:bg-[#111827] hover:text-white" title="Zoom out"
                ><ZoomOut className="h-4 w-4" /></button>
                <button
                    onClick={() => resetCanvas()}
                    className="rounded p-1 text-slate-400 hover:bg-[#111827] hover:text-white" title="Ansicht zurücksetzen"
                ><Maximize2 className="h-4 w-4" /></button>
                <span className="text-xs text-slate-500">{Math.round(canvas.zoom * 100)}%</span>
                <div className="ml-auto flex gap-2">
                    {/* Download-Buttons kommen in Task 7.2 */}
                </div>
            </div>

            <div
                ref={containerRef}
                onWheel={onWheel}
                onMouseDown={onMouseDown}
                className="flex-1 select-none overflow-hidden bg-[#0B1120]"
                style={{ cursor: dragRef.current ? "grabbing" : "grab" }}
            >
                <div
                    style={{
                        transform: `translate(${canvas.panX}px, ${canvas.panY}px) scale(${canvas.zoom})`,
                        transformOrigin: "center center",
                        width: "100%",
                        height: "100%",
                    }}
                    className="flex items-center justify-center"
                >
                    <MermaidPreview
                        code={renderCode}
                        onSvgReady={(el) => { svgRef.current = el; }}
                    />
                </div>
            </div>

            <div className="border-t border-[#2d3136] bg-[#0F1629]">
                <button
                    onClick={() => setEditorOpen(!editorOpen)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-400 hover:bg-[#111827] hover:text-white"
                >
                    <Code2 className="h-3.5 w-3.5" />
                    <span>Mermaid-Code</span>
                    {editorOpen ? <ChevronDown className="ml-auto h-3.5 w-3.5" /> : <ChevronUp className="ml-auto h-3.5 w-3.5" />}
                </button>
                {editorOpen && (
                    <textarea
                        value={code}
                        onChange={(e) => onCodeChange(e.target.value)}
                        rows={8}
                        spellCheck={false}
                        className="w-full resize-y border-t border-[#2d3136] bg-[#0B1120] px-3 py-2 font-mono text-xs text-slate-200 focus:outline-none"
                    />
                )}
            </div>
        </div>
    );
}
```

- [ ] **Step 2: Wire into dashboard**

Edit `features/diagram-generator/components/diagram-dashboard.tsx`, ersetze den rechten-Spalten-Placeholder:

```tsx
<div className="flex min-w-0 flex-[3] flex-col bg-[#0B1120]">
    <CanvasPanel />
</div>
```

Und Import hinzufügen:

```tsx
import { CanvasPanel } from "./canvas-panel";
```

- [ ] **Step 3: Browser-Verifikation**

Run: `npm run dev`. In bestehender Session (aus Milestone 5) prüfen:
- Diagramm rendert rechts
- Zoom-Buttons funktionieren
- Drag verschiebt Diagramm
- Code-Editor öffnet/schließt sich
- Änderung im Editor wird nach ~500ms persistiert (Netzwerk-Tab: PATCH-Request)

- [ ] **Step 4: Commit**

```bash
git add features/diagram-generator/components/canvas-panel.tsx features/diagram-generator/components/diagram-dashboard.tsx
git commit -m "feat(diagram-generator): add canvas panel with pan/zoom and code editor"
```

---

## Milestone 7 — Exporte

### Task 7.1: Export-Utilities

**Files:**
- Create: `features/diagram-generator/lib/mermaid-export.ts`

- [ ] **Step 1: Write export utilities**

Write `features/diagram-generator/lib/mermaid-export.ts`:

```ts
function slugify(input: string): string {
    return input
        .toLowerCase()
        .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "diagramm";
}

function triggerDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

function cloneSvgWithDimensions(svgEl: SVGSVGElement, bg: "dark" | "transparent"): SVGSVGElement {
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    const bbox = svgEl.getBBox();
    const width = svgEl.viewBox.baseVal?.width || bbox.width || svgEl.clientWidth;
    const height = svgEl.viewBox.baseVal?.height || bbox.height || svgEl.clientHeight;
    clone.setAttribute("width", String(width));
    clone.setAttribute("height", String(height));
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");

    // Inline font-family so downloads look consistent outside the app
    const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
    style.textContent = `svg { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }`;
    clone.insertBefore(style, clone.firstChild);

    if (bg === "dark") {
        const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        rect.setAttribute("x", "0");
        rect.setAttribute("y", "0");
        rect.setAttribute("width", "100%");
        rect.setAttribute("height", "100%");
        rect.setAttribute("fill", "#0B1120");
        clone.insertBefore(rect, style.nextSibling);
    }

    return clone;
}

function serializeSvg(svg: SVGSVGElement): string {
    return new XMLSerializer().serializeToString(svg);
}

export function downloadSvg(svgEl: SVGSVGElement, title: string, diagramType: string, bg: "dark" | "transparent" = "transparent") {
    const clone = cloneSvgWithDimensions(svgEl, bg);
    const serialized = serializeSvg(clone);
    const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${serialized}`], { type: "image/svg+xml" });
    triggerDownload(blob, `${slugify(title)}-${diagramType}.svg`);
}

async function svgToPngBlob(svgEl: SVGSVGElement, bg: "dark" | "transparent", scale = 2): Promise<Blob> {
    const clone = cloneSvgWithDimensions(svgEl, bg);
    const serialized = serializeSvg(clone);
    const svgBlob = new Blob([serialized], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.crossOrigin = "anonymous";
    const width = Number(clone.getAttribute("width")) || 800;
    const height = Number(clone.getAttribute("height")) || 600;

    await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = (e) => reject(new Error(`SVG load failed: ${e}`));
        img.src = url;
    });

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context not available");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);

    return await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => b ? resolve(b) : reject(new Error("toBlob failed")), "image/png");
    });
}

export async function downloadPng(svgEl: SVGSVGElement, title: string, diagramType: string, bg: "dark" | "transparent" = "dark") {
    const blob = await svgToPngBlob(svgEl, bg, 2);
    triggerDownload(blob, `${slugify(title)}-${diagramType}.png`);
}

export async function copyPngToClipboard(svgEl: SVGSVGElement, bg: "dark" | "transparent" = "dark"): Promise<void> {
    const blob = await svgToPngBlob(svgEl, bg, 2);
    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
        throw new Error("Clipboard-API nicht unterstützt. Bitte PNG-Download verwenden.");
    }
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}

export function downloadMmd(code: string, title: string, diagramType: string) {
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    triggerDownload(blob, `${slugify(title)}-${diagramType}.mmd`);
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`

Expected: Keine Fehler. `ClipboardItem` und `Image` sind Browser-Globals — die TS-Libs von Next.js decken das ab.

- [ ] **Step 3: Commit**

```bash
git add features/diagram-generator/lib/mermaid-export.ts
git commit -m "feat(diagram-generator): add SVG/PNG/Clipboard/mmd export utilities"
```

---

### Task 7.2: Download-Buttons in Canvas-Panel

**Files:**
- Modify: `features/diagram-generator/components/canvas-panel.tsx`

- [ ] **Step 1: Add download-controls**

In `canvas-panel.tsx`:

1. Imports ergänzen:

```tsx
import { Download, Copy, FileDown, MoreVertical } from "lucide-react";
import { downloadSvg, downloadPng, copyPngToClipboard, downloadMmd } from "../lib/mermaid-export";
```

2. Am Anfang der Komponente neu: `const sessionTitle = ...` aus `useDiagramStore` lesen. Dafür im Store keine neue Funktion nötig — wir leiten den Titel aus der aktiven Session in der Sessions-Liste ab:

```tsx
const sessions = useDiagramStore((s) => s.sessions);
const diagramType = useDiagramStore((s) => s.diagramType);
const sessionTitle = sessions.find((s) => s.id === activeId)?.title ?? "Diagramm";
```

3. State für Background-Mode:

```tsx
const [bg, setBg] = useState<"dark" | "transparent">("dark");
const [menuOpen, setMenuOpen] = useState(false);
```

4. In der Toolbar (im `<div className="ml-auto flex gap-2">` Block) folgende Buttons einfügen:

```tsx
<button
    onClick={async () => {
        if (!svgRef.current) return;
        try { await copyPngToClipboard(svgRef.current, bg); alert("Als PNG in Zwischenablage kopiert."); }
        catch (e) { alert((e as Error).message); }
    }}
    className="flex items-center gap-1 rounded border border-[#2d3136] px-2 py-1 text-xs text-slate-300 hover:border-cyan-500 hover:text-white"
    title="PNG in Zwischenablage"
>
    <Copy className="h-3.5 w-3.5" /> Copy
</button>
<button
    onClick={async () => {
        if (!svgRef.current) return;
        await downloadPng(svgRef.current, sessionTitle, diagramType, bg);
    }}
    className="flex items-center gap-1 rounded border border-[#2d3136] px-2 py-1 text-xs text-slate-300 hover:border-cyan-500 hover:text-white"
    title="PNG herunterladen (2x)"
>
    <Download className="h-3.5 w-3.5" /> PNG
</button>
<button
    onClick={() => {
        if (!svgRef.current) return;
        downloadSvg(svgRef.current, sessionTitle, diagramType, bg);
    }}
    className="flex items-center gap-1 rounded border border-[#2d3136] px-2 py-1 text-xs text-slate-300 hover:border-cyan-500 hover:text-white"
    title="SVG herunterladen"
>
    <Download className="h-3.5 w-3.5" /> SVG
</button>
<div className="relative">
    <button
        onClick={() => setMenuOpen((v) => !v)}
        className="flex items-center gap-1 rounded border border-[#2d3136] px-2 py-1 text-xs text-slate-300 hover:border-cyan-500 hover:text-white"
        title="Mehr"
    >
        <MoreVertical className="h-3.5 w-3.5" />
    </button>
    {menuOpen && (
        <div className="absolute right-0 top-full z-20 mt-1 w-56 rounded-md border border-[#2d3136] bg-[#0F1629] p-2 shadow-lg">
            <button
                onClick={() => { downloadMmd(code, sessionTitle, diagramType); setMenuOpen(false); }}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-slate-300 hover:bg-[#111827] hover:text-white"
            >
                <FileDown className="h-3.5 w-3.5" />
                Mermaid-Source (.mmd)
            </button>
            <div className="mt-1 border-t border-[#2d3136] pt-1">
                <div className="px-2 py-1 text-[10px] uppercase tracking-wide text-slate-500">Hintergrund</div>
                {(["dark","transparent"] as const).map((b) => (
                    <button
                        key={b}
                        onClick={() => { setBg(b); setMenuOpen(false); }}
                        className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs ${bg === b ? "bg-cyan-500/20 text-cyan-200" : "text-slate-300 hover:bg-[#111827] hover:text-white"}`}
                    >
                        {b === "dark" ? "App-Dark (#0B1120)" : "Transparent"}
                    </button>
                ))}
            </div>
        </div>
    )}
</div>
```

- [ ] **Step 2: Browser-Verifikation**

Run `npm run dev`. In einer Session mit generiertem Diagramm:
- PNG-Button → Datei wird heruntergeladen
- SVG-Button → Datei wird heruntergeladen, öffnet sich in neuem Tab
- Copy → Alert "kopiert"; Einfügen in Word/Teams zeigt das Bild
- Kebab → `.mmd` Download + Hintergrund-Toggle wirkt beim nächsten Export

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`

Expected: Keine Fehler.

- [ ] **Step 4: Commit**

```bash
git add features/diagram-generator/components/canvas-panel.tsx
git commit -m "feat(diagram-generator): wire PNG/SVG/clipboard/mmd downloads"
```

---

## Milestone 8 — Landing-Tile, i18n, Responsive, Smoke-Test

### Task 8.1: Landing-Tile

**Files:**
- Modify: `features/landing/components/landing-page.tsx`

- [ ] **Step 1: Add tile entry**

In `features/landing/components/landing-page.tsx`, im `ALL_TILES`-Array nach der Zeile für `doc-generator` einfügen:

```ts
    { key: "diagram-generator", href: "/diagram-generator", icon: "\ud83d\udcca", tileKey: "diagramGenerator", color: "purple" },
```

(Unicode `\ud83d\udcca` = 📊.)

- [ ] **Step 2: Type-check + Browser**

Run: `npx tsc --noEmit`, `npm run dev`. `http://localhost:3000/de` → Dashboard zeigt neue Kachel "Diagram Generator" (wird i18n-Strings noch zeigen als `Tiles.diagramGenerator.title` wenn noch nicht übersetzt — das fixen wir in Task 8.2).

- [ ] **Step 3: Commit**

```bash
git add features/landing/components/landing-page.tsx
git commit -m "feat(diagram-generator): add dashboard tile"
```

---

### Task 8.2: i18n-Strings (de + en)

**Files:**
- Modify: `messages/de.json`
- Modify: `messages/en.json`

- [ ] **Step 1: Add German strings**

In `messages/de.json`, unter `Tiles`-Object neben `docGenerator` einfügen:

```json
"diagramGenerator": {
    "title": "Diagram Generator",
    "description": "Erstelle Mermaid-Diagramme per AI-Chat und exportiere sie in hoher Qualität als PNG, SVG oder in die Zwischenablage.",
    "cta": "Diagramm erstellen"
}
```

Zusätzlich am Ende des Top-Level-Objects (neben anderen Feature-Namespaces) einfügen (optional, falls nötig für UI-Texte — aktuell sind alle UI-Strings hard-coded im Component, Spec erlaubt das bis dritte Iteration):

```json
"DiagramGenerator": {
    "NewSession": "Neue Session",
    "SearchPlaceholder": "Sessions durchsuchen...",
    "NoSessions": "Noch keine Sessions.",
    "DescribeDiagram": "Beschreibe das Diagramm, das du erstellen möchtest."
}
```

- [ ] **Step 2: Add English mirror**

In `messages/en.json`, analog:

```json
"diagramGenerator": {
    "title": "Diagram Generator",
    "description": "Create Mermaid diagrams via AI chat and export them in high quality as PNG, SVG or to your clipboard.",
    "cta": "Create diagram"
}
```

```json
"DiagramGenerator": {
    "NewSession": "New session",
    "SearchPlaceholder": "Search sessions...",
    "NoSessions": "No sessions yet.",
    "DescribeDiagram": "Describe the diagram you want to create."
}
```

- [ ] **Step 3: Syntax-Check**

Run:
```bash
node -e "JSON.parse(require('fs').readFileSync('messages/de.json','utf8')); JSON.parse(require('fs').readFileSync('messages/en.json','utf8')); console.log('ok');"
```

Expected: `ok`.

- [ ] **Step 4: Browser-Check**

Run `npm run dev`. `http://localhost:3000/de` und `http://localhost:3000/en` → beide zeigen den Tile mit richtigem Text.

- [ ] **Step 5: Commit**

```bash
git add messages/de.json messages/en.json
git commit -m "feat(diagram-generator): add i18n strings"
```

---

### Task 8.3: Responsive Drawer (< 1024px)

**Files:**
- Modify: `features/diagram-generator/components/diagram-dashboard.tsx`

- [ ] **Step 1: Add drawer state + breakpoint handling**

Ersetze den Layout-Block in `diagram-dashboard.tsx`:

```tsx
import { Menu, MessagesSquare, Image as ImageIcon } from "lucide-react";
// ...

const [drawerOpen, setDrawerOpen] = useState(false);
const [mobileTab, setMobileTab] = useState<"chat" | "canvas">("chat");

// Update JSX return:
return (
    <div className="flex h-screen flex-col bg-[#0B1120] text-white">
        <header className="flex items-center gap-4 border-b border-[#2d3136] px-4 py-3 md:px-6">
            <button
                onClick={() => setDrawerOpen(true)}
                className="rounded p-1 text-slate-400 hover:bg-[#111827] hover:text-white md:hidden"
                title="Sessions"
            >
                <Menu className="h-5 w-5" />
            </button>
            <Link href="/" className="flex items-center gap-2 text-slate-400 hover:text-white">
                <ArrowLeft className="h-4 w-4" />
                <span className="hidden sm:inline">Zurück</span>
            </Link>
            <h1 className="text-lg font-semibold">Diagram Generator</h1>
            <div className="ml-auto flex gap-1 md:hidden">
                <button
                    onClick={() => setMobileTab("chat")}
                    className={`flex items-center gap-1 rounded px-2 py-1 text-xs ${mobileTab === "chat" ? "bg-cyan-500/20 text-cyan-200" : "text-slate-400"}`}
                ><MessagesSquare className="h-3.5 w-3.5" />Chat</button>
                <button
                    onClick={() => setMobileTab("canvas")}
                    className={`flex items-center gap-1 rounded px-2 py-1 text-xs ${mobileTab === "canvas" ? "bg-cyan-500/20 text-cyan-200" : "text-slate-400"}`}
                ><ImageIcon className="h-3.5 w-3.5" />Canvas</button>
            </div>
        </header>

        <div className="flex min-h-0 flex-1">
            {/* Desktop sidebar */}
            <div className="hidden w-[280px] flex-shrink-0 md:block">
                <SessionsSidebar />
            </div>

            {/* Mobile drawer */}
            {drawerOpen && (
                <div className="fixed inset-0 z-40 md:hidden">
                    <div className="absolute inset-0 bg-black/50" onClick={() => setDrawerOpen(false)} />
                    <div className="absolute left-0 top-0 h-full w-[280px] bg-[#0F1629]">
                        <SessionsSidebar />
                    </div>
                </div>
            )}

            <div className={`flex min-w-0 flex-[2] flex-col border-r border-[#2d3136] bg-[#0F1629] md:block ${mobileTab === "chat" ? "block" : "hidden"}`}>
                <ChatPanel />
            </div>
            <div className={`flex min-w-0 flex-[3] flex-col bg-[#0B1120] md:block ${mobileTab === "canvas" ? "block" : "hidden"}`}>
                <CanvasPanel />
            </div>
        </div>
    </div>
);
```

Stelle sicher, dass `useState` importiert ist (`import { useEffect, useState } from "react";`).

- [ ] **Step 2: Browser-Check (responsive)**

Run `npm run dev`. In DevTools auf Mobile-Viewport (≤ 768px) schalten:
- Hamburger öffnet Drawer mit Sessions
- Tabs "Chat" / "Canvas" wechseln sichtbaren Bereich
- Desktop ≥ 1024px zeigt wieder alle 3 Spalten

- [ ] **Step 3: Commit**

```bash
git add features/diagram-generator/components/diagram-dashboard.tsx
git commit -m "feat(diagram-generator): responsive drawer + mobile tabs"
```

---

### Task 8.4: Screenshot-Smoke-Test erweitern

**Files:**
- Modify: `test-login.mjs`

- [ ] **Step 1: Inspect current script**

Run:
```bash
head -40 test-login.mjs
```

Expected: ES-Module-Playwright-Script mit einer Liste getesteter Routen. Finde das Array mit Routen (z.B. `const ROUTES = [...]`).

- [ ] **Step 2: Add diagram-generator**

Im Routes-Array `/de/diagram-generator` einfügen (analog zur Schreibweise der existierenden Einträge — ggf. mit Objekt `{ path, name }`).

Falls die Struktur z.B. so aussieht:

```js
const ROUTES = [
    { path: "/de", name: "dashboard" },
    { path: "/de/factory", name: "factory" },
    // ...
];
```

Einfügen:

```js
    { path: "/de/diagram-generator", name: "diagram-generator" },
```

- [ ] **Step 3: Run screenshot test**

Dev-Server muss laufen. Dann:

```bash
node test-login.mjs http://localhost:3000
```

Expected: Screenshot in `screenshots/diagram-generator.png` erzeugt, zeigt die 3-Spalten-UI.

- [ ] **Step 4: Commit**

```bash
git add test-login.mjs screenshots/
git commit -m "chore(diagram-generator): include route in smoke screenshot script"
```

---

### Task 8.5: Finale End-to-End Verifikation

- [ ] **Step 1: Build check**

Run:
```bash
npm run build
```

Expected: Build läuft ohne Fehler durch. Warnings (z.B. aus anderen Features) ignorieren, neue Fehler NICHT.

- [ ] **Step 2: End-to-End Szenario im Browser**

Dev-Server starten, manuell durchspielen:

1. Dashboard → Kachel "Diagram Generator" klicken → navigiert zu `/de/diagram-generator`
2. Neue Session anlegen
3. "Erstelle Sequenzdiagramm für Login-Flow" senden → AI generiert, Canvas zeigt Diagramm
4. Im Code-Editor einen Knoten umbenennen → nach 500ms: Canvas updatet, Netzwerk-Tab zeigt PATCH
5. PNG-Download → PNG öffnet sich, dunkler Hintergrund
6. Background auf "Transparent" switchen, erneut SVG-Download → transparent
7. Copy-Button → Einfügen in Word/Teams zeigt das Bild
8. `.mmd` Download → Text-Datei enthält nur den Mermaid-Code
9. Sidebar: Umbenennen klappt, Session-Titel wird gespeichert
10. Neue Session anlegen, Suche in Sidebar findet sie nach Titel
11. Session löschen → ist weg
12. Mobile-Viewport: Drawer öffnet, Tabs wechseln

- [ ] **Step 3: PR erstellen**

```bash
git push -u origin feature/diagram-generator
gh pr create --title "feat: diagram generator (AI-chat → Mermaid with high-quality downloads)" --body "$(cat <<'EOF'
## Summary
- Neues Feature `diagram-generator`: AI-Chat zu Mermaid-Diagrammen
- Persistierte Sessions (user-scoped), 3-Spalten-Layout analog Mermaid Live Editor
- Direkter Code-Editor + Live-Preview mit Zoom/Pan
- Downloads: PNG (2x), SVG, Copy-to-Clipboard, .mmd (mit Hintergrund-Toggle)
- Multi-Modell Support (Default `azure-openai`, alle Modelle aus `AVAILABLE_MODELS`)

## Migration
Vor Merge auf Staging/Prod: `shared/lib/db/migrations/015_diagram_generator.sql` manuell ausführen.

## Test plan
- [ ] Dashboard-Kachel erscheint, navigiert zu `/diagram-generator`
- [ ] Session anlegen, Prompt senden, Diagramm erscheint im Canvas
- [ ] Code-Editor-Änderung persistiert (PATCH)
- [ ] PNG / SVG / Clipboard / .mmd Downloads funktionieren
- [ ] Background Toggle (dark/transparent) wirkt
- [ ] Sidebar: Umbenennen, Löschen, Suche
- [ ] Mobile-Viewport: Drawer + Tabs
- [ ] Migration auf Staging angewendet, Feature-Zugriff für Test-User funktioniert

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

Expected: PR-URL wird zurückgegeben.

---

## Self-Review (post-planning)

**Spec coverage:**

| Spec-Abschnitt | Task |
|---|---|
| Feature-Ordner-Struktur | 1.2 |
| Routes (page, APIs) | 1.2, 3.2–3.5 |
| Dashboard-Tile | 8.1 |
| DB-Tabellen (sessions, messages) | 1.4 (SQL), 2.1 (Client) |
| Manual code edits → PATCH current_code | 6.2 |
| UI 3-Spalten | 4.3, 6.2 (canvas), 5.1 (chat) |
| Sidebar (Suche, Neu, Rename, Delete, Badge, Zeit) | 4.2 |
| Chat (streaming, chip ersetzt Code-Block) | 5.1 |
| Canvas (Zoom/Pan, Code-Editor) | 6.2 |
| Empty + Responsive | 4.3, 8.3 |
| System-Prompt, Request-Flow, Titel-Generation, Fehler | 3.1, 3.5 |
| Diagram-Type-Detection | 2.2 |
| Mermaid-Init (dark theme, securityLevel loose) | 6.1 |
| Exports PNG/SVG/Clipboard/.mmd + Hintergrund | 7.1, 7.2 |
| State-Management (Zustand) | 4.1 |
| Permissions (Tile-Access, Ownership) | 1.3 (tile-access), 2.1 (scope in queries), 3.2–3.5 (resolveUser) |
| i18n | 8.2 |
| Test-Strategie (Screenshot + Build) | 8.4, 8.5 |

Alle Spec-Punkte abgedeckt.

**Placeholder scan:** Keine TBDs / TODOs / "später" im Plan.

**Type consistency:** `DiagramSession`, `DiagramMessage`, `DiagramType` werden aus `features/diagram-generator/lib/types.ts` konsistent in allen Files importiert. Client-Funktionen (`listSessionsForUser`, `createSession`, `getSessionById`, `updateSession`, `deleteSession`, `listMessagesForSession`, `insertMessage`) bleiben durchgängig gleich benannt.

**Known deviations from superpowers TDD guidance:** Das Projekt hat keine Test-Suite (per `CLAUDE.md`). Stattdessen nutzt jede Task konkrete Verifikationen: `npx tsc --noEmit`, `curl`-Aufrufe, `npm run dev` + Browser-Check, `npm run build`. Das ersetzt den klassischen `pytest`-Schritt.
