# Projektplaner V2 — Status-Snapshots + Historie + DevOps Decisions/Risks

**Datum:** 2026-04-27
**Issues:** #148 (Status-Snapshot + Historie), #149 (Decisions/Risks aus Azure DevOps)
**Worktree:** `.worktrees/projektplaner-v2` (von `origin/main`)
**PR-Split:** zwei separate PRs, A vor B gemerged

---

## Motivation

Der Projektplaner-Statusbericht ist mehr als ein internes UI-Feature: er ist **Beweisdokument** für Diskussionen mit Kunden über den Verlauf eines Projekts. Wenn ein Risiko in KW 12 als gelb markiert war, in KW 14 weiterhin gelb, in KW 18 rot wurde — dann muss diese Historie in 12 Monaten noch genau so reproduzierbar sein. Heute überschreibt jeder Save in `ProjectWeeklyStatus` den vorherigen Stand: keine Versionierung, keine Beweiskette.

Parallel dazu liegen Decisions und Risks heute als eigene Tabellen in der App-DB, was a) zu zwei Wahrheiten führt (in DevOps gibt es ggf. dieselben Themen) und b) den ADR/Risk-Workflow vom Rest der Projekt-Verfolgung trennt. Decisions/Risks werden aus DevOps gelesen und nur dort editiert — Nexus zeigt sie als Read-only-Sicht im Projektplaner-Detail.

---

## Scope

**In Scope:**
- Append-only `ProjectStatusSnapshots`-Tabelle, ein Snapshot pro Save
- Beim Save wird das gerenderte PPT *zusätzlich* in Azure Blob Storage abgelegt (audit-grade, byte-identische Reproduktion)
- Historien-Sektion im Status-Tab (Mini-Tabelle + Drilldown-Drawer)
- "Vollständige Historie als PDF"-Export (HTML→PDF via Puppeteer, on-demand)
- Decisions/Risks read-only aus DevOps Custom WITs
- Hardcoded WIT-Namen + Field Reference Names (Datei `wit-config.ts`, leicht anpassbar)

**Out of Scope (separate Folge-PRs):**
- Auto-Setup-Endpoint für Custom WITs in ADO (Frage 6c: erst manuelle Anleitung, Auto-Setup wenn ein zweiter Kunde das fordert)
- Cleanup der bestehenden `decisions`/`risks`-Tabellen + zugehöriger Routes — bleiben in M1 vorhanden, Routes geben 410 Gone zurück
- Diff zwischen zwei Snapshots derselben KW
- Konfigurierbare WIT-Namen pro Projekt (M2 wenn Bedarf)
- PDF-Export einzelner KW (PPT bleibt das Einzel-KW-Format)
- Blob-Cleanup-Lifecycle (Retention-Policy, Cold-Tier-Move) — wird separat designed wenn Daten-Volumen erkennbar wird

---

## Architektur — Überblick

```
PR A — Status-Snapshots
  ├── Migration 030: ProjectStatusSnapshots (append-only)
  ├── Lib: shared/lib/services/blob-storage.ts (neu, Managed Identity)
  ├── Repo: features/projektplaner/lib/db/snapshots-repo.ts (insert/list/get + Blob-Status-Update)
  ├── Erweiterung: weekly-status-repo.upsertStatus() schreibt Snapshot in derselben Transaktion
  ├── Async PPT-Render-Pipeline: nach Snapshot-Insert, off-thread, mit Status-Tracking
  ├── API: 4 neue Endpoints (snapshots-Liste, Detail, Render-Retry, History-PDF-Export)
  └── UI: status-tab.tsx erhält Bereich 2 (Mini-Tabelle) + Bereich 3 (Drawer)

PR B — DevOps Decisions/Risks
  ├── Lib: features/projektplaner/lib/devops/wit-config.ts (Hardcoded Konfiguration)
  ├── Lib: features/projektplaner/lib/devops/decisions-risks-client.ts (WIQL + Mapping)
  ├── API: 2 neue Endpoints (/devops/decisions, /devops/risks)
  ├── API: bestehende /decisions, /risks-Routes liefern 410 Gone
  ├── UI: decisions-table.tsx + risks-table.tsx werden umgebaut (read from DevOps)
  └── Setup-Doku: docs/projektplaner-devops-setup.md (manuelle WIT-Erstellung)
```

