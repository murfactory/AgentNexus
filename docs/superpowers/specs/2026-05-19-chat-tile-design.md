# Chat-Tile — Design

**Status:** Spec (Brainstorming abgeschlossen)
**Datum:** 2026-05-19
**Tile-Key:** `chat`
**Route:** `/chat`
**Feature-Ordner:** `features/chat/`

## Ziel

Ein Allzweck-Chat-Tile in der Nexus-App nach Vorbild ChatGPT / Claude, das den verstreuten "Chat mit Kontext"-Bedarf der RSM-Belegschaft an einer Stelle bündelt. Konkret:

- Frei chatten mit dem Default-LLM (Foundry, via Managed Identity wie überall)
- Sources an einen Thread anhängen — Kundenhub-Notebooks, interne Code-Repos, Dateien — analog NotebookLM-/Gemini-Source-Logik
- Nexus-MCP-Tools automatisch verfügbar
- Per Thread weitere kuratierte MCP-Server (DevOps, Business Central, …) togglebar
- ChatGPT-typische Thread-Historie mit Sidebar
- Tile-Sichtbarkeit & Freischaltung über bestehende Admin-Tile-Permission-Matrix

## Nicht-Ziele (MVP)

- Keine User-self-service MCP-Server-Registrierung (nur Admin-kuratierte Liste)
- Keine Embedding-/Vector-Index für angehängte Dateien (Files werden nur per Volltext + multimodal mitgeschickt, max 10 MB)
- Keine Workspace-weite Datei-Bibliothek (Attachments sind thread-scoped)
- Keine ad-hoc Git-URL-Eingabe für Repos (nur Admin-kuratierte Liste in `ChatKnownRepos`)
- Kein Per-Message-Source-Toggle (Sources gelten pro Thread)

## Konsolidierung mit Kundenhub-Chat

Der bestehende Kundenhub-Chat-Embed wird durch das Chat-Tile ersetzt:

- `CustomerChatEmbed.tsx` und seine Mounts auf der Kundenhub-Kundendetailseite werden entfernt
- HTTP-Route `app/api/chat/route.ts` wird gelöscht
- Die pure Funktion `executeChat()` aus dieser Route wandert nach `shared/lib/ai/customer-rag.ts`, weil MCP-Tool `mcp_ask` aus `shared/lib/mcp/tools/knowledge.ts` sie weiterhin braucht
- Kundenhub bleibt für **Notebook-/Source-Management** (Kunden anlegen, Dokumente in Customer-Index uploaden, Patterns pflegen)
- Auf der Kundenhub-Kundendetailseite ersetzt ein Button "Im Chat öffnen" den alten Embed: POST `/api/chat/threads` mit `initialSources: [{ type: "customer", ref: slug }]` → redirect nach `/chat/[threadId]`

## Architektur-Übersicht

### Komponenten

