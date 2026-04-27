# Doc Generator × Knowledge — Kundenhub & Transcript RAG-Picker

**Date:** 2026-04-27
**Status:** Design (brainstormed and approved, pending final spec review)
**Issue:** RSM-Digital-Solutions/Nexus-App#142
**Scope:** MVP — drei Milestones, jeder einzeln deployable

## Context

Issue #142 fordert: Im Doc Generator (`/de/doc-generator`) sollen Kundenhubs aus dem Knowledge-Bereich (Customers + Shared Hubs) und Meeting-Transcripte als auswählbare Wissensquellen für die BRD/SVD-Generierung dienen.

Heute hat der Doc-Generator nur eine Markdown-basierte Generierung aus DevOps-Work-Items + freiem Text. Die geplante Canvas-3-Spalten-UI (`docs/superpowers/specs/2026-04-17-doc-generator-canvas-design.md`) ist nur als M1 Foundation gemerged — Sessions, Sidebar-Tabs, Live-Preview liegen noch auf `improve/doc-generator-canvas` ohne weitere Aktivität. Auf Knowledge-Seite existieren Customer-Hubs (`Customers`-Tabelle, `is_shared`-Flag), pro-Customer Azure-Search-Indizes und ein `loadCustomerAccess`/`requireCustomerAccess`-Permission-Pfad. Transcripte als Datenquelle existieren **nirgendwo** — weder Storage noch Connector noch Parser.

Diese Spec deckt drei Aspekte ab:

1. **Transcript-Subsystem** als neues Knowledge-Asset: eigene Tabelle, Ingestion-Pipeline, Subpage zum Verwalten.
2. **Knowledge-Source-Picker** als wiederverwendbare UI-Komponente mit Multi-Select über drei Quellen-Typen.
3. **RAG-Wiring im Doc-Generator** — Picker-Auswahl wird beim Generieren in den Prompt eingebracht.

Designprinzip: **Hybrid-Pfad** — der Picker landet jetzt im aktuellen Doc-Generator-Dashboard auf `main`, ist aber so geschnitten (eigene shared Component + RAG-Service-Lib), dass die Canvas-UI wenn sie irgendwann gemerged wird denselben Picker einbinden kann ohne ihn neu zu bauen.

## Goals

1. User wählt im Doc-Generator-Sidebar einen oder mehrere Kundenhubs, Shared Hubs und Transcripte aus → bei „Generieren" werden relevante Chunks via federated RAG in den Prompt injiziert.
2. User kann unter `/de/knowledge/transcripts` Meeting-Transcripte (Teams VTT, Facilitator-DOCX, Markdown, paste-text) hochladen, die ingestiert + indexiert werden.
3. User kann inline aus dem Doc-Generator ein Transcript hochladen — entweder als persistentes Wissen oder als Session-only Inline-Inject.
4. Permissions: Wer einen Customer-Hub nicht sehen darf, sieht im Picker weder den Hub noch dessen Transcripte.
5. Post-Generation: User sieht welche Quellen tatsächlich gematcht haben und kann mit erweiterter Suche (Suchhinweis + topK) erneut generieren.

## Non-Goals (MVP)

- Canvas-3-Spalten-UI fertigstellen (separate Spec, separate Initiative).
- Pre-flight Search-Stage / Citation-UI (User pickt explizit Chunks vor LLM-Call).
- Many-to-Many Customer-Tagging an Transcripts (MVP: ein nullable `customer_slug` pro Transcript).
- Ein Toggle „Hub OHNE Transcripte" — Transcripte landen im selben Customer-Index, MVP zeigt sie immer.
- VTT-Live-Streaming-Ingestion (Teams-Recording-Webhook). Upload bleibt manuell.
- Anonymisierung / PII-Redaction von Transcripten — Verantwortung beim Uploader.

## Architektur-Überblick

Vier neue / geänderte Bereiche:

```
features/knowledge/
├── components/transcripts/        ← NEU: Liste, Upload, Detail
├── lib/ingestion/transcript-parser.ts  ← NEU: VTT-Parser, Speaker-Chunking
└── lib/transcripts-api.ts         ← NEU: Client-API analog customer-api.ts

shared/
├── components/knowledge-source-picker/  ← NEU: Modal mit 3 Spalten + Chips
└── lib/
    ├── db/transcripts-client.ts   ← NEU: CRUD für MeetingTranscripts
    ├── rag/knowledge-source-rag.ts ← NEU: Resolver + federated query + Format
    └── ingestion/transcript-ingest.ts ← NEU: Chunk + Embed + Push + Summary

app/
├── [locale]/knowledge/transcripts/{page.tsx, [id]/page.tsx}  ← NEU
└── api/
    ├── knowledge-base/transcripts/{route, [id]/route, [id]/reindex/route}  ← NEU
    └── doc-generator/
        ├── route.ts                      ← GEÄNDERT: nimmt knowledgeSelection
        └── upload-transcript/route.ts    ← NEU: Inline-Upload-Proxy

features/doc-generator/components/
└── doc-generator-dashboard.tsx    ← GEÄNDERT: Picker-Section + Inline-Upload + Verwendete-Quellen-Panel
```

## Datenmodell

### `MeetingTranscripts` Tabelle (Migration `035_meeting_transcripts.sql`)

| Column | Type | Notes |
|---|---|---|
| `id` | `UNIQUEIDENTIFIER` PK DEFAULT NEWID() | |
| `title` | `NVARCHAR(300)` NOT NULL | User-vergeben oder aus Filename abgeleitet |
| `customer_slug` | `NVARCHAR(64)` NULL | FK → `Customers(slug)` ON DELETE SET NULL |
| `index_name` | `NVARCHAR(128)` NOT NULL | Persistiert wo die Chunks liegen — `customer.primary_index` oder `meeting-transcripts-shared` |
| `occurred_at` | `DATETIME2` NULL | Meeting-Datum (auto aus VTT-Header oder vom User gesetzt) |
| `source_type` | `NVARCHAR(32)` NOT NULL | `'vtt' \| 'docx' \| 'md' \| 'paste'` |
| `original_filename` | `NVARCHAR(500)` NULL | |
| `raw_text` | `NVARCHAR(MAX)` NOT NULL | Klartext für Re-Index + UI-Anzeige |
| `summary` | `NVARCHAR(MAX)` NULL | LLM-generierte Zusammenfassung (eigener Index-Chunk) |
| `summary_generated_at` | `DATETIME2` NULL | |
| `chunk_count` | `INT` NOT NULL DEFAULT 0 | |
| `indexed_at` | `DATETIME2` NULL | NULL = noch nicht erfolgreich indexiert |
| `index_status` | `NVARCHAR(16)` NOT NULL DEFAULT 'pending' | `'pending' \| 'indexing' \| 'ready' \| 'failed'` |
| `index_error` | `NVARCHAR(MAX)` NULL | |
| `uploaded_by` | `NVARCHAR(255)` NOT NULL | User-Email |
| `created_at` / `updated_at` | `DATETIME2` NOT NULL DEFAULT GETUTCDATE() | |

**Indices:**
- `IX_MeetingTranscripts_customer_slug ON (customer_slug)` — Picker-Filter
- `IX_MeetingTranscripts_occurred_at ON (occurred_at DESC)` — „neueste zuerst"
- `IX_MeetingTranscripts_uploaded_by ON (uploaded_by)` — Permission für kunden-lose

**Soft-Delete:** Kein `is_active` im MVP. Hard-Delete via DELETE-Endpoint, Index-Cleanup ist Teil derselben Operation.

### Storage-Verteilung

| Transcript-Typ | Index | Permission |
|---|---|---|
| `customer_slug` gesetzt | **`Customers.primary_index` des Kunden**, mit `metadata_type='transcript_chunk' \| 'transcript_summary'` | erbt von `requireCustomerAccess` |
| `customer_slug = NULL` | Eigener Index **`meeting-transcripts-shared`** | alle mit Knowledge-Tile (analog Shared Hubs) |

**Konsequenzen:**
- Customer-Delete = Index-Drop räumt Transcripte automatisch mit.
- Federated Search „Kundenhub X" liefert SharePoint-/DOCX-/Transcript-Chunks gemischt — was im BRD-Use-Case meist gewollt ist.
- Tier-Limit-Impact = +1 Index (`meeting-transcripts-shared`), nicht pro Kunde.

