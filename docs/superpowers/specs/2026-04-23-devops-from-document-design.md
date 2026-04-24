# DevOps — Work Items aus Dokument anlegen

**Status:** Design approved — 2026-04-23
**Owner:** Jonas Merfeld
**Feature-Pfad:** `features/devops/`
**Route:** `/devops` (neuer Tab innerhalb der bestehenden Dashboard-Page)

## Kontext & Problem

Das bestehende DevOps-Dashboard (`features/devops/components/devops-dashboard.tsx`) unterstützt heute genau einen Flow: Projekt kopieren (Source-Projekt auswählen → Work Items in neues oder existierendes Target-Projekt klonen, optional mit Iterations/Queries/Team-Members).

Wenn ein PM oder Berater aus einem Lastenheft, Angebot oder einer Kunden-Spec eine DevOps-Struktur aufbauen will, muss er heute manuell pro Anforderung ein Epic/Feature/Requirement/Task/Test Case anlegen. Das dauert bei typischen Specs Stunden und wird oft unvollständig gemacht.

Ziel: Der User lädt ein oder mehrere Dokumente hoch, eine KI schlägt eine komplette Work-Item-Hierarchie vor, der User reviewt und editiert den Vorschlag frei, und ein Klick legt alles in einem gewählten Azure-DevOps-Projekt innerhalb einer gewählten Area an.

## Out of Scope

- Kein Re-Generate eines Proposals (User lädt bei unzufrieden neu hoch)
- Keine Custom-Work-Item-Types — nur die fünf vorgegebenen (Epic, Feature, Requirement, Task, Test Case)
- Kein Multi-Area-Splitting — alle Items eines Uploads landen in einer Area
- Kein History- oder Audit-Log (Proposals sind ephemeral)
- Keine DB-Migration
- Kein Rollback bei Teilfehlern in der Anlage
- Keine Support für XLSX, CSV, E-Mail-Formate

## User Flow

1. User öffnet `/devops` und sieht zwei Top-Level-Tabs: **"Projekt kopieren"** (bestehender Flow) und **"Aus Dokument anlegen"** (neu).
2. Im neuen Tab wählt der User: **Target Project** (Dropdown Azure-DevOps-Projekte), **Area** (Dropdown aus Projekt), **Iteration Path** (Dropdown aus Projekt), Toggle **"Test Cases: nur Titel"** (default off), und lädt ein oder mehrere Dokumente hoch (Drop-Zone, Multi-File).
3. Klick **"Vorschlag generieren"** — Button disabled bis Files + Project + Area vorhanden.
4. Step-Ticker zeigt "Dateien extrahiert ✓ → KI analysiert… → Tree baut auf…". Der Tree-Container darunter füllt sich live während des Streamings (Epics erscheinen zuerst, dann Features darunter, etc.).
5. Nach Stream-Ende kann der User den Tree frei editieren: Titel/Description inline ändern, Items löschen, Child-Items manuell hinzufügen, neue Root-Epics hinzufügen. Bei Test Cases: Steps und Expected Result editieren.
6. Unten wird live eine Summary aktualisiert ("3 Epics, 7 Features, 22 Requirements, 58 Tasks, 112 Test Cases").
7. Klick **"In DevOps anlegen"** → Progress-Balken, Stream-Zähler "45/200 Work Items angelegt…".
8. Nach Erfolg: Success-Notification mit Link zu einem DevOps-Query-Result, das die neuen Items zeigt. Bei Teilfehlern: "187 angelegt, 13 fehlgeschlagen" mit ausklappbarer Fehlerliste.

## Architektur

### Top-Level Tabs
Das bestehende `devops-dashboard.tsx` wird minimal umstrukturiert: Der gesamte existierende Source→Target-Flow wird in eine neue Komponente `copy-project-tab.tsx` extrahiert. Das Dashboard rendert oben zwei `Tabs`-Trigger und zwei `TabsContent`-Bereiche. Der zweite Tab rendert `<FromDocumentTab />`.

### Komponenten-Struktur

