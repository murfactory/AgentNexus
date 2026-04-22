# Leads Tile — Design Spec

**Status:** Approved (brainstorming 2026-04-22)
**Owner:** @jmerfeld
**Related:** `project_kunden-hub.md`, `project_tile_visibility_access.md`, Swarm V2 flow system

## 1. Scope & Abgrenzung

**Feature:** Neues Tile **"Leads"** auf dem Dashboard, Route `/leads`, Zielgruppe RSM-Vertriebsteam.

**Kernzweck:** Vertriebler pflegen potenzielle Neukunden (noch keine Customers im Kunden-Hub), tracken sie durch eine 10-stufige Pipeline, halten Notizen und Kontaktpersonen fest, und nutzen zwei AI-Funktionen:

1. **Datenanreicherung** — Ein-Klick Web-Search, füllt strukturierte Lead-Felder (Branche, Mitarbeiter, Website etc.) nach dem ersten Anlegen.
2. **Deep Research** — Swarm-V2-Flow erzeugt versionierten Report (strukturierte Felder + Markdown-Narrative) zu ERP-Opportunity und Firmenkontext.

**Abgrenzung zu `Customers`:** Leads sind eigenständige Entity. Promotion zu Customer ist explizit kein MVP-Scope und wird in einer späteren Phase entschieden.

**Nicht im MVP:**

- Promote-Lead-to-Customer-Flow (Kundenhub-Integration)
- CSV-Import
- Email-/Calendar-Integration, externe CRM-Sync
- Aktivitäts-Timeline mit gemischten Entry-Typen (nur Stage-Audit-Log)
- Auto-Complete beim Tippen des Firmennamens (Bing/Tavily-Suggest)

## 2. Datenmodell

Alle Tabellen folgen dem bestehenden Muster (`UNIQUEIDENTIFIER`-PKs, `DATETIME2`-Audits, JSON-Spalten als `NVARCHAR(MAX)`). Eine Migration `026_leads.sql` legt alle vier Tabellen + Seed für Tile-Key an.

### 2.1 `Leads`

```
id              UNIQUEIDENTIFIER PK DEFAULT NEWID()
company_name    NVARCHAR(200)   NOT NULL
website         NVARCHAR(400)   NULL
industry        NVARCHAR(120)   NULL
employee_range  NVARCHAR(40)    NULL
country         NVARCHAR(80)    NULL
hq_city         NVARCHAR(120)   NULL
stage           TINYINT         NOT NULL DEFAULT 0          -- 0..9
close_reason    NVARCHAR(40)    NULL                        -- optional bei stage=9: Lost|Withdrawn|NoDecision (NULL = generisch "Closed")
owner_user_id   NVARCHAR(128)   NOT NULL
is_private      BIT             NOT NULL DEFAULT 0
notes_md        NVARCHAR(MAX)   NULL
enrichment_json NVARCHAR(MAX)   NULL
enriched_at     DATETIME2       NULL
created_by      NVARCHAR(128)   NOT NULL
created_at      DATETIME2       NOT NULL DEFAULT GETUTCDATE()
updated_at      DATETIME2       NOT NULL DEFAULT GETUTCDATE()
```

**Indizes:** `stage`, `owner_user_id`, `updated_at DESC`.
**Constraints:** `CHECK (stage BETWEEN 0 AND 9)`, `CHECK (close_reason IS NULL OR stage = 9)`.

### 2.2 `LeadContacts`

```
id          UNIQUEIDENTIFIER PK DEFAULT NEWID()
lead_id     UNIQUEIDENTIFIER NOT NULL FK → Leads(id) ON DELETE CASCADE
name        NVARCHAR(200) NOT NULL
role        NVARCHAR(120) NULL
email       NVARCHAR(200) NULL
phone       NVARCHAR(60)  NULL
linkedin    NVARCHAR(400) NULL
is_primary  BIT NOT NULL DEFAULT 0
note        NVARCHAR(1000) NULL
created_at  DATETIME2 NOT NULL DEFAULT GETUTCDATE()
updated_at  DATETIME2 NOT NULL DEFAULT GETUTCDATE()
```

**Indizes:** `lead_id`.
**Invariante:** Pro Lead maximal ein Kontakt mit `is_primary = 1` (enforced im Application-Layer via Transaktion beim Flip).