### Azure-Search-Index-Schema (für `meeting-transcripts-shared` und für Transcript-Chunks im Customer-Index)

```typescript
{
  id: string,                  // `${transcript_id}__c${chunk_idx}` oder `${transcript_id}__summary`
  content: string,
  content_vector: float[3072], // text-embedding-3-large
  metadata_source: string,     // transcript title
  metadata_object: string,     // speaker name oder "summary"
  metadata_type: string,       // 'transcript_chunk' | 'transcript_summary'
  metadata_line_start: int,    // start_time in Sekunden
  metadata_line_end: int,      // end_time in Sekunden
  transcript_id: string,       // Filter-Targeting wenn einzelnes Transcript gepickt wird
  customer_slug: string|null,
  occurred_at: string,         // ISO datetime
  uploaded_by: string,
}
```

Schema-Kompatibilität: Die zusätzlichen Felder (`transcript_id`, `customer_slug`, `occurred_at`, `uploaded_by`) müssen im bestehenden Customer-Chunk-Index als optional zugefügt werden. Bei existierenden Customer-Indizes erfordert das ein Index-Schema-Update via Azure-Search SDK (nicht-disruptiv: optionale Felder werden bei alten Chunks `null` zurückgeben).

## Ingestion-Pipeline

### VTT-Parser (`features/knowledge/lib/ingestion/transcript-parser.ts`)

Input: VTT-File-Bytes. Output: `Cue[]` mit `{speaker, startSec, endSec, text}`.

WebVTT-Spec-Parser:
- Cue-Header: `00:01:23.456 --> 00:01:30.789`
- Speaker via Voice-Tag `<v Speaker Name>` oder Default-Pattern „Sprecher: Text" / „Speaker: Text"
- Cue-Body: Text mit Tag-Strip

### Speaker-Wechsel-basiertes Chunking

```
buffer = []
for cue in cues:
    if buffer leer oder cue.speaker == buffer.last.speaker:
        buffer.append(cue)
        if buffer.tokens > 600:
            emit_chunk(buffer); buffer = []
    else:
        if buffer.tokens >= 200:
            emit_chunk(buffer); buffer = [cue]
        else:
            buffer.append(cue)
            if buffer.tokens > 600:
                emit_chunk(buffer); buffer = []
emit_chunk(buffer) wenn nicht leer
```

Pro Chunk: `{content, speakers: [Sprecher der Cues], start_time, end_time, token_count}`.

### Format-Adapter (DOCX, MD, paste-text)

DOCX: nutzt existierenden `features/knowledge/lib/ingestion/docx-parser.ts` → roher Text. MD: 1:1. Paste-text: 1:1.

Ohne Sprecher-Markup: Fixed-Size-Chunks à 500 Tokens mit 50-Token-Overlap. `metadata_object` = leer, `start_time`/`end_time` = null.

### Auto-Summary (Foundry-Call)

- Modell: GPT-5.4 mini via Foundry (matching Memory: „Nur Azure Foundry Modelle" + „devops-from-document": GPT-5.4 default).
- Prompt: „Fasse das folgende Meeting-Transcript in 3-6 Sätzen zusammen. Nenne die Hauptthemen, Entscheidungen, Action Items. Auf Deutsch."
- Output wird als eigener Chunk mit `metadata_type='transcript_summary'`, `metadata_object='summary'`, `start_time=null` indexiert.
- Score-Boosting bei Search: `effectiveScore = score + (type === 'transcript_summary' ? 0.05 : 0)` — kleine Bevorzugung damit Summary bei thematischen Queries oben mitspielt.

### Embedding + Index-Push

Embedding-Service: `text-embedding-3-large` via Azure OpenAI (existing setup in `shared/lib/rag/rag-search.ts`). Batch-Embed (16 chunks/call) für Throughput. Push via `IndexClient.uploadDocuments`.

### Async Pipeline-Status

```
POST /api/knowledge-base/transcripts
  ↓ insert MeetingTranscripts row, status='pending'
  ↓ return { id }
  ↓ kick off background ingest (fire-and-forget Promise, nicht blocking response)

ingest():
  status='indexing'
  parse → chunk → embed → push → summary → push_summary
  status='ready', chunk_count=N, indexed_at=now
  on error: status='failed', index_error=stack
```