```
features/chat/
  components/
    chat-page.tsx              # /chat root, Layout-Shell, Sidebar + Thread-Area
    thread-sidebar.tsx         # Thread-Liste, gruppiert nach Datum
    thread-view.tsx            # Active Sources Chips + Message-History + Composer
    message-list.tsx           # Streaming Message-Anzeige inkl. Tool-Cards
    composer.tsx               # Eingabefeld + "+"-Menü + Modell-Picker + MCP-Toggle-Zahnrad
    source-picker-menu.tsx     # "+"-Popover (Kunde / Repo / File)
    source-chip.tsx            # Chip mit Icon, Label, Remove
    mcp-toggle-panel.tsx       # Zahnrad-Popover mit Checkboxen pro Server
    model-picker.tsx           # Dropdown (gleicher Pattern wie Diagram Generator)
  lib/
    chat-store.ts              # Zustand-Store (active threadId, sources, mcp toggles, optimistic messages)
    streaming.ts               # Fetch-Reader + TextDecoder-Helper, wiederverwendet Pattern aus CustomerChatEmbed
    tool-assembly.ts           # Baut ToolSet für streamText (siehe Sektion "Tool-Assembly")

app/[locale]/chat/page.tsx     # Route-Entry mit requireTileAccess, lädt features/chat/components/chat-page

app/api/chat/                  # Neue Routen (alte /api/chat ist im Cleanup gelöscht)
  threads/route.ts
  threads/[id]/route.ts
  threads/[id]/messages/route.ts
  threads/[id]/sources/route.ts
  threads/[id]/sources/[sourceId]/route.ts
  threads/[id]/mcp-servers/route.ts
  threads/[id]/mcp-servers/[mcpServerId]/route.ts
  attachments/route.ts
  attachments/[id]/route.ts
  sources/customers/route.ts
  sources/repos/route.ts
  mcp-servers/available/route.ts

app/api/admin/chat/
  mcp-servers/route.ts
  mcp-servers/[id]/route.ts
  mcp-servers/[id]/test/route.ts
  repos/route.ts
  repos/[id]/route.ts
  repos/[id]/verify/route.ts

app/[locale]/admin/chat/
  mcp-servers/page.tsx
  repos/page.tsx

shared/lib/ai/
  customer-rag.ts              # Neu — executeChat() + Typen, aus alter /api/chat/route.ts gehoben
```

## Datenmodell

Neue Tabellen, Migrationen `052_chat_tile_core.sql`, `053_chat_tile_admin_registries.sql`. Höchste bestehende Migration im Repo: `051_audit_log_v2.sql`.

### Kern (Threads & Messages)

`ChatThreads`
- `id UNIQUEIDENTIFIER PK DEFAULT NEWID()`
- `user_id INT FK → Users.id`
- `title NVARCHAR(200) NULL` — auto-generiert aus erster User-Message via `getModelFor("intent")`, später editierbar
- `model NVARCHAR(100) NOT NULL` — gewähltes Foundry-Deployment, Default beim Create = `getModelFor("chat")`
- `created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()`
- `updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()`
- `last_message_at DATETIME2 NULL` — Sortier-Key für Sidebar
- Index auf `(user_id, last_message_at DESC)` für Sidebar-Abfragen

`ChatMessages`
- `id UNIQUEIDENTIFIER PK`
- `thread_id FK → ChatThreads.id ON DELETE CASCADE`
- `role NVARCHAR(20) NOT NULL` — `user` / `assistant` / `tool`
- `content NVARCHAR(MAX) NOT NULL` — JSON im AI-SDK-`parts`-Format (Text, ToolCalls, ToolResults)
- `created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()`
- Index auf `(thread_id, created_at ASC)` für History-Abruf

### Sources

`ChatThreadSources`
- `id UNIQUEIDENTIFIER PK`
- `thread_id FK → ChatThreads.id ON DELETE CASCADE`
- `source_type NVARCHAR(20) NOT NULL` — `customer` / `repo` / `file`
- `source_ref NVARCHAR(200) NOT NULL` — customer-slug bzw. repo-id bzw. attachment-id (als String)
- `label NVARCHAR(200) NOT NULL` — UI-Anzeige, zum Persistenz-Zeitpunkt resolved (Kundenname / Repo-Name / Dateiname)
- `added_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()`
- Unique-Constraint `(thread_id, source_type, source_ref)` — keine Duplikate

`ChatAttachments`
- `id UNIQUEIDENTIFIER PK`
- `thread_id FK → ChatThreads.id ON DELETE CASCADE` — Attachments sind streng thread-scoped (MVP, keine Workspace-Bibliothek)
- `user_id INT FK` — für Quota-Tracking
- `blob_url NVARCHAR(500) NOT NULL` — Azure Blob URL (Storage Account `rsm-nxs-prd-attachments` oder ähnlich; Setup-Doku separat)
- `mime NVARCHAR(100) NOT NULL`
- `size_bytes BIGINT NOT NULL`
- `original_filename NVARCHAR(255) NOT NULL`
- `extracted_text NVARCHAR(MAX) NULL` — Text aus PDF/docx/txt/md/csv; bei Bildern NULL
- `created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()`