PR A wird zuerst gemerged + nach Prod deployed (inkl. Storage-Account-Setup + Migration auf Staging und Prod). PR B wird im selben Worktree danach implementiert und ist unabhängig deploybar.

---

## PR A — Status-Snapshots + Historie + Blob

### Datenmodell

#### Migration `030_status_snapshots.sql`

```sql
CREATE TABLE ProjectStatusSnapshots (
  id              BIGINT IDENTITY(1,1) PRIMARY KEY,
  project_id      UNIQUEIDENTIFIER NOT NULL,
  report_date     DATE NOT NULL,                    -- Montag der KW (gleiche Konvention wie WeeklyStatus)

  overall_status  NVARCHAR(10) NOT NULL,
  overall_note    NVARCHAR(MAX) NULL,
  schedule_status NVARCHAR(10) NOT NULL,
  schedule_note   NVARCHAR(MAX) NULL,
  budget_status   NVARCHAR(10) NOT NULL,
  budget_note     NVARCHAR(MAX) NULL,
  scope_status    NVARCHAR(10) NOT NULL,
  scope_note      NVARCHAR(MAX) NULL,
  resources_status NVARCHAR(10) NOT NULL,
  resources_note  NVARCHAR(MAX) NULL,

  completed_bullets NVARCHAR(MAX) NULL,             -- JSON
  upcoming_bullets  NVARCHAR(MAX) NULL,             -- JSON

  created_by      INT NOT NULL,                     -- WorkspaceUser.id (audit: wer)
  created_at      DATETIME2 NOT NULL DEFAULT GETUTCDATE(),

  ppt_blob_status  NVARCHAR(20) NOT NULL DEFAULT 'pending',  -- 'pending' | 'stored' | 'failed'
  ppt_blob_path    NVARCHAR(500) NULL,                       -- z.B. "weekly-status/<project-id>/<snapshot-id>.pptx"
  ppt_render_error NVARCHAR(MAX) NULL,

  CONSTRAINT FK_PSS_Project FOREIGN KEY (project_id) REFERENCES Projects(id),
  CONSTRAINT FK_PSS_User    FOREIGN KEY (created_by) REFERENCES WorkspaceUsers(id)
);
CREATE INDEX IX_PSS_project_date ON ProjectStatusSnapshots(project_id, report_date DESC, created_at DESC);
CREATE INDEX IX_PSS_blob_status  ON ProjectStatusSnapshots(ppt_blob_status) WHERE ppt_blob_status <> 'stored';
```

**Bewusste Design-Entscheidungen:**
- **Kein `ON DELETE CASCADE`**: wenn ein Projekt gelöscht würde, blieben Snapshots als Audit-Spur erhalten. (Die Projekt-Löschung ist ohnehin per RBAC restriktiv, aber das hier ist Defense-in-Depth.)
- **Keine Unique-Constraint auf `(project_id, report_date)`**: mehrere Snapshots derselben KW sind erlaubt und beabsichtigt — wenn jemand am Mittwoch Grün und am Freitag Gelb saved, müssen beide Stände in der Historie auffindbar sein.
- **Indexed Filter für Render-Worker**: der partielle Index `IX_PSS_blob_status` macht "alle pending/failed-Snapshots, die ein Retry brauchen" schnell.

#### Repo `features/projektplaner/lib/db/snapshots-repo.ts` (neu)

API:
- `insertSnapshot(projectId, reportDate, createdBy, data) → snapshotId` (innerhalb Transaktion, kein Blob-Touch)
- `listSnapshots(projectId, opts?: { limit?, fromDate? }) → ProjectStatusSnapshot[]`
- `getSnapshot(snapshotId) → ProjectStatusSnapshot | null`
- `updateBlobStatus(snapshotId, status, blobPath?, error?)` — der EINZIGE Update-Pfad, klar dokumentiert als "Blob-Lifecycle-Update, kein Snapshot-Edit"
- **KEIN** `updateSnapshot()`, **KEIN** `deleteSnapshot()` — diese Operationen existieren als Code nicht.

#### Erweiterung `weekly-status-repo.upsertStatus()`

