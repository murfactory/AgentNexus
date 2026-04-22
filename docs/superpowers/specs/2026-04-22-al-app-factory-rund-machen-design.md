# AL App Factory — Rund machen — Design

**Datum:** 2026-04-22
**Status:** Spec
**Scope:** Polish-Pass der AL App Factory für breitere interne Beraternutzung (~10 User). In drei Milestones: Persistence, UX-Polish, Reliability + Tests. Bewusst ohne Azure-Foundry-Migration (eigene Session).

## Ziel

Die AL App Factory hat seit dem New-vs-Extend-Feature (PR #49, 2026-04-20) das richtige Gerüst: Consultant → Proposal → Code, Blueprint als Source-of-Truth mit `idRegistry`, Extend-Mode für bestehende Apps. Aber: Sessions liegen nur in `localStorage`, UI-Strings sind teils hardcodiert, Validation-Auto-Fixes sind nicht verdrahtet, Error-Messages sind generisch, `create-app/route.ts` hat einen hardcoded `/tmp/al-gen`-Pfad (Windows-broken), keine Unit-Tests.

Ziel: Das Feature so weit polieren, dass 5–15 interne RSM-Berater ohne AL-Tiefe es produktiv nutzen können — mit wiederfindbaren Sessions, klaren Fehlermeldungen, auto-korrigierbaren Validation-Issues und stabilem Build-Pfad.

## Nicht-Ziele

- **Azure-Foundry-Migration** — eigene Session, betrifft `shared/lib/ai/ai-service.ts` + Anthropic-Fallbacks in `create-app/route.ts`.
- **Rate-Limiting, Audit-Log, Multi-Tenant** — bei ~10 internen Usern overkill.
- **Blueprint-Versionierung** — Git im generierten Repo übernimmt das.
- **API-Integration-Tests oder E2E-Tests** — nur Unit-Tests, auf reine Libs beschränkt.
- **Source-Code-Download** — `.app`-Download reicht.
- **Merge-Strategy konfigurierbar** — bleibt `squash`.
- **Session-Suche, Pagination, Archivansicht in Sidebar** — bei >50 Sessions später.
- **Auto-Migration bestehender `localStorage`-Sessions in die DB** — User beginnen frisch.
- **Platzhalter-TODOs in generierten Actions/Procedures** — separates Codegen-Paket.

## Nutzungskontext

Zielgruppe: RSM-Berater intern, ~5–15 Leute, meist ohne tiefes AL-Wissen. Wollen eigene Apps für Kunden-PoCs bauen, mehrfach pro Woche zu denselben Blueprints zurückkehren, im Team occasional teilen. Keine externen Kunden. Keine externe Customer-Exposure.

---

## Architektur — Milestone-übergreifend

### Datenmodell

Zwei neue Tabellen in `nexus-prod` (Staging ausgeschöpft laut Projekt-Memo, also direkt Prod via `/api/migrate`). Naming folgt dem bestehenden Muster der `DiagramSessions` / `DiagramMessages`-Tabellen (Migration 019): PascalCase-Tabellen, `user_id INT` FK auf `WorkspaceUsers(id)`, `is_shared BIT` statt Enum-String.

**Migration:** `shared/lib/db/migrations/026_al_factory_sessions.sql`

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
        mode            NVARCHAR(16)     NOT NULL,    -- 'new' | 'extend'
        target_repo     NVARCHAR(MAX)    NULL,        -- JSON: { owner, repo } für extend
        blueprint       NVARCHAR(MAX)    NULL,        -- JSON: ProposalBlueprint
        base_blueprint  NVARCHAR(MAX)    NULL,        -- JSON: ursprünglicher Blueprint (nur extend)
        is_shared       BIT              NOT NULL DEFAULT 0,
        last_build      NVARCHAR(MAX)    NULL,        -- JSON: { runId, repoUrl, repoOwner, repoName, status, completedAt }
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
        role        NVARCHAR(20)     NOT NULL,     -- 'user' | 'assistant' | 'system'
        content     NVARCHAR(MAX)    NOT NULL,
        metadata    NVARCHAR(MAX)    NULL,         -- JSON: { mode?, model?, ... }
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

JSON-Spalten (`target_repo`, `blueprint`, `base_blueprint`, `last_build`, `metadata`) werden mit `JSON.parse` / `JSON.stringify` (de)serialisiert — gleiche Konvention wie im Rest der App.

### Routing

- `/[locale]/al-app-factory` — Landing (unverändert sichtbar), aber Sidebar zeigt echte Sessions.
- `/[locale]/al-app-factory/sessions/[sessionId]` — Resume einer konkreten Session (Plural laut Page-Layout-Contract Regel 6).

Landing-Buttons („Neue App erstellen" / „App weiterentwickeln") legen erst via `POST /api/al-app-factory/sessions` eine Session an, dann Redirect zu `/al-app-factory/sessions/{id}`.

### API-Surface (neu)

Alle unter `app/api/al-app-factory/sessions/…`, alle hinter `requireTileAccess("al-app-factory")`.

| Methode | Route | Zweck |
|---|---|---|
| `GET`    | `/sessions?scope=mine\|team` | Sidebar-Listing. `mine`: eigene (nicht archiviert). `team`: `is_shared=1` von anderen Usern. |
| `POST`   | `/sessions` | Neue Session. Body: `{ mode, target_repo?, base_blueprint? }`. Antwort: `{ id }`. |
| `GET`    | `/sessions/[id]` | Volle Session + letzte ~50 Messages. Authz: Owner ODER `is_shared=1`. |
| `PATCH`  | `/sessions/[id]` | Update `title`, `blueprint`, `is_shared`, `last_build`. Nur Owner. |
| `POST`   | `/sessions/[id]/messages` | Message appenden: `{ role, content, metadata? }`. Nur Owner. |
| `DELETE` | `/sessions/[id]` | Soft-delete (setzt `archived_at`). Nur Owner. |

### Strukturierte Errors (wird schon in M1 eingeführt, in M2 erweitert)

Neue Datei: `features/al-app-factory/lib/errors.ts`

```ts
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

export type ApiResult<T> =
  | { success: true;  data: T }
  | { success: false; error: { code: ErrorCode; message: string; details?: unknown } };

export function apiError(code: ErrorCode, message: string, details?: unknown): ApiResult<never>;
```

Alle neuen M1-Routen und alle bestehenden AL-Factory-Routen (`/generate`, `/create-app`, `/automator`, `/load-blueprint`, `/list-repos`, `/download-app`) geben diesen Shape zurück.

UI-Komponente `<ErrorAlert code message onRetry? />` in `features/al-app-factory/components/error-alert.tsx` mappt `code` auf lokalisierte Nachrichten unter `ALAppFactory.errors.*`.

---

## Milestone 1 — Persistence

### Dateien

| Pfad | Neu/Änderung | Zweck |
|---|---|---|
| `shared/lib/db/migrations/026_al_factory_sessions.sql` | neu | Tabellen + Indexe + FK + Checks |
| `shared/lib/db/schema.ts` | ändern | Type-Aliases für neue Tabellen (falls vorhanden) |
| `features/al-app-factory/lib/sessions.server.ts` | neu | Pure DB-Access-Funktionen (listSessions / createSession / getSession / patchSession / appendMessage / archiveSession) |
| `features/al-app-factory/lib/errors.ts` | neu | `ErrorCode`, `ApiResult<T>`, `apiError` |
| `features/al-app-factory/lib/api-response.ts` | neu | Next-Response-Helper (`ok(data)`, `fail(code,msg,details?)`) |
| `app/api/al-app-factory/sessions/route.ts` | neu | GET list + POST create |
| `app/api/al-app-factory/sessions/[id]/route.ts` | neu | GET + PATCH + DELETE |
| `app/api/al-app-factory/sessions/[id]/messages/route.ts` | neu | POST append |
| `app/[locale]/al-app-factory/page.tsx` | ändern | Sidebar mit echten Sessions; Landing-Buttons legen Session an und redirecten |
| `app/[locale]/al-app-factory/sessions/[sessionId]/page.tsx` | neu | Server-Component, lädt Session + Messages, rendert ChatInterface |
| `features/al-app-factory/components/session-list.tsx` | neu | Sidebar mit Tabs „Meine / Team", Hover-Menu |
| `features/al-app-factory/components/chat-interface.tsx` | ändern | Akzeptiert `sessionId`, `initialBlueprint`, `initialMessages`, `baseBlueprint`, `isOwner`. Ersetzt localStorage-Save mit API-Calls. Debounced Auto-Save (2s) für Blueprint/Title/last_build. Message-Appends unmittelbar. |
| `features/al-app-factory/components/app-delivery-panel.tsx` | ändern | Liest Anfangszustand aus `last_build` wenn gesetzt |
| `features/al-app-factory/lib/session-store.ts` | ändern | bleibt als reiner Optimistic-Cache während Auto-Save-Latenz; dauerhafte Load-Funktion entfernt |
| `app/api/al-app-factory/create-app/route.ts` | ändern | Bei Success/Failure zusätzlich `PATCH /sessions/[id]` mit `last_build` |
| `messages/de.json` + `messages/en.json` | ändern | Neue Keys: `ALAppFactory.sidebar.*`, `ALAppFactory.errors.*`, `ALAppFactory.sessionShared` usw. (M1-Teilmenge; Rest in M2) |

### Flow: Neue Session (New-Mode)

1. User öffnet `/al-app-factory` → Sidebar lädt `GET /sessions?scope=mine` (+ optional `team`).
2. Klick „Neue App erstellen" → `POST /sessions` mit `{ mode: 'new' }`. Antwort `{ id }`.
3. `router.push("/al-app-factory/sessions/{id}")`.
4. Session-Page (Server-Component) lädt Session + leere Messages → rendert `<ChatInterface sessionId=id mode='new' isOwner=true />`.
5. User chattet. Bei jeder Message: `POST /sessions/{id}/messages` (sofort).
6. LLM-Antwort (Consultant-Phase) → `POST /sessions/{id}/messages` (sofort).
7. Erstes Proposal → `setProposal(bp)` im Client → debounced 2s → `PATCH /sessions/{id}` mit `blueprint`. Titel-Auto-Derivation: wenn aktueller Titel gleich Initialtitel (`"Neue App"`), `title = blueprint.title`.
8. User klickt „App bauen" → `create-app/route.ts` streamt SSE. Final-Event (Success oder Failure) → **Client** ruft `PATCH /sessions/{id}` mit `last_build`. Server-Side-Update wäre möglich, aber hält die SSE-Route state-frei und vermeidet zusätzliche DB-Dependencies im Build-Pfad.

### Flow: Extend-Session

1. User klickt „App weiterentwickeln" → RepoPicker.
2. Auswahl → `POST /sessions` mit `{ mode: 'extend', target_repo: { owner, repo }, base_blueprint: <geladen aus Repo> }`. Endpoint ruft intern `loadBlueprintFromRepo()` und speichert sowohl `blueprint` als auch `base_blueprint` auf gleichen Wert.
3. Redirect zu `/al-app-factory/sessions/{id}`.
4. Chat-Messages laufen in Mode `refine` (nicht `proposal`). Diff-Markers werden aus persistiertem `base_blueprint` berechnet — bleiben auch nach Session-Reload konsistent.

### Authorization & Read-Only-Modus

- `GET /sessions/[id]` erlaubt Zugriff wenn `user_id = me.id` ODER (`is_shared = 1` UND `archived_at IS NULL`).
- Session-Page liest `isOwner = session.user_id === me.id` und reicht den Flag an `<ChatInterface>`.
- In `<ChatInterface>`: wenn `!isOwner`, Send-Button + Edit-Dialogs disabled; oben schmaler Banner „Diese Session wurde von {{author}} geteilt. Du kannst sie ansehen, aber nicht bearbeiten."
- Mutation-Endpoints (`PATCH`, `POST messages`, `DELETE`) werfen `FORBIDDEN` wenn nicht Owner.

### Sidebar-Verhalten

- Zwei Tabs (`Meine` / `Team`), gezählt im Tab-Label (`Meine (7)`).
- Zeilen sortiert nach `updated_at DESC`.
- Pro Zeile: Titel, relative Zeit (via `formatDistanceToNow` mit aktueller Locale), Hover-Menu (Umbenennen inline, Teilen/Nicht-Teilen, Archivieren).
- Archivieren → `DELETE /sessions/[id]` → Session verschwindet aus allen Listen. Keine Undo-Funktion in V1 (bewusst).
- Aktive Session visuell hervorgehoben über `params.sessionId`.
- „+"-Button oben rechts navigiert zurück zur Landing (Mode-Wahl nötig, daher nicht direkt neue Session).

### Title-Auto-Derivation

- Initial: `"Neue App"` (mode=new) bzw. `"Erweiterung: {target_repo.repo}"` (mode=extend).
- Wenn erster Proposal erzeugt wird UND `title ∈ {Initialwerte}` → `title = proposal.title`. Sonst unberührt (User hat eigenen Namen vergeben).
- Umbenennen jederzeit inline möglich (nur Owner).

### Auto-Save-Strategie

- **Blueprint / Title / Visibility / last_build:** Debounced 2s in Client, feuert `PATCH /sessions/{id}`.
- **Messages (User + Assistant):** Sofort, `POST /sessions/{id}/messages` direkt nach Hinzufügen zum State. Kein Debounce, weil Navigation/Reload Messages sonst verlieren würden.
- Status-Indikator rechts unten: `Gespeichert` / `Speichern…` / `Änderungen nicht gespeichert` (bei Save-Fehler).
- `session-store.ts` localStorage bleibt als Optimistic-Snapshot während Save-Requests — verschwindet nach erstem erfolgreichen Save dieser Session.

---

## Milestone 2 — UX-Polish

### Dateien

| Pfad | Neu/Änderung | Zweck |
|---|---|---|
| `messages/de.json` + `messages/en.json` | ändern | Rest der i18n-Audit-Keys (~30–50 neu) |
| `features/al-app-factory/components/error-alert.tsx` | neu | Komponente, mappt `ErrorCode` → lokalisierte Nachricht + optional Action |
| `features/al-app-factory/components/chat-interface.tsx` | ändern | Alle `"Error occurred"`-Texte durch `<ErrorAlert>` ersetzen |
| `features/al-app-factory/components/proposal-viewer/validation-banner.tsx` | ändern | Auto-Fix-Buttons pro Issue; Button „Alle automatisch korrigierbaren beheben" |
| `features/al-app-factory/lib/validate-blueprint.ts` | ändern | `ValidationIssue` um `autoFix?: (bp: Blueprint) => Blueprint` erweitern (falls nicht vorhanden); 4 Auto-Fixes (Caption, ungültige Zeichen, dataClassification, leere Layout-Gruppe) konkret ausformulieren |
| `features/al-app-factory/components/repo-picker.tsx` | ändern | Skeleton-Liste statt Spinner |
| `features/al-app-factory/components/proposal-viewer/index.tsx` | ändern | Diff-Markers lesen `base_blueprint` aus Session-Kontext (nicht mehr aus ephemeral React-State) |
| `features/al-app-factory/components/save-indicator.tsx` | neu | Kleiner Footer-Rechts-Indikator „Gespeichert / Speichern… / Fehler" |
| `app/[locale]/al-app-factory/sessions/[sessionId]/loading.tsx` | neu | Skeleton für Session-Load |

### i18n-Audit

Vorgehen im Plan:
1. `rg '>[^<{]*[A-ZÄÖÜ]' features/al-app-factory/**/*.tsx` um hardcoded German strings zu finden.
2. `rg '"[A-ZÄÖÜ][^"]*"' features/al-app-factory/lib/*.ts` für String-Literale in Lib-Code, die in UI landen.
3. Alle in `ALAppFactory.*`-Namespace liften, gruppiert:
   - `ALAppFactory.chat.*` (Eingabefeld, Placeholder, Send-Button)
   - `ALAppFactory.proposal.*` (Tab-Labels, Action-Buttons „Annehmen / Ablehnen / App bauen")
   - `ALAppFactory.build.*` (Status-Labels der Build-Steps, Terminal-Header, Download-Button)
   - `ALAppFactory.errors.*` (eine Message pro `ErrorCode`)
   - `ALAppFactory.sidebar.*` (Tab-Labels, „Umbenennen", „Teilen", „Archivieren", Empty-State)
   - `ALAppFactory.validation.*` (Banner-Label, Auto-Fix-Buttons, Issue-Typen)
4. `messages/de.json` + `messages/en.json` parallel pflegen.

Deliverable: Ein Commit nur für i18n, damit Review klar bleibt.

### Auto-Fix-Buttons

`validate-blueprint.ts` deklariert vier konkrete Fixes:

| Issue | Auto-Fix |
|---|---|
| Caption fehlt auf Feld/Tabelle | `caption = titleCase(name).replace(/([a-z])([A-Z])/g, '$1 $2')` |
| Feldname enthält ungültige Zeichen (nicht `[A-Za-z0-9 _\-]`) | Entferne Nicht-Matcher |
| Field auf Tabelle hat keine `dataClassification` | Setze Default `CustomerContent` |
| Page-`layoutGroups` ist leer | Füge Default-Group `{ name: 'General', fields: [] }` ein |

Nicht auto-fixbar (bleibt Blocker): Duplicate Names, Missing SourceTable auf List/Card-Page, TableRelation auf unbekannte Tabelle.

Im `validation-banner.tsx`: pro Issue mit `autoFix` → Button „Automatisch korrigieren" (Icon `Wand2` oder `Sparkles`), Klick → `onAutoFix(issue)` → Parent wendet Patch an → `setBlueprint(patched)`.

Zusätzlicher Sammel-Button „Alle automatisch korrigierbaren Probleme beheben" erscheint wenn ≥2 Auto-Fixes verfügbar.

### Strukturierte Errors in UI

In `<ChatInterface>` aktuell mehrere Stellen wie:
```ts
setMessages(prev => [...prev, { role: 'assistant', content: 'I encountered an error...' }]);
```
werden ersetzt durch einen Fehler-State im Component und Rendering über `<ErrorAlert code={...} onRetry={...} />`. Retry-Handler rollt die letzte User-Message zurück in den Input und ermöglicht Neusenden.

Bei `create-app` SSE: kommt ein Error-Event, dispatch `<ErrorAlert code={event.code} />` im `AppDeliveryPanel`.

### Diff-Markers persistent

Heute: `baseBlueprint` im ephemeren React-State. Neu:
- Bei Session-Load via `/sessions/[id]` wird `base_blueprint` aus DB gelesen und an `<ChatInterface>` gereicht.
- `<ChatInterface>` reicht ihn an `<ProposalViewer baseBlueprint={…} />`.
- Diff-Berechnung (`diffStatus()` in `proposal-viewer/index.tsx`) bleibt unverändert — nur die Datenquelle wechselt.
- `base_blueprint` wird **nicht** durch Refinements überschrieben — stellt den „Originalzustand beim Laden aus dem Repo" dar.

### Loading-States

- `RepoPicker` — 5 Skeleton-Rows statt Spinner.
- `/al-app-factory/sessions/[sessionId]/loading.tsx` — Skeleton für Layout (Sidebar-Session-Row markiert als aktiv, Chat-Bereich grau).
- `ChatInterface` während LLM-Wartezeit — animierter Typing-Indicator (3 Punkte) statt Text „Laden…".
- `<SaveIndicator>` — dezent rechts unten im ChatInterface, fade-in/out.

---

## Milestone 3 — Reliability + Tests

### Dateien

| Pfad | Neu/Änderung | Zweck |
|---|---|---|
| `app/api/al-app-factory/create-app/route.ts` | ändern | `/tmp/al-gen` → `mkdtemp(path.join(os.tmpdir(), 'al-gen-'))`; Cleanup in `finally`; `AL_BUILD_TIMEOUT_MS` Env statt 30×10s hardcoded; strukturierter `BUILD_TIMEOUT`-Error |
| `app/api/al-app-factory/automator/route.ts` | ändern | Idempotenz-Check via GitHub-Commit-Log; gelockerte Regex |
| `package.json` | ändern | `vitest` + `@vitest/ui` Devdeps; `test` Script |
| `vitest.config.ts` | neu | Minimal-Config (JSDOM nicht nötig für Lib-Tests) |
| `features/al-app-factory/lib/__tests__/validate-blueprint.test.ts` | neu | Unit-Tests |
| `features/al-app-factory/lib/__tests__/id-registry.test.ts` | neu | Unit-Tests |
| `features/al-app-factory/lib/__tests__/blueprint-migration.test.ts` | neu | Unit-Tests |
| `features/al-app-factory/lib/__tests__/al-generator.test.ts` | neu | Unit-Tests |
| `.github/workflows/test.yml` | neu | GH Action: `npm test` bei Push + PR (nicht blockend für Deploy) |

### 3.1 Temp-Dir cross-platform

```ts
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const workDir = await mkdtemp(path.join(tmpdir(), 'al-gen-'));
try {
  // Claude Code run
} finally {
  await rm(workDir, { recursive: true, force: true }).catch(() => {});
}
```

Unique pro Request (mkdtemp), Cleanup garantiert über `finally`.

### 3.2 Build-Timeout konfigurierbar

- Neues Env `AL_BUILD_TIMEOUT_MS` (Default `600000`, 10 min).
- Poll-Interval bleibt `10000` ms (bestehender Wert).
- Polling-Loop in `create-app/route.ts`: `attempts = Math.ceil(AL_BUILD_TIMEOUT_MS / 10000)`.
- Bei Timeout: `apiError('BUILD_TIMEOUT', 'Build überschreitet Zeitlimit', { runId })` statt generischer Fehler.

### 3.3 Automator-Idempotenz

Vor dem Aufruf von `debugAgent.troubleshootBuild()`:

```ts
const branchCommits = await github.repos.listCommits({ owner, repo, sha: branch, per_page: 5 });
const latest = branchCommits.data[0];
const failingRun = await github.actions.getWorkflowRun({ owner, repo, run_id: failingRunId });

if (
  latest.commit.message.startsWith('AI auto-fix by Debug Agent') &&
  new Date(latest.commit.author.date) > new Date(failingRun.data.created_at)
) {
  return NextResponse.json(apiSuccess({ status: 'already-fixed', skipped: true }));
}
```

Keine zusätzliche Tabelle/Cache nötig — GitHub selbst ist Truth.

### 3.4 Automator-Regex lockern

```diff
- /```(?:al)?\n([\s\S]*?)\n```/
+ /```(?:al)?\s*([\s\S]*?)\s*```/
```

Fängt auch Code-Blöcke ohne umgebende Newlines.

### 3.5 Unit-Tests

Framework: **Vitest**. Projekt hat aktuell keine Test-Suite (CLAUDE.md: „Keine Test-Suite vorhanden"), also neu einziehen. Vitest passt zu Next.js 15 / Vite-Ökosystem, ist schnell, kein Transpile-Aufwand für TS.

**`validate-blueprint.test.ts`** — Cases:
- Leerer Blueprint → mehrere Blockers erwartet.
- Minimal gültiger Blueprint → keine Blockers, evtl. Warnings.
- Duplicate Table Names → Blocker.
- List-Page ohne `sourceTable` → Blocker.
- Field-`tableRelation` auf unbekannte Tabelle → Blocker.
- Feldname mit ungültigen Zeichen (`Customer#1`) → Blocker + Auto-Fix liefert `Customer1`.
- Tabelle ohne Caption → Warning + Auto-Fix liefert plausiblen Caption.
- Page-`layoutGroups` leer → Warning + Auto-Fix fügt Default-Group ein.
- Regex `AL_NAME_RE` akzeptiert ASCII-Buchstaben/Ziffern/Space/Underscore/Hyphen, lehnt Emoji und Sonderzeichen ab.

**`id-registry.test.ts`**:
- `createEmptyRegistry()` erzeugt alle Buckets leer + `nextId = defaultStart`.
- `getOrAssignId('tables', 'Customer')` gibt ID zurück; zweiter Call mit gleichem Key gibt gleiche ID.
- Unterschiedlicher Key bekommt neue ID, `nextId` inkrementiert.
- `getOrAssignFieldId('Customer', 'Name')` zählt pro Tabelle 1,2,3.
- `resolveDefaultIdStart`: manifest > env > default.

**`blueprint-migration.test.ts`**:
- Idempotenz: `migrate(migrate(bp))` deep-equal `migrate(bp)`.
- Legacy flat `layout[]` wird zu `layoutGroups[]` konvertiert.
- `idRegistry` fehlt → wird aus bestehenden Objekt-IDs rekonstruiert; Max-ID `+1` als `nextId`.
- `tableType` fehlt → `'Normal'` gesetzt.
- Blueprint ohne Tables/Pages → keine Exceptions, leere Registry.

**`al-generator.test.ts`**:
- `generate(bp)` liefert Files mit `app.json`.
- Table-AL enthält alle Felder mit korrekten AL-Typen.
- Page-AL rendert `layoutGroups` in AL-Syntax.
- ID-Preservation: `generate(bp, registry)` zweimal mit selbem Registry → identische IDs.
- Neue Tabelle zwischen zwei Läufen → bekommt neue ID, bestehende unberührt.
- Spec-Ausgabe (`generateSpec`) enthält Markdown-Headings und Feldliste.

**Keine Mocks** — alle getesteten Libs sind rein.

### 3.6 Test-Workflow

`.github/workflows/test.yml`:
- Trigger: `push` auf alle Branches + `pull_request` zu `main`.
- Job: Node 20, `npm ci`, `npm test`.
- Nicht blockend für Deploy (separater Workflow `deploy.yml`), aber Status-Check auf PR sichtbar.

---

## Rollout

| Schritt | Wann |
|---|---|
| M1 implementieren, PR → Review → merge `main` | Woche 1 |
| Migration 026 direkt gegen `nexus-prod` über `/api/migrate` (Staging ausgeschöpft) | mit M1-Merge |
| Staging-Test → sofort Prod-Deploy (`gh workflow run deploy.yml -f environment=production`) | mit M1-Merge |
| M2 implementieren, PR → merge → Prod-Deploy | Woche 2 |
| M3 implementieren, PR → merge → Prod-Deploy | Woche 2/3 |

Jedes Milestone = ein PR. M1-PR enthält die Migration; M2/M3 sind pure Code-Änderungen ohne Schema-Einfluss.

## Offene Fragen / Risiken

- **Test-Suite-Einführung könnte Build-Zeit erhöhen.** Vitest ist schnell (~2–5s für die geplanten ~4 Test-Dateien), sollte vernachlässigbar sein.
- **Auto-Save-Race:** Wenn User schnell zwischen Sessions wechselt, könnte ein späterer Save für Session A landen, nachdem Session B schon geladen ist. Mitigation: Cancel pending saves bei `sessionId`-Wechsel via `AbortController`.
- **Read-Only-Modus bei shared Sessions:** Änderungen des Owners werden für Viewer nicht live gestreamt (kein WebSocket). Viewer muss Seite neu laden. Akzeptabel bei ~10 Usern, die nicht simultan editieren.
- **Extend-Mode ohne `base_blueprint`:** Wenn User eine Extend-Session öffnet, die vor M1 angelegt wurde (hypothetisch nicht möglich, da Migration vor M1-Code), würde Diff leer bleiben. Muss nicht behandelt werden.

## Out-of-Scope-Erinnerung

Azure-Foundry-Migration bleibt explizit **außerhalb** dieser Spec. Sie betrifft:
- `shared/lib/ai/ai-service.ts` — Multi-Provider-Logik mit direktem Anthropic/Z.ai-Fallback.
- `app/api/al-app-factory/create-app/route.ts` — `ANTHROPIC_AUTH_TOKEN`/`ANTHROPIC_API_KEY`-Pfad für Claude Code.
- Weitere Features mit eigenen LLM-Calls (siehe `project_foundry_migration_backlog.md`).

Wird in eigener Spec behandelt, sobald M1–M3 dieser Spec live sind.