### 2.3 `LeadResearchReports`

```
id              UNIQUEIDENTIFIER PK DEFAULT NEWID()
lead_id         UNIQUEIDENTIFIER NOT NULL FK → Leads(id) ON DELETE CASCADE
structured_json NVARCHAR(MAX) NULL          -- gefüllt sobald status=done
narrative_md    NVARCHAR(MAX) NULL          -- gefüllt sobald status=done
flow_run_id     NVARCHAR(128) NULL
model           NVARCHAR(80)  NULL
status          NVARCHAR(20)  NOT NULL      -- queued|running|done|failed
error_message   NVARCHAR(MAX) NULL
generated_by    NVARCHAR(128) NOT NULL
generated_at    DATETIME2     NOT NULL DEFAULT GETUTCDATE()
```

**Indizes:** `lead_id`, `generated_at DESC`.

### 2.4 `LeadStageHistory`

```
id            UNIQUEIDENTIFIER PK DEFAULT NEWID()
lead_id       UNIQUEIDENTIFIER NOT NULL FK → Leads(id) ON DELETE CASCADE
from_stage    TINYINT NULL                   -- NULL bei Erstanlage
to_stage      TINYINT NOT NULL
close_reason  NVARCHAR(40) NULL
changed_by    NVARCHAR(128) NOT NULL
changed_at    DATETIME2 NOT NULL DEFAULT GETUTCDATE()
```

**Indizes:** `lead_id`, `changed_at DESC`.

### 2.5 Tile-Permission-Seed

Dieselbe Migration fügt einen Tile-Permission-Eintrag `tile_key = 'leads'` für die bekannten Admin-User hinzu (analog zu `009_seed_admin_users.sql`/`021_tile_visibility.sql`-Muster, Admin-Emails aus Memory `feedback_admin_users.md`).

## 3. API-Surface

Alle Routes unter `app/api/leads/`. Jede Route läuft als erste Guards:

1. `auth()` — NextAuth Session-Check
2. `requireTileAccess("leads")` — Tile-Zugriff (Admin überschreibt)
3. Zusätzliche Lead-Level-Guards (`canSeeLead`, `canEditLead`) in `features/leads/lib/access.ts`

### 3.1 Lead-Collection

| Method | Path | Body/Query | Beschreibung |
|---|---|---|---|
| `GET` | `/api/leads` | `?stage=`, `?owner=me\|<id>`, `?q=`, `?page=`, `?private=include` | Liste, respektiert `is_private`, default-sort `updated_at DESC` |
| `POST` | `/api/leads` | `{company_name, website?, industry?, owner_user_id?, is_private?}` | Create; `stage=0`, schreibt `LeadStageHistory(NULL→0)` |

### 3.2 Lead-Item

| Method | Path | Beschreibung |
|---|---|---|
| `GET` | `/api/leads/[id]` | Detail inkl. `contacts`, letzte 20 `stage_history`, `latest_research_report_meta` |
| `PATCH` | `/api/leads/[id]` | Edit-fähige Felder außer `stage` (separater Endpoint). `notes_md` hier (debounced vom Client). |
| `DELETE` | `/api/leads/[id]` | Nur Owner/Admin, kaskadiert per FK |

### 3.3 Stage-Update

| Method | Path | Body |
|---|---|---|
| `POST` | `/api/leads/[id]/stage` | `{to_stage: 0..9, close_reason?: "Lost"\|"Withdrawn"\|"NoDecision"\|null}` |

- Validierung: `close_reason` nur erlaubt wenn `to_stage=9`; bei `to_stage=9` optional (NULL = generisch "Closed", ansonsten Wert aus Enum).
- Schreibt `Leads.stage`, `Leads.close_reason`, `LeadStageHistory`-Entry in einer Transaktion.
- Bei Stage-Wechsel weg von 9: `close_reason` wird auf NULL zurückgesetzt.

### 3.4 Contacts

| Method | Path | Beschreibung |
|---|---|---|
| `GET` | `/api/leads/[id]/contacts` | Liste, `is_primary=1` zuerst |
| `POST` | `/api/leads/[id]/contacts` | Create; setzt `is_primary=1` automatisch wenn erster Kontakt |
| `PATCH` | `/api/leads/[id]/contacts/[contactId]` | Update; `is_primary=1` demotet andere in Transaktion |
| `DELETE` | `/api/leads/[id]/contacts/[contactId]` | Delete |