UI pollt `/api/knowledge-base/transcripts/[id]` alle 2s solange `index_status='indexing'`.

## API-Endpoints

### Transcript-CRUD (`/api/knowledge-base/transcripts`)

```
GET    /api/knowledge-base/transcripts
  Query: ?customer=<slug>&from=<iso>&to=<iso>&q=<title-substring>
  Response: { transcripts: TranscriptListItem[] }

POST   /api/knowledge-base/transcripts
  Body: multipart/form-data ODER JSON {title, customer_slug?, occurred_at?, source_type, raw_text}
  Response: { id, status: 'pending' }

GET    /api/knowledge-base/transcripts/[id]
  Response: { transcript: TranscriptDetail }

PATCH  /api/knowledge-base/transcripts/[id]
  Body: { title?, customer_slug?, occurred_at?, raw_text? }
  raw_text geändert → kickt Re-Index automatisch
  customer_slug geändert → kickt Re-Index, der alte Chunks aus altem Index löscht und neue in neuen Index pusht; index_name wird auf neuen Wert aktualisiert
  Response: { transcript }

DELETE /api/knowledge-base/transcripts/[id]
  Löscht DB-Row + alle Chunks im Index (filter by transcript_id)
  Response: { ok: true }

POST   /api/knowledge-base/transcripts/[id]/reindex
  Response: { status: 'indexing' }
```

### Doc-Generator-Wiring

```
POST /api/doc-generator
  Body (erweitert):
    {
      ...bestehend,
      knowledgeSelection?: {
        customerHubs: string[],
        sharedHubs: string[],
        transcriptIds: string[],
        inlineFiles: Array<{ name, rawText, tokens }>
      },
      searchHint?: string,    // optional, für Re-Generate
      topK?: number           // default 5, max 20
    }
  Response (erweitert):
    {
      ...bestehend,
      usedSources: Array<{ source, object, type, score, originIndex, contentSnippet }>
    }

POST /api/doc-generator/upload-transcript
  Body: multipart oder JSON, persist=bool
  Wenn persist=true: proxied an /api/knowledge-base/transcripts
  Wenn persist=false: parsed + tokenisiert + token_count zurück, ohne Persistierung
  Response: persist=true → { transcript_id }; persist=false → { rawText, tokens, name }
```

### Knowledge-Source-Picker-Daten (existierende Endpoints, nicht neu)

Der Picker liest:
- `GET /api/knowledge-base/customers?scope=customers` (existiert)
- `GET /api/knowledge-base/customers?scope=shared` (existiert)
- `GET /api/knowledge-base/transcripts` (neu, siehe oben)

## Permission-Modell

| Action | Erlaubt für |
|---|---|
| List/Read Customer-Transcript | Wer den Customer-Hub sehen darf (`canAccessCustomer`) |
| List/Read kunden-loses Transcript | Jeder mit Knowledge-Tile-Zugang |
| Create Transcript mit `customer_slug` X | Wer den Customer-Hub X sehen darf |
| Create kunden-loses Transcript | Jeder mit Knowledge-Tile-Zugang |
| Update/Delete Transcript | Uploader ODER Admin |
| Reindex Transcript | Uploader ODER Admin |
| Generieren mit Picker-Auswahl | Server validiert jedes Item gegen die User-Berechtigung; bei Verstoß → 403 mit Hinweis welches Item nicht erlaubt war |

Implementierung: helper `requireTranscriptAccess(transcriptId, mode: 'read' | 'write')` in `shared/lib/auth/transcript-access.ts`, analog zu `requireCustomerAccess`.

Im Doc-Generator-Endpoint werden gepickte Items vor der Search-Phase gegen den Access-Context geprüft. Picker-Endpoint filtert serverseitig — Defense-in-Depth: clientseitig zwar versteckt, aber API darf nicht vertrauen.

## RAG-Service (`shared/lib/rag/knowledge-source-rag.ts`)

Eine wiederverwendbare Lib mit folgender Signatur:

```typescript
export interface KnowledgeSelection {
  customerHubs: string[];
  sharedHubs: string[];
  transcriptIds: string[];
  inlineFiles: Array<{ name: string; rawText: string; tokens: number }>;
}

export interface RagResult {
  promptBlock: string;        // formatierter Markdown-Block, ready für Inject
  usedSources: SourceHit[];   // strukturiert für UI-Anzeige
  totalTokens: number;
}

export async function buildKnowledgeRagBlock(opts: {
  selection: KnowledgeSelection;
  query: string;              // gebaut aus Work-Items + Context + searchHint
  topK?: number;              // default 5
  accessCtx: CustomerAccessContext; // für Permission-Validation
}): Promise<RagResult>
```

### Resolver-Logik

```
indices = new Set()
filters = []  // Liste von { index, expr }
inlineBlocks = []

for slug in customerHubs:
    customer = getCustomerBySlug(slug)
    indices.add(customer.primary_index)

for slug in sharedHubs:
    sharedHub = getCustomerBySlug(slug)
    indices.add(sharedHub.primary_index)

# Transcripte: gruppiert nach index
transcripts_by_index = {}
for id in transcriptIds:
    t = getTranscript(id)
    transcripts_by_index[t.index_name].push(id)

for index, ids in transcripts_by_index:
    indices.add(index)
    filters.push({ index, expr: `transcript_id eq '${ids[0]}' or ...` })

# Inline-Files: full-text inject, kein Search
for file in inlineFiles:
    inlineBlocks.push(formatInlineBlock(file))
```

### Search-Phase

`indexManager.federatedSearch(query, [...indices])` mit per-Index `filter` aus `filters`. Hinweis: federated search übernimmt heute kein per-Index-Filter — bestehende Implementierung muss erweitert werden um `Map<indexName, filterExpr>` zu akzeptieren. Fallback: parallele Direkt-Searches mit eigener Aggregation.

### Format-Phase

```
## Relevanter Kontext aus Knowledge Base

**WICHTIG:** Nutze die folgenden Quellen als Referenz. Wenn du dich auf eine Quelle beziehst, zitiere mit `[Quelle: <name>]`. Erfinde KEINE Objekte, Felder oder Zusammenhänge die hier nicht dokumentiert sind.

### Kundenhub: ACME GmbH
[Source: vendor-onboarding.docx, Score 0.81]
...

### Shared Hub: BC Standard
[Source: PostingSetup.al @ 145-189, Score 0.74]
...

### Transcript: Kickoff 2026-04-15 (Sprecher: J. Müller @ 00:12:34-00:13:22)
[Score 0.71]
...

### Inline-Datei: facilitator-summary.md (8.2k Tokens, vollständig)
...
```

Der Block wird vor `Erstelle nun das vollständige BRD/SVD...` in den User-Prompt injiziert (siehe heutige `app/api/doc-generator/route.ts`).

### Token-Budget

- Per-Source-Limit: `topK` Chunks à ~500 Tokens
- Hard-Cap: 50.000 Tokens für den gesamten Knowledge-Block. Wenn überschritten: Chunks werden nach Score sortiert + von unten gekürzt, mit Hinweis im Block „X weitere Chunks aus Token-Budget-Gründen weggelassen".
- Inline-Files mit > 8k Tokens werden im Frontend bereits geblockt → erreichen den RAG-Service nicht.

### Re-Generate mit erweiterter Suche

Im Body kommt `searchHint: string` plus `topK: 1..20`. Der Resolver baut die Query als `${baseQuery} ${searchHint}` und der federated search nutzt das erhöhte topK. Sonst identisch.

## UI

### Knowledge-Source-Picker (`shared/components/knowledge-source-picker/`)

Drei Sub-Komponenten:
- `<KnowledgeSourcePicker>` — Wrapper, hält Selection-State, rendert Trigger + Modal + Chips
- `<KnowledgeSourceModal>` — 3-Spalten-Layout mit Filter-/Suche-Inputs
- `<KnowledgeSourceChips>` — kompakte Chips mit Remove-X für gewählte Items

Props:
```typescript
{
  value: KnowledgeSelection;
  onChange: (next: KnowledgeSelection) => void;
  // Permission wird vom Endpoint-Server gefiltert; UI zeigt was kommt
}
```

Wiederverwendbar im Canvas (Phase 2) ohne Anpassung.

### Doc-Generator-Sidebar-Wiring

Neue Section nach „DevOps-Projekt"-Selector und vor Work-Items-Liste. Picker-Trigger öffnet das Modal. Inline-Upload-Link öffnet einen separaten `<TranscriptUploadDialog>`.