### Admin-Curated Registries

`ChatExternalMcpServers`
- `id UNIQUEIDENTIFIER PK`
- `[key] NVARCHAR(50) NOT NULL UNIQUE` — Slug, z.B. `devops`, `bc`
- `name NVARCHAR(200) NOT NULL`
- `transport NVARCHAR(30) NOT NULL` — `streamable-http` / `sse` / `stdio` (stdio nur sinnvoll für Server-side-spawned Prozesse, erstmal nicht im UI exponiert)
- `url NVARCHAR(500) NOT NULL`
- `auth_type NVARCHAR(20) NOT NULL` — `bearer` / `api-key` / `none`
- `auth_secret_ref NVARCHAR(200) NULL` — Key-Vault-Secret-Name; nur gesetzt wenn `auth_type != none`
- `is_enabled BIT NOT NULL DEFAULT 1`
- `created_at`, `updated_at`

Begründung separate Tabelle (statt Reuse von `SwarmMcpConnections`): Swarm und Chat-Tile haben unterschiedliche Access-Modelle (Swarm pro Workflow-Definition, Chat pro User-Thread) und unterschiedliche Lifecycle-Ownership (Swarm-Connection wird vom Workflow-Autor gesetzt, Chat-Server vom Plattform-Admin). Codeshare passiert auf Tool-Assembly-Ebene (gleiche `experimental_createMCPClient`-Helper), nicht auf DB-Ebene.

`ChatKnownRepos`
- `id UNIQUEIDENTIFIER PK`
- `[key] NVARCHAR(50) NOT NULL UNIQUE`
- `name NVARCHAR(200) NOT NULL`
- `source NVARCHAR(20) NOT NULL` — `github` / `devops`
- `owner NVARCHAR(200) NOT NULL`
- `repo_name NVARCHAR(200) NOT NULL`
- `default_branch NVARCHAR(100) NOT NULL DEFAULT 'main'`
- `kind NVARCHAR(30) NOT NULL` — `customer-app` / `bc-extension`
- `is_enabled BIT NOT NULL DEFAULT 1`
- `created_at`, `updated_at`

### Per-Thread Opt-In

`ChatThreadMcpServers`
- `thread_id FK → ChatThreads.id ON DELETE CASCADE`
- `mcp_server_id FK → ChatExternalMcpServers.id ON DELETE CASCADE`
- `added_at`
- PK `(thread_id, mcp_server_id)`

Nexus-MCP ist **immer aktiv** und wird nicht in dieser Tabelle persistiert.

### RLS

Threads, Messages, Sources, Attachments laufen über `withRlsContext(userId)` analog zu Workspace-Tabellen (siehe `shared/lib/db/workspace-client.ts`). Admin-Registries sind global lesbar (für `/api/chat/sources/repos` etc.), Schreibzugriff nur für `role === "admin"` via Server-Check in den Admin-Routen.

## UI-Layout

Route `/chat`, Full-Screen-Shell `h-[calc(100vh-3.5rem-2.5rem)]` (TopBar + FeedbackFooter abziehen, siehe Page-Layout-Contract).

```
┌─────────────────────────────────────────────────────────────────┐
│ TopBar (global): [←] Chat                          [User] [⚙]   │
├──────────────┬──────────────────────────────────────────────────┤
│  Sidebar     │  Thread-Area                                     │
│  (260px)     │                                                  │
│              │  ┌─ Active Sources (Chips) ───────────────┐      │
│  + Neuer     │  │ 📁 Kunde XY · 📦 Repo BC-ext · 📄 ...   │      │
│    Chat      │  └─────────────────────────────────────────┘     │
│              │                                                  │
│  ─ Heute ─   │   [Message-History scrollable]                   │
│  Thread 1    │                                                  │
│  Thread 2    │  ┌──────────────────────────────────────────┐    │
│              │  │ [+] [Modell ▼ gpt-5.4-1] [⚙ MCP] [→]    │    │
│  ─ Gestern ─ │  │  Frag mich was…                          │    │
│  Thread 3    │  └──────────────────────────────────────────┘    │
└──────────────┴──────────────────────────────────────────────────┘
```