### 3.5 Enrichment

| Method | Path | Body | Beschreibung |
|---|---|---|---|
| `POST` | `/api/leads/[id]/enrich` | `{force_overwrite?: boolean}` | Sync (≤30s): Web-Search + Azure Foundry Structured Output → Felder patchen |

Antwort: Updated Lead (merged in Client-State).

### 3.6 Research

| Method | Path | Beschreibung |
|---|---|---|
| `GET` | `/api/leads/[id]/research` | Liste aller Reports (Metadaten), neuester zuerst |
| `POST` | `/api/leads/[id]/research` | Startet Swarm-V2-Run async; legt `LeadResearchReports`-Row mit `status=queued` an; antwortet mit `{report_id}` |
| `GET` | `/api/leads/[id]/research/[reportId]` | Full Report (structured + narrative), plus Status |

### 3.7 Validierung & Transaktionen

- Alle Write-Endpoints validieren via Zod-Schemas (bestehendes Muster in der Codebase, z.B. `features/doc-generator/lib/validation.ts`).
- Writes, die mehrere Zeilen betreffen (Stage-Change, Primary-Contact-Flip), laufen in einer Transaktion über den bestehenden MSSQL-Pool (`shared/lib/db/sql-client.ts`).

## 4. UI-Struktur

Feature-Dir `features/leads/`, Routes unter `app/[locale]/leads/`. Hält sich an den Page-Layout-Contract aus `Nexus-App/CLAUDE.md` §Page-Layout Contract (kein eigener Header, `usePageTitle("Leads")`, volle Breite, TopBar+Footer subtrahieren).

### 4.1 Routes

- `/leads` — Hauptansicht (Liste default, Kanban-Toggle)
- `/leads/[id]` — Detail-Page mit Tabs

Create erfolgt per Modal (kein eigener Route-Slot). Falls später Deep-Linking gewünscht: Intercepting Route nachziehen.

### 4.2 Hauptansicht `/leads`

**Top-Leiste (unter TopBar):**

- Links: View-Toggle `Liste | Kanban` (Liste default)
- Mitte: Filter-Bar — Stage-Multi-Select, Owner-Dropdown (default "Meine Leads"), Search-Input (Firma/Notizen)
- Rechts: Primary-Button `+ Neuer Lead` (öffnet Modal)

**Liste-View:** Tabelle mit Spalten Firma (klickbar), Stage-Badge, Owner (Avatar+Name), Primary Contact, Branche, Zuletzt-Aktualisiert. Sortierbar pro Spalte. Lock-Icon bei `is_private=1`.

**Kanban-View:** 10 horizontal scrollbare Spalten (0–9). Spalten 7/8/9 default collapsed (zeigen nur Count + Expand). Lead-Karten kompakt (Firma, Owner-Avatar, Primary-Contact-Name, Zuletzt-Aktiv). Drag&Drop triggert Stage-Change-Endpoint; Drop auf Stage 9 öffnet `close_reason`-Modal.

### 4.3 Detail-Page `/leads/[id]`

**Header-Zeile im Content:** Firmenname groß, Website als externer Link, Badge-Row (Stage-Badge klickbar → Stage-Change-Popover, Owner-Avatar, `is_private`-Toggle für Owner/Admin). Kebab-Menü rechts (Delete für Owner/Admin).

**Tabs:**

1. **Übersicht** — Structured Fields (Industry, Employees, Country, HQ, Website), Enrichment-Badge "zuletzt angereichert am …", Button `Daten aus Internet anreichern` (sync, Loading-State, Toast). Click-to-Edit pro Feld.
2. **Kontakte** — Accordion-Liste, Primary oben gelabelt. `+ Kontakt hinzufügen`-Modal, Primary-Toggle, Inline-Edit.
3. **Notizen** — Markdown-Editor für `notes_md`, debounced auto-save (500 ms Stillstand) an `PATCH /api/leads/[id]`.
4. **Recherche** — Versionierte Report-Liste (neuester oben). `Neue Recherche starten`-Button erzeugt Run, Progress-Indicator ("Running … 2:14"). Report-Card: Structured-Fields als Grid oben, Markdown-Narrative in der Mitte, Quellen-Liste unten.
5. **Historie** — Read-View des Stage-Audit-Logs ("16.04.2026 · thosemann: TBD → Get in contact").