Aktuell ein Single-MERGE. Wird auf eine Transaktion umgestellt:
1. `BEGIN TRANSACTION`
2. MERGE in `ProjectWeeklyStatus` (unverändert)
3. INSERT in `ProjectStatusSnapshots`
4. `COMMIT`
5. Return Tupel `(weeklyStatus, snapshotId)`

Die transactional Atomicity ist wichtig: wenn der Snapshot-Insert scheitert, scheitert auch der WeeklyStatus-Save. Kein "saved without audit trail"-Zustand möglich.

### Azure Blob Storage

#### Infrastruktur (manuelle Anlage durch Operator)

- **Storage Account** (eindeutig pro Umgebung; finaler Name beim Anlegen wählbar): empfohlen `rsmnxsstgprd` (Prod) / `rsmnxsstgstg` (Staging) — analog zur App-Service-Naming-Konvention `rsm-nxs-prd-8r2` / `rsm-nxs-stg-4q7`
- **Container**: `weekly-status-reports`, Private Access (kein Public)
- **Authentifizierung**: Managed Identity der App Service. RBAC-Rolle `Storage Blob Data Contributor` zuweisen.
- **Naming-Konvention**: `weekly-status/{project_id}/{snapshot_id}.pptx`
- **Env-Var (App Service Config)**: `AZURE_STORAGE_ACCOUNT_NAME` (kein Secret, public)
- **Setup-Doku**: `docs/projektplaner-blob-setup.md` mit Schritt-für-Schritt-Anleitung (Portal + az-CLI)

#### Lib `shared/lib/services/blob-storage.ts` (neu)

```ts
import { BlobServiceClient } from "@azure/storage-blob";
import { DefaultAzureCredential } from "@azure/identity";

// Lazy singleton, gleiche Pattern wie sql-client.ts
let serviceClient: BlobServiceClient | null = null;

function getClient(): BlobServiceClient {
  if (serviceClient) return serviceClient;
  const account = process.env.AZURE_STORAGE_ACCOUNT_NAME;
  if (!account) throw new Error("AZURE_STORAGE_ACCOUNT_NAME not set");
  serviceClient = new BlobServiceClient(
    `https://${account}.blob.core.windows.net`,
    new DefaultAzureCredential(),
  );
  return serviceClient;
}

export async function uploadBuffer(
  container: string,
  path: string,
  buffer: Buffer,
  contentType: string,
): Promise<void>;

export async function getDownloadUrl(
  container: string,
  path: string,
  ttlMinutes: number = 5,
): Promise<string>; // SAS-URL via User Delegation Key

