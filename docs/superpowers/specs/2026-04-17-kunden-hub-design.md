# Kunden-Hub — Design Spec (V1)

**Status:** Draft → pending User-Review
**Datum:** 2026-04-17
**Branch:** `feature/kunden-hub`
**Author:** Claude + Jonas

---

## 1. Kontext und Motivation

Die Knowledge Base ist technisch gut (Azure AI Search, Vector Embeddings, AL-Parser, GitHub-Sync), wird aber von Beratern kaum genutzt, weil sie sich wie ein separates Tool anfühlt. Strategisches Ziel: **"In die Nutzung bringen"** (siehe `Knowledge Base Strategy.md` im Vault).

Dieses Dokument spezifiziert den **Kunden-Hub** als erstes von drei geplanten Features der nächsten Iteration:
1. **Kunden-Hub** (dieses Dokument)
2. Universal Dropzone (späteres Feature)
3. "Zu Knowledge"-Button im Dev Board bei Ticket-Close (späteres Feature)

### Nord-Stern für V1
Pro Kunde existiert eine zentrale Anlaufstelle, auf der alles zu diesem Kunden sichtbar ist: automatisch generiertes Profil, Prozess-Übersicht, indexierte Quellen mit Freshness-Indicator, ein freier Notiz-Bereich (der mit-indexiert wird) und ein Chat, der über Kunden-Index + Global-Patterns-Index antwortet.

### Was heute fehlt
- Kein Kunden-Datenmodell. `knowledgeIndex` existiert nur als String-Attribut in `DevBoardConfig.project_repo_map[project].knowledgeIndex`.
- `shared/lib/azure/index-manager.ts` hardcodet drei Indices (`bc-expert-index`, `bc-partner-index`, `bc-customer-index`). Kein Mechanismus für dynamische Kunden-Indices.
- Die Knowledge-Seite `/de/knowledge` ist monolithisch — kein Kunden-Segment, kein Profil, kein Freshness-Indicator, kein Mermaid.

---

## 2. Scope

### In-Scope (V1)

1. **Neue Tabelle `Customers`** mit Auto-Migration aus existierenden `knowledgeIndex`-Einträgen
2. **Dynamische Kunden-Indices** in Azure AI Search (ein Index pro Kunde, Name = `Customers.primary_index`)
3. **Global-Patterns-Index** (`nexus-patterns-global`) — lazy auto-angelegt, V1 read-only für federated Chat-Queries
4. **Kunden-Übersichtsseite** `/de/knowledge/customers` mit Grid aller Kunden
5. **Kunden-Hub-Seite** `/de/knowledge/customer/[slug]` mit Profil, Mermaid-Prozessdiagramm, Quellen-Liste, Notizen-Editor, Qualitäts-Score, Chat-Block
6. **Auto-Profil-Generation** via Claude (Overview, BC-Setup, Integrationen, Besonderheiten, Mermaid) — cached, Refresh-Button + Auto-Trigger bei ≥10 neuen Chunks
7. **Notizen → Index** Flow (Notiz-Inhalt wird als Chunk `customer-notes` indexiert, taucht in Chat-Quellen auf)
8. **Federated Chat** über Kunden-Index + Global-Index, mit Quellen-Herkunftsangabe im UI
9. **Edit-Dialog** für Name/Farbe/BC-Version/SharePoint-URL/Teams-Channel-ID
10. **Dev-Board-Anpassung (minimal):** `knowledgeIndex`-Dropdown im Config-Dialog zeigt Kundennamen; pro Card-Detail gibt es einen "→ Kunden-Hub"-Link

### Out-of-Scope (V1, kommt später)

- Universal Dropzone (PDF-OCR, Office, Audio, Video) — eigenes Feature
- "Zu Knowledge"-Button im Dev Board bei Ticket-Close — eigenes Feature
- Schreiben in den Global-Patterns-Index (Cross-Customer-Pattern-Erkennung) — nur Lesen in V1
- Meeting-Transkripte / SharePoint-Webhooks / Outlook-Add-In / Teams-Bot / VS-Code-Extension — spätere Iterationen
- Multi-User-Permissions pro Kunde (Row Level Security für Customer-Zugriff) — V1: alle authentifizierten Berater sehen alle Kunden
- Notizen-Versioning / History — V1: letzte Version überschreibt
- Kunden-Löschen-Flow mit automatischem Azure-Search-Index-Cleanup — V1: DB-Löschung, Index bleibt bestehen (Admin-Cleanup)
- Logo-Upload / Ansprechpartner / Kundennummer — leicht nachziehbar, aber nicht in V1