```
features/devops/
├── components/
│   ├── devops-dashboard.tsx           (Wrapper mit Top-Level-Tabs)
│   ├── copy-project-tab.tsx           (NEU — extrahiert aus devops-dashboard.tsx)
│   ├── from-document/
│   │   ├── from-document-tab.tsx      (Root; orchestriert Blocks 1-4)
│   │   ├── upload-config-block.tsx    (Block 1: Files + Project + Area + Iteration + Toggle)
│   │   ├── generator-status.tsx       (Block 2: Step-Ticker + Abbruch)
│   │   ├── proposal-tree.tsx          (Block 3: editierbarer Tree)
│   │   ├── proposal-node.tsx          (rekursive Node-Komponente)
│   │   ├── test-case-editor.tsx       (Inline Steps + Expected Result)
│   │   └── create-action-block.tsx    (Block 4: Summary + Create + Progress)
│   ├── query-tree.tsx                 (bestehend)
│   └── work-item-tree.tsx             (bestehend)
└── lib/
    ├── proposal-schema.ts             (Zod)
    ├── document-extractor.ts          (Format-Router)
    └── proposal-generator.ts          (Prompt + streamObject)
```

### API Routes

```
app/api/devops/from-document/
├── analyze/route.ts   (POST: Multipart-Upload + Config → SSE Stream mit partial Tree)
└── create/route.ts    (POST: finaler Tree + Target-Config → SSE Stream mit Progress)
```

Beide Endpoints: Auth-Check via `auth()`, Tile-Access via `requireTileAccess("devops")`.

### Document-Extraction-Pipeline

Server-seitig in `document-extractor.ts`, Dispatcher nach MIME-Type:

| Format | Extractor | Paket |
|---|---|---|
| PDF | `pdf-parse` | bereits im Projekt |
| DOCX | `mammoth` | neu |
| PPTX | `officeparser` | neu |
| MD/TXT | direkt UTF-8 | built-in |
| PNG/JPG | Vision-Content-Part an Foundry-Model | bestehend |

Multi-File-Strategie: Dateien werden einzeln extrahiert und mit Marker `--- DATEI: <filename> ---` zu **einem** Kontext konkateniert. Bilder werden als separate Content-Parts am Prompt angehängt.

Safety-Limits:
- Max 10 Dateien pro Request
- Max 30 MB Gesamt-Upload
- Max ~150k Token Input nach Extraktion (harter Cap mit klarer Fehler-Message)

Extract-Fehler einer einzelnen Datei bricht die Analyse NICHT ab — Datei wird skipped, Warning im Response-Header, User sieht Notification.

### KI-Generation

**Modell:** Azure AI Foundry. Env-Flag `DEVOPS_PROPOSAL_MODEL = "claude-sonnet-4-6" | "gpt-4o"`. Default `claude-sonnet-4-6`, automatischer Fallback auf `gpt-4o` wenn Claude-Endpoint 403/nicht-konfiguriert (mit Log-Warning). Neue Env-Variablen:
- `AZURE_FOUNDRY_CLAUDE_ENDPOINT`
- `AZURE_FOUNDRY_CLAUDE_DEPLOYMENT`
- `AZURE_FOUNDRY_CLAUDE_API_KEY`

Beide Modelle sind Vision-fähig und streamen strukturierten JSON-Output via Vercel AI SDK `streamObject`.

**Zod-Schema** (`proposal-schema.ts`):

```ts
TestCaseStep    = { step: string; expected: string }
TestCase        = { title: string; steps?: TestCaseStep[]; expectedResult?: string }
Task            = { title: string; description: string; testCases: TestCase[] }
Requirement     = { title: string; description: string; tasks: Task[] }
Feature         = { title: string; description: string; requirements: Requirement[] }
Epic            = { title: string; description: string; features: Feature[] }
Proposal        = { epics: Epic[] }
```

Bei Toggle "nur Titel" wird dem Prompt injiziert, dass `steps` und `expectedResult` leer bleiben.

**Prompt-Struktur:**
- System: Rolle "Business Analyst", Work-Item-Type-Definitionen im RSM-Kontext (Epic = strategisches Modul, Feature = Capability, Requirement = konkretes Funktions-Bundle, Task = konkreter Dev-Task, Test Case = Akzeptanztest), Output in Dokumentsprache.
- User: konkatenierte Dokument-Texte + Bildanhänge als Content-Parts + Anweisung "Leite daraus eine vollständige Work-Item-Struktur ab".