export async function deleteBlob(container: string, path: string): Promise<void>;
```

Neue Dependency: `@azure/storage-blob` (latest stable, ^12.x).

### Render-Pipeline beim Save

Sequenz beim PUT auf `/api/projektplaner/projekte/[id]/weekly-status/[reportDate]`:

1. **RBAC-Check** wie heute (`canEditStatus`).
2. **DB-Transaktion**: WeeklyStatus-MERGE + Snapshot-INSERT, atomisch.
3. **Antwort an Client sofort**: 200 OK mit `{ status, snapshotId }` — ohne auf Render zu warten.
4. **Async Render-Job** (gestartet nach `return Response.json(...)`, läuft in der Node-Event-Loop weiter — funktioniert auf Azure App Service, weil dort dauerhaft laufende Instanzen statt serverless Lambdas sind):
   - PPT rendern (existing Code-Pfad aus `weekly-status/[reportDate]/export`)
   - In Blob hochladen unter `weekly-status/<project_id>/<snapshot_id>.pptx`
   - `updateBlobStatus(snapshotId, 'stored', path)`
5. **Bei Render-/Upload-Fehler**: `updateBlobStatus(snapshotId, 'failed', null, errorMessage)` — Snapshot bleibt in DB, ist nur ohne Blob.

**Failure-Mode-Klärung:**
- Snapshot-Insert ist *immer* erfolgreich (sonst kein Save).
- Blob kann fehlen; UI zeigt das transparent an ("PPT-Erstellung fehlgeschlagen") + bietet Retry an.
- Retry-Endpoint `POST /api/projektplaner/projekte/[id]/snapshots/[snapshotId]/render-ppt` ist idempotent: liest Snapshot-Daten, rendert + lädt erneut hoch, überschreibt das Blob falls schon da, setzt Status auf `stored`.

### API-Routes

Neu / erweitert:

| Route | Methode | RBAC | Beschreibung |
|---|---|---|---|
| `/api/projektplaner/projekte/[id]/weekly-status/[reportDate]` | PUT | `canEditStatus` | Bestehende Route; ergänzt um Snapshot-Insert + Async-Render |
| `/api/projektplaner/projekte/[id]/snapshots` | GET | `canReadProject` | Liste aller Snapshots des Projekts, sortiert nach `report_date` desc, dann `created_at` desc |
| `/api/projektplaner/projekte/[id]/snapshots/[snapshotId]` | GET | `canReadProject` | Einzel-Snapshot inkl. Blob-Download-URL (SAS, 5 Min) wenn `stored` |
| `/api/projektplaner/projekte/[id]/snapshots/[snapshotId]/render-ppt` | POST | `canEditStatus` | Retry des PPT-Render bei `failed` oder `pending` |
| `/api/projektplaner/projekte/[id]/snapshots/export-history` | POST | `canReadProject` | PDF-Stream der vollständigen Historie (Puppeteer) |

**Keine** Update- oder Delete-Endpoints für Snapshots.

### UI Status-Tab — drei Bereiche

**Bereich 1 — Aktiver Editor** (heutiges UI, unverändert)
- Datepicker, 5 Ampel-Reihen, Bullet-Editoren, Save-Button, "Export PPT"-Button
- Save-Button-Subtext erweitert: "Speichert Status für KW X · legt unveränderlichen Snapshot an"

**Bereich 2 — Status-Verlauf (Mini-Tabelle)** (neu)
- Sichtbar wenn ≥1 Snapshot existiert
- Header: "Status-Verlauf" + Toggle "Letzte 12 KW / Vollständige Historie" + Button "Historie als PDF exportieren"
- Tabelle: 5 Zeilen (Overall, Schedule, Budget, Scope, Resources), Spalten = KW (neueste links, in Lese-Richtung "jetzt → Vergangenheit")
- Zellen: farbiger Punkt (rot/gelb/grün) für letzten Snapshot der KW. Wenn KW ≥2 Snapshots: kleines `↻ N`-Badge rechts oben am Punkt
- Click auf Zelle → öffnet Drilldown-Drawer
- Toggle "Vollständige Historie": zeigt alle KW seit Projekt-Beginn, horizontal scrollbar
- Empty State (kein Snapshot): "Noch keine Snapshots — der erste Save dieser Woche legt einen an."

**Bereich 3 — Snapshot-Drilldown-Drawer** (neu)
- Rechts einfahrender Drawer (gleiche Pattern wie `projekt-settings-drawer.tsx`)
- Header: KW-Label + Anzahl Snapshots dieser KW
- Pro Snapshot ein Block, chronologisch absteigend:
  - Timestamp (`created_at`) + Author (Display-Name aus `created_by`)
  - 5 Ampeln + Notes (read-only — gleicher `TrafficLightRow`, mit `disabled`-Variante)
  - Completed/Upcoming-Bullets (read-only)
  - PPT-Status-Indikator:
    - `stored` → "📄 PPT herunterladen"-Link (öffnet SAS-URL)
    - `pending` → "PPT wird erstellt…" mit 3s-Polling
    - `failed` → "PPT-Erstellung fehlgeschlagen — Retry"-Button (RBAC: `canEditStatus`)
- Schließt per Esc / Outside-Click
- Reine Lese-Ansicht — kein "Edit"-Button, kein "Neuer Snapshot ab dieser Version", kein "Snapshot löschen"

**Layout-Constraints (Page-Layout-Contract beachten):**
- Volle Breite (kein `max-w-*`-Wrapper)
- Dark-Theme: `bg-[#1a1d21]` für Cards, `border-[#2d3136]` für Trenner
- Mini-Tabelle horizontal scrollbar bei `>12` Spalten

### Historie-PDF-Export

- Endpoint: `POST /api/projektplaner/projekte/[id]/snapshots/export-history`
- RBAC: `canReadProject`
- Server-Logik:
  1. Alle Snapshots des Projekts laden (kein Limit)
  2. HTML-Template-String aufbauen (oder via Server-Component-Rendering — wird in Plan-Phase entschieden, Plain-Template-Literal vorgezogen wegen weniger Komplexität)
  3. Puppeteer (already in `package.json`, ^24.x) → PDF-Buffer
  4. Antwort: `application/pdf`, `Content-Disposition: attachment; filename="status-history-<projekt-slug>-<date>.pdf"`
- HTML-Template:
  - Deckblatt: Projekt-Name, Kunde, Manager, Generierungs-Datum, Total-Snapshots, KW-Range
  - Pro Snapshot eine Seite: KW-Header + Datum + Author + 5 Ampeln (farbige Boxen) + Notes pro Ampel + Completed-Bullets + Upcoming-Bullets
  - Footer: "Erzeugt am YYYY-MM-DD durch [user] · Snapshot ID #X · Template v1.0"
- **Kein Blob-Cache** — Daten sind unveränderlich, also reproduzierbar; jeder Klick rendert frisch

---

## PR B — DevOps Decisions/Risks

### Hardcoded WIT-Konfiguration

`features/projektplaner/lib/devops/wit-config.ts`:

```ts
export const ADO_DECISION_WIT_TYPE = "Decision";
export const ADO_RISK_WIT_TYPE = "Risk";

export const ADO_FIELDS = {
  decisionDate:   "Custom.DecisionDate",
  probability:    "Custom.Probability",
  impact:         "Custom.Impact",
  identifiedDate: "Custom.IdentifiedDate",
  mitigationPlan: "Custom.MitigationPlan",
} as const;
```

Falls die Reference Names im RSM-ADO-Tenant abweichen, wird ausschließlich diese Datei angepasst.

### Daten-Fluss

1. Status-Tab des Projektplaner-Detail rendert Tabs `Decisions` und `Risks` (UIs `decisions-table.tsx` / `risks-table.tsx` werden umgebaut).
2. Tab-Komponente fetcht beim Mount: `GET /api/projektplaner/projekte/[id]/devops/decisions` bzw. `.../risks`.
3. API-Route:
   - Auth-Check über `getAuthenticatedDevOpsService()` (existiert, nutzt User-SSO-Token)
   - Liest `Project.devops_project_name` + `Project.devops_area_path` aus DB
   - Wenn beide leer → Antwort `{ items: [], unconfigured: true }`
   - Sonst: WIQL-Query + Batch-Fetch der Item-Details
4. Antwort: vor-gemappte Items im Nexus-Format (Roh-ADO-Felder bleiben serverseitig).

### WIQL-Queries

Neu in `features/projektplaner/lib/devops/decisions-risks-client.ts`:

**Decisions:**
```sql
SELECT [System.Id], [System.Title], [System.State], [System.AssignedTo],
       [System.Tags], [Custom.DecisionDate], [System.AreaPath], [System.ChangedDate]
FROM WorkItems
WHERE [System.TeamProject] = @project
  AND [System.WorkItemType] = 'Decision'
  AND [System.AreaPath] UNDER '<area-path>'
  AND [System.State] <> 'Removed'
ORDER BY [Custom.DecisionDate] DESC
```

**Risks:**
```sql
SELECT [System.Id], [System.Title], [System.State], [System.AssignedTo],
       [System.Tags], [Custom.Probability], [Custom.Impact],
       [Custom.IdentifiedDate], [System.AreaPath], [System.ChangedDate]
FROM WorkItems
WHERE [System.TeamProject] = @project
  AND [System.WorkItemType] = 'Risk'
  AND [System.AreaPath] UNDER '<area-path>'
  AND [System.State] <> 'Removed'
ORDER BY [Custom.IdentifiedDate] DESC
```

`UNDER` matcht den Area-Path und alle Children. Wenn `devops_area_path` leer ist, fällt der `UNDER`-Filter weg (alle Items des verknüpften Projekts).

Anschließend Batch-Fetch der Details (max 200 pro Request, vorhandener Pfad in `azure-devops-service`) inkl. `System.Description` + `Custom.MitigationPlan` (HTML).

### UI-Tabellen

**Decisions-Tabelle:** `Datum (DecisionDate) | Titel | Owner (AssignedTo) | State (farbig) | 🔗`
- Default-Sort: DecisionDate desc

**Risks-Tabelle:** `P×I-Chip | Titel | Owner | State (farbig) | Identified | 🔗`
- P×I-Score-Mapping: `Low=1, Medium=2, High=3` → Score = P × I (1–9)
- Chip-Farben: 1–2 grün, 3–4 gelb, 6–9 rot
- Default-Sort: P×I-Score desc, dann IdentifiedDate desc

**State-Farben (gemeinsame Konvention):**
- `Proposed`/`Open` → weiß/neutral
- `Mitigating` → gelb
- `Approved`/`Accepted`/`Transferred` → grün
- `Rejected`/`Closed`/`Superseded` → grau

### Drawer (Click auf Zeile)

- Header: Titel + Type-Badge ("Decision" / "Risk") + ADO-ID
- Body Decision: State-Chip · Owner · DecisionDate · Tags · Description (HTML rendered, sanitized)
- Body Risk: P×I-Chip · State-Chip · Owner · IdentifiedDate · Tags · "Risk:" Description · "Mitigation:" MitigationPlan
- Footer: "🔗 In Azure DevOps öffnen" → `https://dev.azure.com/<org>/<project>/_workitems/edit/<id>` in neuem Tab
- Read-only — keine Edit-Felder, keine State-Toggles

### Empty/Error States

| Situation | UI-Antwort |
|---|---|
| `devops_project_name` leer | "Verknüpfe das Projekt mit Azure DevOps in den Settings." + Settings-Button |
| Auth-Token expired (401) | "Bitte erneut bei Microsoft anmelden." + Re-Login-Link |
| WIT existiert nicht (WIQL-Fehler ungültiger Type) | "Kein Decision/Risk Work Item Type im verknüpften ADO-Projekt gefunden. Setup-Anleitung: docs/projektplaner-devops-setup.md" + Link |
| WIT existiert, keine Items | "Noch keine Decisions/Risks im verknüpften DevOps-Projekt." |

### Caching

Kein Server-Cache — bei jedem Tab-Wechsel frischer Fetch. ADO-Calls sind schnell (<1s typisch). Falls später Performance: SWR-Cache im Frontend mit 60s-Revalidate (M2).

### Bestehende `decisions`/`risks`-Routes

In M1:
- API-Routes `GET/POST/PUT /api/projektplaner/projekte/[id]/decisions` und `.../risks` geben `410 Gone` zurück mit Hinweis-JSON: `{ error: "Decisions/Risks werden jetzt aus DevOps gelesen", migration: "see docs/projektplaner-devops-setup.md" }`
- Repos `decisions-repo.ts` / `risks-repo.ts` bleiben unverändert
- Tabellen `decisions` / `risks` bleiben unverändert

Cleanup (Routes + Repos + Tabellen entfernen) = separater Folge-PR, sobald sicher kein Live-Code mehr drauf zugreift.

---

## ADO-Setup-Anleitung (für PR B)

Pflichtinhalt von `docs/projektplaner-devops-setup.md`:

### Inherited Process anlegen

1. ADO Org Settings → Process → "New inherited process" (geerbt z.B. von "Agile")
2. Name z.B. `RSM Projektplaner` (frei wählbar)

### WIT "Decision"

- Type-Name: `Decision`
- Icon/Farbe: blau, "lightbulb" (Empfehlung)
- States (mit Meta-State-Mapping):
  | Wert | Meta-State |
  |---|---|
  | `Proposed` | Proposed |
  | `Approved` | Resolved |
  | `Rejected` | Removed |
  | `Superseded` | Removed |
- Custom Field:
  - `Decision Date`, Reference Name: `Custom.DecisionDate`, Typ: Date/Time (Date-only Picker)

### WIT "Risk"

- Type-Name: `Risk`
- Icon/Farbe: orange, "alert" (Empfehlung)
- States:
  | Wert | Meta-State |
  |---|---|
  | `Open` | Proposed |
  | `Mitigating` | In Progress |
  | `Accepted` | Resolved |
  | `Transferred` | Resolved |
  | `Closed` | Completed |
- Custom Fields:
  - `Probability`, Reference Name: `Custom.Probability`, Picklist (String): `Low` / `Medium` / `High`, Pflicht
  - `Impact`, Reference Name: `Custom.Impact`, Picklist (String): `Low` / `Medium` / `High`, Pflicht
  - `Identified Date`, Reference Name: `Custom.IdentifiedDate`, Date/Time (Date-only), Pflicht
  - `Mitigation Plan`, Reference Name: `Custom.MitigationPlan`, HTML (Rich Text), optional

### Process auf Projekte anwenden

ADO Project Settings → Overview → Process → auf den neu angelegten Process umstellen.

### Falls Reference Names abweichen

`features/projektplaner/lib/devops/wit-config.ts` anpassen, redeployen.

---

## RBAC

| Aktion | Erlaubt für |
|---|---|
| Snapshot anlegen (= Status save) | `canEditStatus` (admin / project.manager_id / Team-PM, nach PR #151 erweitert um manager-Rolle + alle Team-Mitglieder) |
| Snapshot lesen | `canReadProject` (alle tile-authorisierten User) |
| PPT-Render-Retry | `canEditStatus` |
| Historie-PDF-Export | `canReadProject` |
| Snapshot editieren / löschen | NIEMAND (Operation existiert nicht) |
| Decisions/Risks lesen | `canReadProject` |
| Decisions/Risks editieren | NIEMAND in Nexus (geht direkt in DevOps) |

Snapshots dürfen NIE editiert werden, nur neu angelegt.

---

## Reihenfolge der Implementation

1. Worktree `.worktrees/projektplaner-v2` von `origin/main` (per `using-git-worktrees`-Skill)
2. **PR A komplett**:
   - Migration `030`
   - `blob-storage.ts` Lib + `@azure/storage-blob` Dep
   - `snapshots-repo.ts`, Erweiterung `weekly-status-repo`
   - 4 neue API-Routes
   - UI-Erweiterungen Status-Tab
   - Setup-Doku `docs/projektplaner-blob-setup.md`
3. PR A pushen + GitHub-PR + Squash-Merge
4. **Manuell**: Storage Account in Azure anlegen (Staging + Prod) + Managed Identity Permissions setzen + `AZURE_STORAGE_ACCOUNT_NAME` in App-Service-Config (Staging + Prod)
5. Migration über `/api/migrate` auf Prod (Staging-DB ist Free-Tier-erschöpft, siehe Memory)
6. Prod-Deploy via `gh workflow run deploy.yml -f environment=production`
7. Manuelle E2E-Verifikation auf Prod (Save → Snapshot → PPT erscheint im Blob → Drilldown funktioniert → Historie-PDF rendert)
8. **PR B im selben Worktree** (Branch z.B. `feature/projektplaner-devops-decisions-risks` von dem dann gemergten main):
   - `wit-config.ts` + `decisions-risks-client.ts`
   - 2 neue API-Routes + 410-Gone-Routes
   - UI-Umbau decisions-table + risks-table
   - Setup-Doku `docs/projektplaner-devops-setup.md`
9. PR B pushen + GitHub-PR + Squash-Merge + Prod-Deploy
10. Manuell: Custom WITs in ADO anlegen (siehe Setup-Doku oben), Test-Projekt verknüpfen, Decisions/Risks in DevOps anlegen, in Nexus prüfen

---

## Offene Fragen / Folge-Tickets

- **Blob-Retention**: gar nichts in M1, separater Design-Prozess wenn Volumen erkennbar wird (vermutlich Cool-Tier nach 1 Jahr)
- **Auto-Setup für Custom WITs**: aufschieben bis zweiter Kunde Bedarf hat (Permissions-Hürde — Project Collection Administrator)
- **Cleanup `decisions`/`risks`-Tabellen + Routes + Repos**: separater PR ~4 Wochen nach PR B (Logs auf 410-Gone-Routes prüfen)
- **Per-Projekt konfigurierbare WIT-Namen**: M2 wenn Bedarf
- **Diff zwischen zwei Snapshots derselben KW**: M2-Idee für Audit-Komfort, aber YAGNI für M1
- **Einzel-KW als PDF**: PPT bleibt das Einzel-KW-Format, separates Ticket falls Bedarf