Token-Counter unter den Chips:
```
estimated_tokens =
    (customerHubs.length + sharedHubs.length + transcriptIds.length) * topK * AVG_CHUNK_TOKENS
  + Σ inlineFiles.tokens
```
Mit `AVG_CHUNK_TOKENS = 500`. Yellow-Warning ab 30k, Red-Warning ab 50k.

### Inline-Transcript-Upload-Dialog

```
- Tabs „Datei hochladen" / „Text einfügen"
- Title (auto aus filename)
- Datum (auto aus VTT-Header wenn extrahierbar, sonst leer)
- Customer-Dropdown (Customer Hubs filtered by access + „Kein Kunde")
- Toggle „Zum dauerhaften Kundenwissen hinzufügen" (default an)
  - aus + ≤ 8k Tokens → wird als InlineFile in Selection gehängt
  - aus + > 8k Tokens → blocked mit Hinweis
- Submit
```

### `/de/knowledge/transcripts` Subpage

Standalone Top-Level-Verwaltung:
- Liste mit Filter (Datum-Range, Customer, Volltext-Suche im Titel)
- Pro Zeile: Titel, Customer-Badge oder „—", Datum, Indexstatus-Indicator, Chunk-Count, Aktionen (Detail / Reindex / Delete)
- „+ Neues Transcript" Button → öffnet denselben Upload-Dialog wie inline (ohne Persist-Toggle, hier ist Persistierung Pflicht)
- Detail-Page `/de/knowledge/transcripts/[id]`: zeigt raw_text + summary + chunks-Anzahl + Edit/Reindex/Delete

### Post-Generation-Panel

Unter dem generierten Markdown im Doc-Generator-Output:

```
─────────────────────────────────────────────
📚 Verwendete Quellen (8 Chunks, 9.243 Tokens)
─────────────────────────────────────────────
• [BC Standard] Posting Setup Workflow.al @ 145-189 (Score 0.81)
• [ACME GmbH] vendor-onboarding.docx (Score 0.74)
• [Kickoff 2026-04-15 — Sprecher: J. Müller @ 12:34] ... (Score 0.71)
...
─────────────────────────────────────────────
[ Mit erweiterter Suche neu generieren ▾ ]
```

Click → Inline-Form:
```
Suchhinweis: [____________________________]
Treffer pro Quelle: [Slider 1-20, default 5]
[ Neu generieren ]
```

## Page-Layout-Contract-Konformität

`/de/knowledge/transcripts` und `/[id]` halten sich an die Repo-CLAUDE.md-Regeln:
- Kein eigener Back-Button / Settings-Button (TopBar global).
- Page-Titel via `usePageTitle("Meeting-Transcripte")`.
- Keine eigenen `max-w-4xl mx-auto` Wrapper.
- Kein eigenes `min-h-screen` + `bg-[#0B1120]`.
- URL-Plural: `/transcripts` (Liste) + `/transcripts/[id]` (Detail).

## Foundry-Pflicht

Memory-Constraint: „Nur Azure Foundry Modelle" für LLM/Embedding. Auto-Summary-Call nutzt **Foundry-Endpoint mit GPT-5.4 mini**, keine direkten OpenAI-/Anthropic-Calls. Embedding bleibt bei `text-embedding-3-large` über Azure OpenAI (matching `shared/lib/rag/rag-search.ts`).

## Milestones

### M1 — Datenfundament + CRUD-API

- Migration `035_meeting_transcripts.sql`
- `shared/lib/db/transcripts-client.ts`
- `features/knowledge/lib/ingestion/transcript-parser.ts` (VTT + DOCX/MD/paste-Adapter)
- `shared/lib/ingestion/transcript-ingest.ts` (Chunk + Embed + Push + Summary, async-pipeline)
- `shared/lib/auth/transcript-access.ts`
- API: `/api/knowledge-base/transcripts/...` komplett
- Schema-Update für bestehende Customer-Indizes (neue optionale Felder)
- Index-Provisionierung `meeting-transcripts-shared`
- Smoke-Test: VTT-Upload → Status-Polling → Detail-GET zeigt `index_status='ready'` + `chunk_count > 0`