### Streaming

- Server: `streamObject` returned einen Stream, der als SSE durchgereicht wird.
- Client: konsumiert via `useObject`-Hook aus `ai/react`. Partial-Objects updaten den Tree progressiv.
- Abbruch: Wenn User "Verwerfen" während Streaming klickt → AbortController cancelt den Request, Server beendet sauber.

### Anlage in Azure DevOps

Endpoint `POST /api/devops/from-document/create`:
- Body: finaler Tree + `projectId` + `areaPath` + `iterationPath`
- Response: SSE Stream mit Events `{ type: "progress", created, total, currentTitle }` und Final-Event `{ type: "done", successes: id[], failures: {title, error}[] }`.

**Erstellungsreihenfolge pro Epic** (Parent muss vor Child existieren):
1. Epic anlegen → `epic.id`
2. Features parallel anlegen mit `System.Parent = epic.id`
3. Requirements parallel anlegen mit Parent = feature.id
4. Tasks parallel anlegen mit Parent = requirement.id
5. Test Cases parallel anlegen mit Link-Type "Tests" (nicht Parent) zum zugehörigen Task. Steps werden in `Microsoft.VSTS.TCM.Steps` als XML serialisiert.

**Parallelisierung:** Epics laufen parallel mit Concurrency-Limit 3. Innerhalb eines Epics werden Levels sequenziell, aber Items innerhalb eines Levels parallel angelegt.

**Gesetzte Felder:**
- `System.Title`, `System.Description` (Description als HTML aus Text, Line-Breaks zu `<br>`)
- `System.AreaPath` — einheitlich aus User-Selection
- `System.IterationPath` — einheitlich aus User-Selection
- `System.WorkItemType` — abhängig vom Hierarchy-Level
- `System.State` = "Proposed"

**Fehlerbehandlung:**
- Einzelnes Work Item fehlgeschlagen → Sub-Tree dieses Items wird komplett skipped (Kinder können ohne Parent nicht existieren).
- Andere Epics laufen weiter.
- Kein Rollback — Teil-Erfolg bleibt bestehen, User sieht Fehlerliste und kann im DevOps-UI manuell nachziehen.

## Auth & Berechtigungen

- NextAuth-Session mit Entra-SSO. DevOps-Scope wie im bestehenden Tab (kein separater PAT).
- Zugriff an DevOps-Tile-Access gekoppelt (`requireTileAccess("devops")`). Keine separate Admin-Gating.

## Edge Cases

- **Dokument ohne extrahierbaren Text** (leeres PDF, Bild ohne Text) → KI gibt `epics: []` zurück → UI zeigt "Keine Struktur ableitbar — bitte anderes/weiteres Dokument".
- **Upload während Stream** — Upload-Button und Project-Dropdown disabled bis Stream beendet oder verworfen.
- **Tree leer nach Edit** — Create-Button disabled, Hinweis "Mindestens 1 Epic nötig".
- **Project-Wechsel nach Generate** — Area/Iteration-Dropdown werden geleert und müssen neu gewählt werden.
- **Reload** — Proposal ist ephemeral, geht verloren. UI zeigt nach Reload wieder leeren Tab.
- **Browser-Tab-Close während Create-Phase** — Server-Operation läuft weiter, aber Fehlerliste erreicht User nicht. Bekanntes Risiko, keine Mitigation in V1.

## i18n & Sprachen

- UI-Labels auf Deutsch (next-intl, bestehende Konvention).
- KI-Output in Dokumentsprache (Deutsch bei deutschen Specs, Englisch bei englischen).

## Feature-Dokumentation

Neues File `docs/features/devops-from-document.md` mit Feature-Beschreibung, User-Flow, API-Endpoints, Env-Vars, Troubleshooting (wird im Zuge der Implementierung geschrieben).

## Ausblick (nicht V1)

- Re-Generate mit Hinweis "Mache Epics gröber" / "mehr Testfälle"
- Area-Auto-Detect pro Epic (KI schlägt vor, User bestätigt)
- Speichern von Proposals als Draft in DB (nicht ephemeral)
- Bulk-Edit über mehrere Nodes
- Zuweisung an User direkt im Proposal