### 4.4 Shared Components

In `features/leads/components/`:

- `stage-badge.tsx` — Stage-Nummer+Label+Farbe (Skala: 0 grau, 1–6 cyan→blau-gradient, 7 grün, 8 amber, 9 rot)
- `lead-table.tsx`, `lead-kanban.tsx`, `lead-card.tsx`
- `contact-editor.tsx`, `contact-list.tsx`
- `research-report-view.tsx`, `research-list.tsx`
- `stage-change-dialog.tsx` (mit `close_reason`-Picker wenn to_stage=9)
- `new-lead-modal.tsx`
- `enrich-button.tsx`

### 4.5 Dashboard-Tile

Neuer Eintrag in `ALL_TILES` in [features/landing/components/landing-page.tsx](../../features/landing/components/landing-page.tsx):

```ts
{ key: "leads", href: "/leads", icon: "🎯", tileKey: "leads", color: "lime" }
```

Farbe `lime` existiert aktuell nicht in `GRADIENTS`/`TEXT_COLORS` Maps in `landing-page.tsx` — M1 registriert sie neu (grüner Grow/Sales-Vibe, unterscheidet sich von `emerald` von Factory). Icon 🎯 final im Implementation-Plan (Alternative: 🧲, 📈).

### 4.6 i18n

`messages/de.json` + `en.json` erweitern:

- `Tiles.leads.{title, description, cta}`
- `Leads.*`-Namespace für alle Feature-Strings (Stage-Labels, Close-Reasons, Tab-Namen, Toasts)

## 5. AI-Integration

Alle LLM-Calls laufen ausschließlich über **Azure AI Foundry** (Memory `feedback_azure_foundry_only.md`). Web-Search: bestehende Repo-Integration prüfen; falls keine vorhanden → **Tavily** als primärer Provider, **Bing Web Search** als Fallback. Entscheidung dazu im Implementation-Plan.

### 5.1 Enrichment (`POST /api/leads/[id]/enrich`)

**Ziel:** ≤ 30 s strukturierte Basis-Felder aus öffentlichen Quellen füllen.

**Flow (sync, blocking):**

1. Web-Search: `"<company_name> Firma Branche Mitarbeiter Deutschland"` → 5–8 Snippets mit Quellen.
2. Azure Foundry Structured-Output-Call (JSON-Schema erzwungen):
   ```
   { industry, employee_range, country, hq_city, website, confidence: 0..1, sources: [{url, title}] }
   ```
3. Felder nur überschreiben, wenn aktuell `NULL` oder `force_overwrite=true` im Request.
4. `enrichment_json` speichert LLM-Output + Search-Snippets (Debug/Audit); `enriched_at = GETUTCDATE()`.

**Modell:** `gpt-4o-mini` via Azure Foundry (günstig, strukturiert zuverlässig). Fallback-Modell aus bestehender Model-Config. Bei Fehler/Timeout: UI-Toast, keine Feld-Änderung.

### 5.2 Deep Research (`POST /api/leads/[id]/research`)

**Ziel:** Ausführlicher Report in 2–5 min, via Swarm-V2-Flow-Template `erp-lead-research`, versioniert pro Lead.

**Input:** `{lead_id, company_name, website, industry, notes_md, known_contacts: [...]}`

**Flow-Nodes:**

1. **Web-Recon** — Multi-Query-Search: Firma allgemein, Firma + "ERP"/"Digitalisierung"/"SAP"/"Navision"/"Business Central", Nachrichten 12 Monate. Sammelt 20–40 Quellen.
2. **LinkedIn-Signale** *(Phase 2)* — öffentliche LinkedIn-Firmen-Page + Posts zu Tech/Hiring. Bis Zugang geklärt: Skip-Node.
3. **Extraction** — Azure Foundry Structured-Output-Call:
   ```
   {
     firma: {branche, mitarbeiter, umsatz_range, hq, internationalitaet},
     erp_status: {vermuteter_vendor, signale[], digitalisierungsgrad: "niedrig|mittel|hoch"},
     rsm_opportunity: {
       angle: [{thema, begruendung, referenz_aus_rsm_services}],
       risiken[],
       naechste_schritte[]
     },
     sources: [{url, title, accessed_at}]
   }
   ```