**Shippable als headless-Foundation, kein UI nötig.**

### M2 — Knowledge-Verwaltung-Subpage

- `/de/knowledge/transcripts/page.tsx` (Liste)
- `/de/knowledge/transcripts/[id]/page.tsx` (Detail)
- `<TranscriptUploadDialog>` (für M3 wiederverwendet)
- `<TranscriptListItem>`, Filter-Controls
- Edit-/Reindex-/Delete-Aktionen
- Knowledge-Page-Header bekommt einen Button „Meeting-Transcripte" als Link analog zum existierenden „Kunden-Hub"-Button

**Shippable als Standalone-Feature: User können Transcripte hochladen und durchsuchen, auch ohne Doc-Generator-Anbindung.**

### M3 — Doc-Generator-Wiring + RAG

- `shared/components/knowledge-source-picker/*`
- `shared/lib/rag/knowledge-source-rag.ts` + Federated-Search-Erweiterung um per-Index-Filter
- `app/api/doc-generator/route.ts` (knowledgeSelection, searchHint, topK, usedSources)
- `app/api/doc-generator/upload-transcript/route.ts`
- `features/doc-generator/components/doc-generator-dashboard.tsx` (Picker-Section, Inline-Upload, Verwendete-Quellen-Panel, Re-Generate-Button)
- E2E-Test: Pick Customer-Hub + Shared-Hub + Transcript → Generate → Output enthält BRD-Markdown + usedSources zeigt Hits aus allen drei Quellen

**Release-Candidate. Damit ist #142 abgehakt.**

## Open Questions for Implementation Plan

1. Hat der existierende `indexManager.federatedSearch` einen Per-Index-Filter? Heute akzeptiert er nur globale Options. → Lib-Erweiterung nötig.
2. Gibt es eine bestehende Background-Job-Infrastruktur für Async-Ingestion, oder ist Fire-and-Forget-Promise im Request-Handler OK? Letzteres ist auf Azure App Service riskant (Process kann während Stop-Signal sterben). Alternativ: Cron-Worker pollt `index_status='pending'`.
3. Index-Schema-Update für bestehende Customer-Indizes via Azure Search SDK — gibt es einen Migration-Helper, oder müssen wir es als One-Off-Script bauen?
4. Rate-Limit für Embedding-Calls bei großen Transcripten (2h-VTT ≈ 200-300 Chunks ≈ 200-300 Embedding-Calls). Azure OpenAI hat Rate-Limits — Backoff-Strategie nötig.
5. Wenn ein Customer-Slug eines persistierten Transcripts via PATCH geändert wird: Chunks müssen aus dem alten Index gelöscht und in den neuen gepusht werden. Reindex-Pfad erforderlich.

## Risks

- **Azure Search Tier-Limit**: aktueller Tier-Limit (50 für S1) ist bekannt. `meeting-transcripts-shared` als +1. Pro-Customer kommt nichts dazu → unkritisch.
- **Permission-Drift bei Customer-Slug-Änderung**: wenn ein Transcript via PATCH einem anderen Kunden zugewiesen wird, ändern sich die Read-Berechtigungen. Reindex muss sauber alte Chunks aus altem Index killen.
- **Auto-Summary halluziniert**: Mitigation — Summary-Chunk wird im Format-Block klar als „Zusammenfassung" gekennzeichnet, nicht als Quellenzitat. LLM beim Generieren wird im Prompt instruiert, Summary als Orientierung zu nutzen, nicht zu zitieren.
- **VTT-Format-Vielfalt**: Teams-VTT vs. anderer Provider können abweichen (Speaker-Tag-Format unterscheidet sich). MVP testet gegen Teams-Output; weitere Provider als Folge-Issue.
- **Token-Counter vs. Realität**: Schätzung kann ±50 % daneben liegen, weil Azure-Search keinen Token-Count zurückgibt. Mitigation: post-hoc echter Counter, Schätzung nur als grobe Orientierung im UI.
- **Background-Ingest stirbt mit App-Service-Restart**: bei Deploy/Restart währen Ingest → `index_status='indexing'` bleibt hängen. Mitigation: Recovery-Cron der `index_status='indexing'` älter als 10min auf `failed` setzt; User-Trigger „Reindex" repariert.