---

## 3. Datenmodell

### 3.1 Neue Tabelle `Customers`

Migration `shared/lib/db/migrations/015_customers.sql`:

```sql
CREATE TABLE Customers (
    id                UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    slug              NVARCHAR(64)   NOT NULL UNIQUE,
    name              NVARCHAR(200)  NOT NULL,
    primary_index     NVARCHAR(128)  NOT NULL UNIQUE,
    bc_version        NVARCHAR(16)   NULL,
    color             NVARCHAR(16)   NULL,
    sharepoint_url    NVARCHAR(512)  NULL,
    teams_channel_id  NVARCHAR(128)  NULL,
    profile_json      NVARCHAR(MAX)  NULL,
    profile_updated_at DATETIME2     NULL,
    profile_chunk_count_at_last_gen INT NULL,
    created_at        DATETIME2      NOT NULL DEFAULT GETUTCDATE(),
    updated_at        DATETIME2      NOT NULL DEFAULT GETUTCDATE()
);

CREATE INDEX IX_Customers_slug ON Customers(slug);
CREATE INDEX IX_Customers_primary_index ON Customers(primary_index);
```

**Feld-Erläuterung:**
- `slug`: URL-safe Identifier (z.B. `fischer-gmbh`), für Routen
- `primary_index`: Name des Azure-AI-Search-Index dieses Kunden
- `profile_json`: Claude-generiertes Profil (JSON mit `overview`, `bc_setup`, `integrations`, `specialties`, `mermaid`-Felder)
- `profile_chunk_count_at_last_gen`: Snapshot der Chunk-Zahl zum Zeitpunkt der letzten Profil-Generierung (für Auto-Trigger bei ≥10 neuen Chunks)

### 3.2 Auto-Migration existierender `knowledgeIndex`-Einträge

Idempotenter Service `shared/lib/db/customers-migration.ts`, aufgerufen:
- beim ersten GET `/api/knowledge-base/customers`
- zusätzlich explizit als POST `/api/knowledge-base/customers/migrate-from-devboard`

**Ablauf:**
1. SELECT alle `DevBoardConfig.project_repo_map`-Einträge (JSON-Spalte parsen)
2. Distinct `knowledgeIndex`-Werte extrahieren
3. Pro Index: wenn noch kein `Customers`-Eintrag mit `primary_index = indexName` existiert → INSERT mit `slug = sanitize(indexName)`, `name = indexName`
4. Bei Konflikt: überschreibt nichts, überspringt den Eintrag

### 3.3 Slug-Sanitization

Funktion `sanitizeSlug(input: string): string`:
- lowercase
- Umlaute: `ä→ae, ö→oe, ü→ue, ß→ss`
- Nur `a-z0-9-` erlaubt, Rest → `-`
- Mehrfach-Dashes zusammenziehen, Trim
- Bei DB-Kollision: `-2`, `-3`, … anhängen

---

## 4. Azure AI Search: Index-Management

### 4.1 Dynamische Kunden-Indices

Erweiterung von `shared/lib/azure/index-manager.ts`:

```ts
// Neu
async listCustomerIndices(): Promise<{ slug: string; name: string; indexName: string }[]>
async ensureCustomerIndex(indexName: string): Promise<void>
async getIndexChunkCount(indexName: string): Promise<number>
async getIndexSourceFacets(indexName: string): Promise<SourceFacet[]>
```

**`ensureCustomerIndex`** nutzt das existierende Chunk-Schema aus `app/api/knowledge-base/service.ts` (Feldliste: `id, content, content_raw, metadata_source, metadata_type, metadata_object, metadata_line_start, metadata_line_end, embedding, ...`). Wenn der Index nicht existiert, wird er mit demselben Schema angelegt.

**`KNOWN_INDICES`** bleibt bestehen (für die aktuelle Chat-Route, die noch Federated über alle drei Schreibt). Im Chat-Code wird stattdessen `customerSlug` bevorzugt, wenn gesetzt.

### 4.2 Global-Patterns-Index

- Name konstant: `nexus-patterns-global`
- `ensureGlobalPatternsIndex()` wird beim Server-Start (oder on-first-use im Chat) gerufen
- Schema identisch zu Kunden-Indices
- V1 read-only: nur Queries, kein Ingest von irgendeiner Quelle