### Sidebar

- "+ Neuer Chat"-Button oben
- Threads gruppiert nach Datum: Heute / Gestern / Diese Woche / Älter, jeweils absteigend nach `last_message_at`
- Pro Thread-Zeile: Titel (truncate) + Hover-Aktionen (✏ Umbenennen, 🗑 Löschen)
- Mobile: Sidebar als Overlay collapsible

### Source-Chips

- Über der Message-History, klein, mit Icon je Typ (📁 Kunde, 📦 Repo, 📄 File)
- Click → Tooltip mit Details (Index-Name, Branch, Dateigröße)
- "✕" entfernt aus Thread (DELETE `/api/chat/threads/[id]/sources/[sourceId]`)
- Bei Thread ohne Sources: Hinweis-Block "Tipp: Füge per + Quellen (Kunde, Repo, Datei) hinzu, um den Kontext zu erweitern."

### "+"-Menü (Composer)

Click öffnet Popover mit 3 Optionen:

1. **Kundenhub-Notebook** → Dialog mit Kunden-Such-Liste aus `/api/chat/sources/customers` (RLS-gefiltert) → Auswahl POST `/api/chat/threads/[id]/sources` mit `type=customer`
2. **Code-Repo** → Dialog mit Liste aus `/api/chat/sources/repos` (enabled `ChatKnownRepos`) → POST mit `type=repo`
3. **Datei hochladen** → Native File-Picker (Multi-Select), MIME-Whitelist client-side, Upload nach POST `/api/chat/attachments` → automatisch als `type=file`-Source eingehängt

### MCP-Toggle (Zahnrad neben Modell-Picker)

Click öffnet Popover mit Checkboxen für alle enabled `ChatExternalMcpServers`. Toggle schreibt in `ChatThreadMcpServers`. Nexus-MCP wird als grauer "(immer aktiv)"-Hinweis oben angezeigt, nicht togglebar.

### Modell-Picker

Dropdown im Composer (zwischen "+" und Send-Button). Optionen aus `AVAILABLE_MODELS` (gleicher Mechanismus wie Diagram Generator). Auswahl persistiert sofort auf `ChatThreads.model` via PATCH `/api/chat/threads/[id]`.

### Streaming-UX

- Streaming-Lese-Pattern aus dem bisherigen `CustomerChatEmbed.tsx` übernehmen (vor dem Löschen extrahieren): `fetch().body.getReader()` + `TextDecoder`, Token-für-Token Render. Wandert nach `features/chat/lib/streaming.ts`.
- Tool-Calls inline: kleine Karte unter dem Assistenten-Output mit Tool-Name, Status-Indikator (🔄 Läuft / ✓ Erfolg / ✗ Fehler), Collapse/Expand für Args + Result
- Knowledge-Citations: bei Tool-Calls vom Typ `searchCustomerKnowledge` werden die Sources unter der Assistant-Message als Citation-Liste angezeigt (Pattern aus altem Kundenhub-Embed übernommen)

## Tool-Assembly

Beim Streaming-Call `POST /api/chat/threads/[id]/messages` wird das ToolSet wie folgt aufgebaut (Code in `features/chat/lib/tool-assembly.ts`):

### 1. Nexus-MCP-Tools (immer an, in-process)

Kein HTTP-Loop zurück auf den eigenen MCP-Endpoint. Tools werden direkt aus `shared/lib/mcp/tools/index.ts` importiert und als Vercel-AI-SDK `tool({ description, parameters, execute })` eingewrappt. Im `execute` wird `dispatch()` aus `shared/lib/mcp/dispatch.ts` mit dem User-Auth-Context aufgerufen → Tile-Gate, Rate-Limit und Audit bleiben aktiv.