4. **Narrative-Writing** — zweiter Foundry-Call nimmt strukturierten Output + Original-Quellen und schreibt Markdown-Narrative (1–2 Seiten, Zwischenüberschriften, Inline-Quellenlinks).
5. **Persist** — Update `LeadResearchReports` mit `structured_json`, `narrative_md`, `status=done`, `model`, `flow_run_id`.

Fehler in jedem Node → `status=failed`, `error_message` gesetzt; UI bietet Retry.

**Modell:** Für Extraction/Narrative: Foundry `gpt-4o` oder aktueller Reasoning-Pick, in der bestehenden Model-Settings-Config admin-konfigurierbar.

**Prompt-Kontext:** RSM-System-Prompt ("Du bist Sales-Researcher für RSM Ebner Stolz, Fokus Dynamics 365 BC und ERP-Beratung im deutschen Mittelstand") + `notes_md` des Leads + bekannte Contacts. Damit baut der Report auf vorhandenem Kontext auf.

### 5.3 Swarm-V2-Template-Registrierung

`erp-lead-research` wird als neues Template im Swarm-V2-Templates-System angelegt (analog zu bestehenden Templates). Damit kann der Flow später von Admins/Power-Usern angepasst werden. Wo genau Templates registriert sind (DB oder Code), klärt der Implementation-Plan nach Lesen des Swarm-V2-Feature-Codes.

## 6. Access Control

Zweistufiges Muster — identisch zu bestehenden Tiles (Memory `project_tile_visibility_access.md`).

### 6.1 Tile-Ebene (`WorkspaceTilePermissions`)

- `is_visible` — Tile erscheint auf Dashboard
- `is_enabled` — Navigation + API-Access erlaubt
- Admins sehen/nutzen alles, unabhängig von Flags
- Tile-Key `leads` erscheint automatisch in der Admin-Tile-Verwaltung (liest aus zentraler Tile-Liste — im Implementation-Plan exakte Quelle verifizieren)

### 6.2 Lead-Ebene (innerhalb des Tiles)

- Default: User mit `is_enabled=1` sehen alle Leads
- `is_private=1` → nur Owner + Admin können Lead sehen/editieren
- `owner_user_id` nur durch aktuellen Owner oder Admin änderbar
- Delete: nur Owner oder Admin

### 6.3 Access-Helpers

`features/leads/lib/access.ts`:

- `canSeeLead(lead, user)` — Lead-List-Filter + Detail-Get
- `canEditLead(lead, user)` — PATCH/DELETE/Stage-Change/Contacts/Research-Start

Jeder Endpoint ruft diese Helpers, damit die Logik einmalig und konsistent ist.

### 6.4 UI-Defense-in-Depth

- `is_private`-Toggle nur für Owner/Admin sichtbar
- Delete-Button nur für Owner/Admin sichtbar
- Kein zusätzlicher "Kein Zugriff"-Screen nötig (Tile-Gate fängt es ab)

## 7. Phasing / Milestones

Fünf Milestones, jeder einzeln deploybar und wertvoll (Deployment direkt nach Prod gemäß User-Anweisung 2026-04-22 und Memory `feedback_deploy_prod_directly.md`, Staging-DB aktuell Free-Tier-exhausted).

### M1 — Base CRM (3–5 Tage)

- Migration `026_leads.sql`: alle 4 Tabellen + Tile-Permission-Seed
- Tile auf Dashboard + i18n-Eintrag
- `/leads` Liste-View mit Filter/Suche/Sortierung
- Create-Modal (`+ Neuer Lead`)
- `/leads/[id]` Detail-Page mit Tabs Übersicht + Notizen + Historie
- Primary Contact als inline-Formular in Übersicht-Tab (reduzierte UI): liest/schreibt den einen `LeadContacts`-Row mit `is_primary=1`; zeigt nur Name, Rolle, Email, Telefon. Weitere Kontakte + Accordion-UI kommen in M3.
- Stage-Change-Popover mit `close_reason`-Logik
- Access-Guards (tile-level + is_private + owner)
- **Ship-Wert:** Vertrieb kann Leads erfassen, Status pflegen, Notizen machen.