### 4.3 Freshness-Indicator

- Jeder Chunk hat `metadata_source` (Dateipfad) und einen impliziten `@search.captions`-fähigen Timestamp via `created_at`
- Pro Quelle (facet) wird `MAX(created_at)` berechnet — das ist die "Freshness"
- Ampel:
  - Grün: < 30 Tage alt
  - Gelb: 30-90 Tage alt
  - Rot: > 90 Tage alt

Implementation: neue API `/api/knowledge-base/customers/[slug]/sources` fragt Azure Search ab, aggregiert pro `metadata_source` die jüngste `created_at`, und gibt sortiert nach Freshness absteigend zurück.

**Wichtig:** Das bestehende Schema in `service.ts` muss ein `created_at`-Feld haben. Wenn nicht, Migration via Azure Search `updateIndex` — und Backfill für bestehende Chunks via Batch-Re-Index (out-of-scope für V1 wenn Feld schon da ist; wenn nicht: Aufwand ~0.5 Tag).

*(Action Item für Implementierungs-Plan: Schema-Check in `service.ts`, ob `created_at` schon da ist. Falls nicht → Migration in V1 mit aufnehmen, da Freshness-Feature davon abhängt.)*

---

## 5. API-Endpoints

Alle neuen Routen unter `/api/knowledge-base/customers/`:

| Route | Methode | Auth | Zweck |
|---|---|---|---|
| `/api/knowledge-base/customers` | GET | `knowledge` Tile-Access | Liste aller Kunden (id, slug, name, color, bc_version, chunk_count, last_source_update) |
| `/api/knowledge-base/customers` | POST | `knowledge` | Neuen Kunden anlegen. Body: `{ name, slug?, primaryIndex?, bcVersion?, color?, ... }`. Wenn `slug`/`primaryIndex` leer → aus Name abgeleitet |
| `/api/knowledge-base/customers/[slug]` | GET | `knowledge` | Kunden-Details + aktuelles `profile_json` |
| `/api/knowledge-base/customers/[slug]` | PATCH | `knowledge` | Edit der Metadaten: `name, color, bc_version, sharepoint_url, teams_channel_id`. **Nicht** für Notizen — die gehen über eigenen PUT-Endpoint (siehe unten), weil sie re-indexiert werden müssen |
| `/api/knowledge-base/customers/[slug]` | DELETE | `admin` | Soft-Delete (nur DB-Eintrag), Azure Search Index bleibt |
| `/api/knowledge-base/customers/[slug]/profile/regenerate` | POST | `knowledge` | Triggert Claude-Profil-Generation, überschreibt `profile_json` |
| `/api/knowledge-base/customers/[slug]/notes` | PUT | `knowledge` | Speichert Notizen → löscht alte `customer-notes`-Chunks → re-indexiert neue Notiz |
| `/api/knowledge-base/customers/[slug]/sources` | GET | `knowledge` | Quellen-Liste mit Freshness-Timestamps, sortiert nach Freshness DESC |
| `/api/knowledge-base/customers/migrate-from-devboard` | POST | `admin` | Idempotente Auto-Migration aus `DevBoardConfig.project_repo_map` |

**Bestehende Route erweitert:**
- `/api/chat` bekommt optionalen Parameter `customerSlug`. Wenn gesetzt:
  - `targetIndex = customer.primary_index`
  - Zusätzlich `nexus-patterns-global` federated
  - Antwort-Metadaten enthalten `__origin_index` pro Quelle

---

## 6. UI-Komponenten & Seiten

### 6.1 Übersichtsseite `/de/knowledge/customers/page.tsx`

- Header: "Kunden" + Button "Neuer Kunde" (öffnet Dialog mit `name, slug, primary_index, bc_version, color` — Defaults abgeleitet vom Namen)
- Such-Input (client-side Filter)
- Grid aller Kunden — Karten-Komponente `CustomerCard`:
  - Farbakzent links (aus `color`)
  - Name, BC-Version-Badge
  - Metrik: "X Quellen · zuletzt aktualisiert YY"
  - Klick → `/de/knowledge/customer/[slug]`

### 6.2 Hub-Seite `/de/knowledge/customer/[slug]/page.tsx`

Layout von oben nach unten:

**Header-Leiste**
- Breadcrumb: Knowledge › Kunden › [Name]
- Kundenname (groß), Farbakzent, BC-Version-Badge
- Actions rechts: "Profil neu generieren", "Einstellungen" (öffnet Edit-Dialog)

**Profil-Karte (2-Spalten, `CustomerProfileCard`)**
- Links (2/3): Markdown-Text aus `profile_json.overview` + `bc_setup` + `integrations` + `specialties`
- Rechts (1/3): Mermaid-Diagramm aus `profile_json.mermaid` (Renderer: existierend prüfen, sonst `mermaid` npm-Package einführen)
- Unten: "zuletzt aktualisiert: X" + kleiner Regenerate-Button
- Fallback wenn `profile_json === null`: CTA "Noch kein Profil generiert · [Jetzt generieren]"

**Quellen-Liste (`CustomerSourcesList`)**
- Tabelle: Quelle | Typ | Chunks | Freshness-Ampel | Actions (Delete)
- Default-Sort: Freshness DESC
- Oben: Drop-Zone (reuse `KnowledgeBaseDialog`-Upload mit fest gesetztem `targetIndex`)

**Notizen-Block (`CustomerNotesEditor`)**
- Markdown-Textarea, Preview-Toggle
- Save-Button → PUT `/notes`
- Info-Hinweis: "Dieser Text ist im Kunden-Chat verfügbar und erscheint in Quellenangaben als 'internal-notes'."

**Qualitäts-Score-Widget (`CustomerQualityScore`)**
- Score 0-100, berechnet aus:
  - Anzahl Quellen (weighted)
  - Diversität der `metadata_type`-Werte (AL-Code + Docs + Notes > nur AL)
  - Freshness-Durchschnitt
- Darunter Hinting-Liste: "Fehlt: Prozess-Doku", "Fehlt: Meeting-Notes", etc. — basiert auf Soll-Liste

**Chat-Block (`CustomerChatEmbed`)** — unten auf der Seite, mittig-links positioniert
- Reuse des existierenden Architect-Chat-Komponenten, aber mit fest gesetztem `customerSlug`
- Heading: "Frag mich über [Kundenname]"
- Quellen-Label pro Antwort zeigt: "Aus Kunden-Index" vs. "Aus Global Patterns"

### 6.3 Edit-Dialog (`CustomerSettingsDialog`)

- Felder: name, color (Picker), bc_version (Dropdown: 22.x, 23.x, 24.x, 25.x), sharepoint_url, teams_channel_id
- `slug` und `primary_index` sind nach Anlage **read-only** (Änderung würde Route brechen + Index-Rename ist non-trivial)

### 6.4 Dev-Board-Integration (minimal)

- `BoardConfigDialog`: `knowledgeIndex`-Input wird zu Dropdown mit Kunden (`name — indexName`), aber Freitext bleibt möglich für Edge-Cases
- `CardDetailDrawer`: wenn Card ein `devops_project` mit `knowledgeIndex` hat → Link "→ Kunden-Hub"

---

## 7. Auto-Profil-Generation (Claude)

### 7.1 Prompt-Struktur

**System Prompt:**
> Du bekommst eine Auswahl von Wissens-Chunks über einen Unternehmenskunden (AL-Code-Header, READMEs, interne Notizen, Doku). Erzeuge ein strukturiertes Kunden-Profil als JSON.

**User Input (an Claude):**
- `customer.name`, `customer.bc_version`
- ~10-15 Sample-Chunks (divers ausgewählt: AL-Object-Header mit Procedures-Liste, alle `customer-notes`-Chunks, README-Chunks, jüngste Chunks, ältere Chunks für historischen Kontext)

**Erwarteter Output (JSON-Schema, enforced via Claude structured output):**
```ts
{
  overview: string;            // 2-3 Absätze: Branche, Geschäftsmodell, Hauptprodukte
  bc_setup: string;            // BC-Module, Customizations, Object-ID-Bereich
  integrations: string;        // APIs, externe Systeme, SOAP/REST/EDI/…
  specialties: string[];       // Stichpunkt-Liste: Besonderheiten
  mermaid: string | null;      // Mermaid-Flowchart der Hauptprozesse, oder null wenn zu wenig Material
}
```

### 7.2 Trigger-Logik