Tile-Filter beim Assembly: Tools, deren benötigtes Tile dem User nicht zugewiesen ist (`tool-tile-map.ts`), werden gar nicht erst ins ToolSet aufgenommen. So gibt es keine Phantom-Tool-Calls die später abgewiesen werden.

### 2. Source-gebundene Tools

Pro Source-Eintrag im Thread:

- `customer` → Wrapper-Tool `search_customer_{slug}` (Wrapper um `executeChat()` aus `shared/lib/ai/customer-rag.ts`). Customer-Slug ist im Tool-Setup pre-bound, `description` enthält den Kunden-Namen für Tool-Routing-Klarheit.
- `repo` → Die Code-Tools aus dem Nexus-MCP (`list-files`, `read-file`, `search-code`, `find-symbol`, `find-references`, `get-source`) werden als zusätzliche Variante mit pre-bound `repoKey` exposed. Die Tool-Handler in `shared/lib/mcp/tools/knowledge.ts` müssen einen `repoKey`-Parameter akzeptieren, der das Repo-Targeting steuert. Verifizieren beim Plan-Schritt: ob diese Tools heute schon repo-aware sind oder ein Adapter nötig ist.
- `file` → Kein Tool. Stattdessen direkter Context-Inject: Text-Anhänge werden vor dem `streamText`-Call als zusätzlicher `system`-Message-Block angehängt ("Angehängte Dokumente:\n\n## datei.pdf\n…"); Bilder werden als multimodale `image`-Parts in die User-Message gemerged (`shared/lib/ai/ai-service.ts` kann das schon).

### 3. Externe MCP-Tools

Für jeden Eintrag in `ChatThreadMcpServers` (joined mit enabled `ChatExternalMcpServers`):

- Verbindung pro Request via `experimental_createMCPClient` (AI-SDK), Pattern aus `features/swarm/lib/mcp-bridge.ts`
- Auth-Secret-Resolve aus Key Vault über `auth_secret_ref`
- Tools werden mit Server-Key prefixed gemerged: `devops_create_workitem`, `bc_query_object`
- Connection bleibt für die Dauer des Streaming-Requests offen, wird in `finally` geschlossen
- Fehlertoleranz: Wenn ein Server beim Connect failt → Server wird übersprungen, Warnung wird im Stream als Inline-Notice gerendert ("⚠ MCP-Server `devops` nicht erreichbar — Tools deaktiviert für diese Antwort"), die anderen Tools laufen weiter

### Streaming-Aufruf

```ts
const result = await streamText({
  model: getVercelAIModel(thread.model),
  messages: buildMessages(history, sources, attachments, newUserText),
  tools: assembledTools,
  toolChoice: "auto",
  maxSteps: 15,
  system: buildSystemPrompt(thread, sources),
});
```

System-Prompt enthält:
- RSM-Solution-Nexus-Kurz-Kontext (Rolle des Assistenten, deutsche Sprache als Default)
- Aktive Sources als Bullet-Liste mit Hinweis welches Tool welche Source bedient
- Liste der verfügbaren externen MCP-Server mit Kurzbeschreibung

## API-Routen

Alle Routen mit `requireTileAccess("chat")` an erster Stelle, alle Schreibzugriffe RLS-gekapselt.