### M2 — Enrichment-Button (1–2 Tage)

- `POST /api/leads/[id]/enrich` (Web-Search-Provider-Wrapper + Azure Foundry Structured Output)
- Button in Übersicht-Tab, Loading + Toast
- `enrichment_json` + `enriched_at` persistieren
- **Ship-Wert:** Ein-Klick Firmen-Basics aus dem Web.

### M3 — Contacts-Tab (2–3 Tage)

- Full `LeadContacts`-CRUD-UI (Accordion, Primary-Toggle, Inline-Edit)
- Endpoints `/api/leads/[id]/contacts/*`
- Übersicht-Tab verlinkt auf Contacts-Tab statt inline
- **Ship-Wert:** Mehrere Ansprechpartner pro Lead.

### M4 — Deep Research (5–7 Tage)

- Swarm-V2-Flow-Template `erp-lead-research` definieren & registrieren
- `POST /api/leads/[id]/research` (async) + Status-Polling
- Recherche-Tab mit versionierter Liste, Report-Detail-View
- Retry für failed Runs
- **Ship-Wert:** KI-gestützte ERP-Firmen-Research.

### M5 — Kanban-View (2–3 Tage)

- View-Toggle `Liste | Kanban`
- 10-Spalten Board, Closed default collapsed
- Drag&Drop Stage-Change + `close_reason`-Dialog
- **Ship-Wert:** Pipeline-Review visuell.

### Reihenfolge-Argument

- M1 → M2 zuerst: Enrichment macht das Tile unmittelbar wertvoll; ohne es wirkt M1 "leer".
- M3 und M4 unabhängig — M3 zuerst, weil kürzer.
- M5 als letztes, reines UX-Polish.

### Deployment-Hinweis

Gemäß User-Anweisung: Alle Migrationen und Deployments direkt gegen Prod (über `/api/migrate`-Endpoint, siehe Memory `reference_migrate_endpoint.md`). Nach Merge in main: `gh workflow run deploy.yml -f environment=production`.

## 8. Offene Punkte für Implementation-Plan

- **Web-Search-Provider:** Repo auf bestehende Integration prüfen (`shared/lib/ai/` oder `shared/lib/tools/`). Falls keine: Tavily-SDK vs. Bing-Search-API entscheiden, Env-Var (`TAVILY_API_KEY` / `BING_SEARCH_KEY`) ergänzen.
- **Swarm-V2-Flow-Storage:** Prüfen, ob Templates in DB-Tabelle (z.B. `SwarmV2FlowTemplates`) liegen oder als Code-Constants, und entsprechend registrieren.
- **Markdown-Editor-Komponente:** Bestehenden Editor im Repo wiederverwenden (Doc-Generator nutzt einen). Sonst Tiptap / react-simplemde / einfache Textarea + Preview-Tab entscheiden.
- **Tile-Liste-Quelle für Admin-UI:** Verifizieren, dass `ALL_TILES` in `landing-page.tsx` die Single Source of Truth ist, oder ob Admin-UI eine separate Liste hält (in dem Fall beide updaten).
- **Kanban-Library:** dnd-kit vs. react-beautiful-dnd vs. native HTML5 DnD — im M5-Plan entscheiden.
- **Farb-Kollision Dashboard-Tile:** Aktuell belegte Farben enumerieren, ggf. neue Farbe `rose`-Variante oder `lime` registrieren im GRADIENTS/TEXT_COLORS-Map.

## 9. Referenzen

- [Nexus-App/CLAUDE.md](../../CLAUDE.md) — Projekt-Konventionen, Page-Layout-Contract
- [features/landing/components/landing-page.tsx](../../features/landing/components/landing-page.tsx) — Tile-Registrierung
- [shared/lib/db/migrations/016_customers.sql](../../shared/lib/db/migrations/016_customers.sql) — Vorbild für Kern-Entity-Migration
- [shared/lib/db/migrations/021_tile_visibility.sql](../../shared/lib/db/migrations/021_tile_visibility.sql) — Tile-Permissions-Muster
- Memory: `project_tile_visibility_access.md`, `feedback_azure_foundry_only.md`, `feedback_admin_users.md`, `reference_migrate_endpoint.md`, `feedback_deploy_prod_directly.md`, `feedback_git_worktrees.md`, `project_staging_db_exhausted.md`