- **Manuell:** Button "Profil neu generieren" → POST `/profile/regenerate`
- **Auto:** Beim serverseitigen Render der Hub-Seite (`/de/knowledge/customer/[slug]/page.tsx`) wird geprüft: wenn `(current_chunk_count - profile_chunk_count_at_last_gen) >= 10`, startet der GET `/customers/[slug]` eine asynchrone Regeneration (fire-and-forget, kein Blocking-Render). Bis die neue Version fertig ist zeigt die UI das bisherige `profile_json` mit kleinem "Wird aktualisiert…"-Badge. Client pollt alle 3s via GET bis `profile_updated_at` sich geändert hat (einfacher Poll, keine Web-Sockets in V1).
- **Fallback bei zu wenig Material** (< 5 Chunks): keine Generation, Hub zeigt "Noch nicht genug Material — lade Quellen hoch oder verknüpfe ein Dev-Board-Projekt"

### 7.3 Mermaid-Validierung

- Client rendert Mermaid in try/catch
- Bei Fehler: "Diagramm konnte nicht dargestellt werden — [Raw-Text anzeigen]"
- Claude-Prompt instruiert Mermaid-Syntax-Regeln (`flowchart TD`, keine Sonderzeichen in Labels)

---

## 8. Notizen-Indexing-Flow

**PUT `/api/knowledge-base/customers/[slug]/notes`** Body: `{ notes: string }`

1. Validierung: max. 50k Zeichen (Tokens-Limit)
2. Delete alte Notes-Chunks: Azure Search filter `metadata_type eq 'customer-notes'` im Kunden-Index → Batch-Delete
3. Chunking: wenn `notes.length > 2000` → in 2000-Zeichen-Chunks mit 200 Overlap (bestehender Chunker); sonst ein einziger Chunk
4. Embedding via Azure OpenAI (bestehender Pipeline)
5. Upload mit:
   - `metadata_source = "internal-notes"`
   - `metadata_type = "customer-notes"`
   - `metadata_object = null`
   - `content = <chunk>`, `content_raw = <chunk>`
6. Response: `{ chunks_indexed: N, chunks_deleted: M }`

---

## 9. Qualitäts-Score-Berechnung

Score = sum der Teilscores (0-100 total, gecappt):

- **Source-Count (max 35 Punkte)**: log-Skala. `min(35, round(10 * log10(chunk_count + 1)))`
- **Type-Diversity (max 25 Punkte)**: Anzahl distinct `metadata_type`-Werte * 5 (cap 25)
- **Freshness-Avg (max 25 Punkte)**: `avg_age_days < 30 → 25`, `< 90 → 15`, `< 365 → 5`, sonst 0
- **Notizen da? (max 15 Punkte)**: wenn mindestens ein `customer-notes`-Chunk vorhanden → 15

Hinting-Liste: Soll-Typen `[al-code, markdown, notes]` — fehlende Typen auflisten.

---

## 10. Dateien (neu / geändert)

### Neu

- `shared/lib/db/migrations/015_customers.sql`
- `shared/lib/db/customers-client.ts` — CRUD-Queries
- `shared/lib/db/customers-migration.ts` — Auto-Migration aus `project_repo_map`
- `shared/lib/customers/slug.ts` — Sanitization
- `shared/lib/customers/profile-generator.ts` — Claude-Call für Profil
- `shared/lib/customers/quality-score.ts` — Score-Berechnung
- `app/api/knowledge-base/customers/route.ts` — GET, POST
- `app/api/knowledge-base/customers/[slug]/route.ts` — GET, PATCH, DELETE
- `app/api/knowledge-base/customers/[slug]/profile/regenerate/route.ts` — POST
- `app/api/knowledge-base/customers/[slug]/notes/route.ts` — PUT
- `app/api/knowledge-base/customers/[slug]/sources/route.ts` — GET
- `app/api/knowledge-base/customers/migrate-from-devboard/route.ts` — POST
- `app/[locale]/knowledge/customers/page.tsx` — Übersicht
- `app/[locale]/knowledge/customer/[slug]/page.tsx` — Hub
- `features/knowledge/components/customer/CustomerCard.tsx`
- `features/knowledge/components/customer/CustomerProfileCard.tsx`
- `features/knowledge/components/customer/CustomerSourcesList.tsx`
- `features/knowledge/components/customer/CustomerNotesEditor.tsx`
- `features/knowledge/components/customer/CustomerQualityScore.tsx`
- `features/knowledge/components/customer/CustomerChatEmbed.tsx`
- `features/knowledge/components/customer/CustomerSettingsDialog.tsx`
- `features/knowledge/components/customer/MermaidRenderer.tsx` *(nur wenn noch nicht vorhanden)*