### User-Routen

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/api/chat/threads` | Liste eigener Threads, sortiert nach `last_message_at desc` |
| POST | `/api/chat/threads` | Neuer Thread; Body `{ title?, model?, initialSources? }` |
| GET | `/api/chat/threads/[id]` | Thread-Detail (Meta, Sources, aktive MCP-Toggles) |
| PATCH | `/api/chat/threads/[id]` | Rename / Modell wechseln |
| DELETE | `/api/chat/threads/[id]` | Thread + Cascaded löschen |
| GET | `/api/chat/threads/[id]/messages` | History |
| POST | `/api/chat/threads/[id]/messages` | **Streaming-Endpoint** (SSE) |
| POST | `/api/chat/threads/[id]/sources` | Source hinzufügen |
| DELETE | `/api/chat/threads/[id]/sources/[sourceId]` | Source entfernen |
| POST | `/api/chat/threads/[id]/mcp-servers` | Externen MCP aktivieren |
| DELETE | `/api/chat/threads/[id]/mcp-servers/[mcpServerId]` | Deaktivieren |
| POST | `/api/chat/attachments` | File-Upload (multipart) |
| GET | `/api/chat/attachments/[id]` | Signed Blob-URL für Download |
| GET | `/api/chat/sources/customers` | Verfügbare Kunden (RLS) |
| GET | `/api/chat/sources/repos` | Enabled `ChatKnownRepos` |
| GET | `/api/chat/mcp-servers/available` | Enabled externe MCPs |

### POST `/api/chat/threads/[id]/messages` — Ablauf

1. Auth + Tile-Check + Thread-Owner-Check
2. Lade Thread + Sources + aktive MCP-Toggles + Message-History
3. Body validieren `{ text: string, attachmentIds?: string[] }`
4. User-Message inkl. ggf. Attachment-Refs als Row in `ChatMessages` persistieren
5. ToolSet assemblieren (siehe oben)
6. `streamText`-Call, Streaming-Response zurück
7. Beim Stream-Ende: finale Assistant-Message (inkl. Tool-Calls als AI-SDK-`parts`) in `ChatMessages` persistieren, `ChatThreads.last_message_at` updaten
8. Wenn Thread bisher keinen Titel hat → Fire-and-forget kleiner Modell-Call (`getModelFor("intent")`) mit den ersten 2 Messages, generiert 3-5-Wort-Titel, PATCH auf `ChatThreads.title`

### POST `/api/chat/attachments` — Ablauf

1. Multipart-Form-Body: Datei + `threadId`
2. MIME + Size validieren (Whitelist: `application/pdf`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`, `text/plain`, `text/markdown`, `text/csv`, `image/png`, `image/jpeg`, `image/webp`; ≤ 10 MB)
3. Upload nach Azure Blob: Path `attachments/{userId}/{uuid}-{filename}` (siehe `docs/projektplaner-blob-setup.md` für Account-Provisioning-Pattern)
4. Synchron Text-Extraktion: `pdf-parse` für PDF, `mammoth` für docx, plain für txt/md/csv; Bilder skip → `extracted_text = NULL`
5. Insert in `ChatAttachments`
6. Auto-Insert `ChatThreadSources` mit `type=file`, `source_ref=attachmentId`, `label=original_filename`
7. Return `{ attachmentId, sourceId }`

### Admin-Routen

| Methode | Pfad | Zweck |
|---|---|---|
| GET/POST | `/api/admin/chat/mcp-servers` | Liste / Anlegen |
| GET/PATCH/DELETE | `/api/admin/chat/mcp-servers/[id]` | Detail / Update / Delete |
| POST | `/api/admin/chat/mcp-servers/[id]/test` | Test-Connection: `experimental_createMCPClient` → `listTools` → zurück Tool-Namen oder Fehler |
| GET/POST | `/api/admin/chat/repos` | Liste / Anlegen |
| GET/PATCH/DELETE | `/api/admin/chat/repos/[id]` | Detail / Update / Delete |
| POST | `/api/admin/chat/repos/[id]/verify` | Repo-Access-Check via DevOps-/GitHub-API |

Alle Admin-Routen prüfen `session.user.role === "admin"` server-side; Pages prüfen das zusätzlich client-side für defense-in-depth (Page-Layout-Contract Punkt 7).

## Tile-Registrierung & Freischaltung

1. Eintrag in `shared/lib/tiles/tile-registry.ts`:
   ```ts
   {
     key: "chat",
     label: "Chat",
     description: "Allzweck-Chat mit Quellen-Anhang (Kunde, Repo, Datei) und MCP-Tools",
     hasLlm: true,
   }
   ```
2. Eintrag in `ROUTE_TILE_MAP` in `shared/lib/auth/tile-access.ts`:
   ```ts
   { prefix: "/api/chat", tileKey: "chat" }
   ```
3. `requireTileAccess("chat")` an allen neuen `/api/chat/...`-Routen und in `app/[locale]/chat/page.tsx`
4. i18n-Keys in `messages/de.json` + `messages/en.json`:
   - `Chat.title`, `Chat.newChat`, `Chat.empty.title`, `Chat.empty.hint`, `Chat.sources.customer`, `Chat.sources.repo`, `Chat.sources.file`, `Chat.composer.placeholder`, etc.
5. Tile-AI-Config-Default in `tile-ai-config`-Table: Modell = `gpt-5.4-1`, Temperatur sinnvoll für allgemeinen Chat-Use

Tile-Sichtbarkeit & User-Access laufen automatisch über die bestehende Admin-Tile-Permission-Matrix (`/admin/users`) und über das bestehende User-Settings-Toggle für sichtbare Kacheln. Kein extra Mechanismus.

## Cleanup: Kundenhub-Chat → Chat-Tile-Migration

In separater Cleanup-Phase **innerhalb des selben PRs** (sonst bricht der MCP `mcp_ask`-Tool):

1. `executeChat()`, `StructuredSource`-Type, `TextSink`-Type aus `app/api/chat/route.ts` extrahieren nach `shared/lib/ai/customer-rag.ts`. Reine Function, kein NextRequest.
2. `shared/lib/mcp/tools/knowledge.ts`: `mcp_ask`-Handler auf neuen Import umstellen.
3. Smoke-Test: `mcp_ask` mit Test-Customer-Slug ausführen → Antwort + Sources kommen weiter.
4. `features/knowledge/components/customer/CustomerChatEmbed.tsx` löschen.
5. Alle Mounts entfernen (grep nach `CustomerChatEmbed`). Auf der Kundenhub-Kundendetailseite stattdessen Button "Im Chat öffnen" platzieren, der POST `/api/chat/threads { initialSources: [{type:"customer", ref:slug}] }` macht und nach `/chat/[threadId]` redirected.
6. `app/api/chat/route.ts` löschen.
7. Sicherstellen, dass der alte `ROUTE_TILE_MAP`-Eintrag mit `prefix: "/api/chat"` → `tileKey: "knowledge"` entfernt ist; das neue Mapping `tileKey: "chat"` (siehe Tile-Registrierung Schritt 2) ist der Ersatz.

Kein DB-Cleanup nötig — der alte Embed war stateless.

## Sicherheit

- File-Uploads: MIME-Whitelist, Size-Limit 10 MB, virus-scan nicht im MVP (kein bestehender Pattern in der App; wenn nötig später als Hook)
- Externe MCP-Auth-Secrets: ausschließlich Key-Vault-Refs in der DB, nie Plaintext
- Admin-Routen: doppelter Server-Check (Tile-Access + Role-Admin)
- Rate-Limiting: Streaming-Endpoint nutzt vorhandenen Quota-Manager (`checkQuota` / `trackUsage` wie `/api/chat` heute schon)
- RLS-Context: jeder Thread-Read schreibt `withRlsContext(userId)` vor Query

## Offene Fragen für Implementierungs-Plan

Diese werden im writing-plans-Schritt geklärt:

- Sind die Nexus-MCP-Code-Tools (`list-files` etc.) heute schon repo-aware oder muss ein `repoKey`-Adapter rein? Verifizieren in `shared/lib/mcp/tools/knowledge.ts`.
- Storage Account für `ChatAttachments` — existiert dafür schon einer (siehe `docs/projektplaner-blob-setup.md`-Pattern) oder muss neu provisioniert werden? Falls neu, Setup-Doku analog erstellen.
- Welche Foundry-Deployments sollen im Modell-Picker default sichtbar sein? Liste aus `AVAILABLE_MODELS` filtern.
- Tile-Permission-Default für `chat` bei neuen Usern: an oder aus? Empfehlung an, weil generisch nützlich.