### Geändert (klein)

- `shared/lib/azure/index-manager.ts` — neue Methoden `listCustomerIndices`, `ensureCustomerIndex`, `getIndexSourceFacets`
- `app/api/chat/route.ts` — Neuer optionaler `customerSlug`-Parameter, federated Query
- `features/dev-board/components/board-config-dialog.tsx` — `knowledgeIndex`-Dropdown mit Kundennamen
- `features/dev-board/components/card-detail-drawer.tsx` — "→ Kunden-Hub"-Link
- `package.json` — ggf. `mermaid` Dependency

---

## 11. Erfolgskriterien

- [ ] Migration `015_customers.sql` erfolgreich auf Staging-DB ausgeführt
- [ ] Beim ersten Besuch `/de/knowledge/customers` werden alle bestehenden `knowledgeIndex`-Einträge als Kunden gelistet
- [ ] Neuer Kunde kann manuell angelegt werden, Azure Search Index wird lazy erstellt
- [ ] Hub-Seite `/de/knowledge/customer/[slug]` lädt ohne Fehler
- [ ] Profil wird via Claude generiert, Mermaid wird korrekt gerendert (oder Fallback greift)
- [ ] Quellen-Liste zeigt Freshness-Ampel, Default-Sort nach Freshness DESC
- [ ] Notizen speichern → Seite neu laden → Notiz ist da; Chat antwortet mit Notiz als Quelle
- [ ] Edit-Dialog speichert Name/Farbe/BC-Version und reflektiert sofort im UI
- [ ] Chat-Block antwortet mit Quellen aus Kunden-Index + `nexus-patterns-global` mit korrekter Herkunfts-Markierung
- [ ] Dev-Board-Config-Dialog zeigt Kundennamen im `knowledgeIndex`-Dropdown
- [ ] Im Browser getestet (lokal + Staging) auf dem Testaccount

---

## 12. Risiken und Mitigationen

| Risiko | Mitigation |
|---|---|
| Schema in `service.ts` hat kein `created_at`-Feld → Freshness nicht berechenbar | Early Check in Implementation, ggf. Schema-Migration + Backfill in V1 aufnehmen (ca. 0.5 Tag) |
| Claude-Mermaid-Syntax fehlerhaft | Client-seitig try/catch, Fallback zu Raw-Text |
| Profil-Generation zu teuer bei vielen Kunden | Auto-Trigger nur bei ≥10 neuen Chunks seit letzter Gen; manuelles Trigger kostet 1 Call |
| Kollision zwischen Auto-Migration und manuell angelegten Kunden | Idempotente Migration: überspringt wenn `primary_index` bereits als Customer existiert |
| Azure-Search-Index-Quota pro Service | Erst prüfen wie viele Indices aktuell; Global-Index spart pro Kunde keinen Overhead; Quota-Monitoring nicht in V1 |
| Berater löscht Kunde aus DB, Azure-Search-Index bleibt → Orphan | Soft-Delete in V1, manueller Admin-Cleanup; Hard-Delete als Follow-up |
| Slug-Konflikt bei Umlauten/Sonderzeichen | `sanitizeSlug` mit Umlaut-Mapping + Konflikt-Suffix `-2` |

---

## 13. Offene Fragen (für Implementierungs-Plan)

- Ist `created_at` (oder ein äquivalenter Timestamp) im bestehenden Chunk-Schema vorhanden? → Check gleich zu Beginn, beeinflusst ob V1 auch Schema-Migration braucht
- Gibt es bereits einen Mermaid-Renderer im Projekt? → Grep nach `mermaid` in package.json / code
- Welche `ThinkingLevel`-Werte unterstützt der bestehende Chat? → bestimmt UI des Chat-Embeds
- Azure Search Basic-Tier-Limit für Index-Anzahl — bei wie vielen Kunden wird das eng? → Doku-Lookup, nicht blockierend für V1

---

## 14. Nächste Schritte (nach Spec-Approval)

1. User reviewt diese Spec
2. Nach Approval: `superpowers:writing-plans` Skill → detaillierter Implementierungs-Plan mit Schritten, Review-Checkpoints, Verifikation
3. Implementation in Sub-Chunks (Migration → API → UI-Grundgerüst → Chat-Integration → Polish), jeweils mit Zwischenstand-Commits auf `feature/kunden-hub`
