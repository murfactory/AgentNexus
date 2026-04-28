# Pro-Tile-KI-Settings — Design Spec

**Status:** Approved (2026-04-28)
**Owner:** @timoesemann (Tim Hosemann)
**Issue:** #146
**Related:** `project_foundry_migration.md`, `project_tile_ai_settings.md`, [shared/config/defaults.ts](../../../shared/config/defaults.ts), [shared/config/models.ts](../../../shared/config/models.ts)

---

## 1. Scope & Abgrenzung

**Feature:** Eine zentrale, Admin-konfigurierbare KI-Einrichtung pro Dashboard-Tile. Konfigurierte Werte werden serverseitig beim LLM-Call gelesen; sind keine gesetzt, fällt der Code stillschweigend auf bestehende Defaults zurück.

**Kernzweck:** Die Tile-Owner / Admins können pro Tile entscheiden, welches Foundry-Modell, welcher System-Prompt, welche Temperature und (optional) welcher Knowledge-Base-Index verwendet wird — ohne Code-Deploy. Heute ist das in `shared/config/defaults.ts` + Env-Vars (`MODEL_*`) hartverdrahtet.

**Tiles im Scope (11):**

| # | Tile | Tile-Key (`requireTileAccess(...)`) | Aktuelle Default-Quelle |
|---|---|---|---|
| 1 | Doc Generator | `doc-generator` | `DEFAULT_CHAT_MODEL` + tile-spezifischer Prompt |
| 2 | Swarm | `swarm` | `DEFAULT_AGENT_MODEL` |
| 3 | Projektplaner | `projektplaner` | (kein LLM-Call zur Zeit, vorbereitet) |
| 4 | Resource Planner | `resource-planner` | (kein LLM-Call zur Zeit) |
| 5 | Leads | `leads` | `DEFAULT_ANALYSIS_MODEL` (Enrichment + Deep Research) |
| 6 | Kundenhub | `knowledge` | `DEFAULT_ANALYSIS_MODEL` (Profile-Generator) |
| 7 | Diagram Generator | `diagram-generator` | `DEFAULT_CHAT_MODEL` |
| 8 | AL App Factory | `al-app-factory` | `DEFAULT_CODE_MODEL` |
| 9 | Agents | `agents` | `DEFAULT_AGENT_MODEL` (LangChain) |
| 10 | Dev Board | `dev-board` | `DEFAULT_BC_ANALYZER_MODEL` |
| 11 | Workspace | `workspace` | (kein LLM-Call zur Zeit) |

**Nicht im MVP:**

- User-Override (jeder User wählt sein eigenes Modell pro Tile) — erst v2, falls Bedarf
- Per-Operation-Tuning innerhalb eines Tiles (z.B. Doc-Generator BRD vs. SVD getrennt) — kann über JSONB-Extras später nachgezogen werden
- A/B-Testing zwischen Modellen
- Audit-Log der Settings-Änderungen (kommt automatisch via existierendes `AuditLog` aus Migration 020)
- Modell-Live-Validierung gegen Foundry-Endpoint beim Speichern (Stretch — fürs MVP reicht clientseitige Validierung gegen `AVAILABLE_MODELS`)

---

## 2. Datenmodell

### Migration `036_tile_ai_settings.sql`

Eine flache Tabelle mit JSONB-`config_json` für tile-spezifische Extras. Begründung: Tiles sind heterogen (Swarm hat Agent-Liste, Diagram-Gen hat Mermaid-Mode, Doc-Generator hat Vorlage-Auswahl) — feste Spalten würden in Schema-Migrations für jedes neue Feld ausarten.

```sql
CREATE TABLE TileAiSettings (
    tile_key       NVARCHAR(64)    PRIMARY KEY,                 -- e.g. 'doc-generator', 'swarm'
    model          NVARCHAR(64)    NULL,                        -- Foundry deployment id, NULL = Code-Default
    system_prompt  NVARCHAR(MAX)   NULL,                        -- NULL = tile-internal default prompt
    temperature    FLOAT           NULL,                        -- NULL = Code-Default (typically 0.7)
    knowledge_index NVARCHAR(120)  NULL,                        -- optional Azure Search index
    config_json    NVARCHAR(MAX)   NULL,                        -- tile-specific extras (JSON)
    enabled        BIT             NOT NULL DEFAULT 1,          -- Notbremse: Tile-LLM-Call überspringen
    updated_by     NVARCHAR(128)   NOT NULL,
    updated_at     DATETIME2       NOT NULL DEFAULT GETUTCDATE()
);

-- Constraint: nur in AVAILABLE_MODELS gelistete deployment ids erlaubt.
-- Bewusst NICHT als CHECK constraint — die Liste lebt im Code, nicht in der DB.
-- Validation passiert beim Schreiben in der API-Route.
```

**Indizes:** keine — Tabelle bleibt klein (≤ 11 Zeilen, eine pro Tile).

**Kein FK auf eine `Tiles`-Tabelle**, weil Tile-Keys aktuell nur Strings sind (`requireTileAccess(tileKey: string)`). Das hält den Schema-Footprint klein.

### TypeScript-Interface

```ts
// shared/lib/db/types/tile-ai-settings.ts
export interface TileAiSettingsRow {
  tile_key: string;
  model: string | null;
  system_prompt: string | null;
  temperature: number | null;
  knowledge_index: string | null;
  config_json: string | null;        // raw JSON, parsed via parseJson() helper
  enabled: boolean;
  updated_by: string;
  updated_at: Date;
}

export interface TileAiConfig {
  tileKey: string;
  model: string;                     // resolved (DB → Code-Default)
  systemPrompt: string | null;       // null = tile uses internal prompt
  temperature: number;               // resolved (DB → 0.7)
  knowledgeIndex: string | null;
  extras: Record<string, unknown>;   // parsed config_json
  enabled: boolean;
}
```

---

## 3. Resolver-API

Zentraler Helper für alle Aufrufer:

```ts
// shared/lib/ai/tile-ai-config.ts
import { DEFAULT_CHAT_MODEL, DEFAULT_AGENT_MODEL, ... } from '@/shared/config/defaults';

const CODE_DEFAULTS_PER_TILE: Record<string, () => Pick<TileAiConfig, 'model' | 'temperature'>> = {
  'dev-board':       () => ({ model: DEFAULT_BC_ANALYZER_MODEL, temperature: 0.3 }),
  'al-app-factory':  () => ({ model: DEFAULT_CODE_MODEL,        temperature: 0.2 }),
  'swarm':           () => ({ model: DEFAULT_AGENT_MODEL,       temperature: 0.7 }),
  'agents':          () => ({ model: DEFAULT_AGENT_MODEL,       temperature: 0.7 }),
  'doc-generator':   () => ({ model: DEFAULT_CHAT_MODEL,        temperature: 0.5 }),
  'leads':           () => ({ model: DEFAULT_ANALYSIS_MODEL,    temperature: 0.4 }),
  'knowledge':       () => ({ model: DEFAULT_ANALYSIS_MODEL,    temperature: 0.4 }),
  'diagram-generator': () => ({ model: DEFAULT_CHAT_MODEL,      temperature: 0.5 }),
  'projektplaner':   () => ({ model: DEFAULT_CHAT_MODEL,        temperature: 0.5 }),
  'resource-planner': () => ({ model: DEFAULT_CHAT_MODEL,       temperature: 0.5 }),
  'workspace':       () => ({ model: DEFAULT_CHAT_MODEL,        temperature: 0.5 }),
};

export async function resolveTileAiConfig(tileKey: string): Promise<TileAiConfig> {
  const codeDefault = CODE_DEFAULTS_PER_TILE[tileKey]?.() ?? {
    model: DEFAULT_CHAT_MODEL, temperature: 0.7,
  };
  let dbRow: TileAiSettingsRow | null = null;
  try {
    dbRow = await getTileAiSettings(tileKey);
  } catch (err) {
    console.warn(`[tile-ai] DB read for "${tileKey}" failed, using code-default:`, err);
  }
  return {
    tileKey,
    model: dbRow?.model || codeDefault.model,
    systemPrompt: dbRow?.system_prompt ?? null,
    temperature: dbRow?.temperature ?? codeDefault.temperature,
    knowledgeIndex: dbRow?.knowledge_index ?? null,
    extras: parseJson(dbRow?.config_json) ?? {},
    enabled: dbRow?.enabled ?? true,
  };
}
```

**Defensive contract:** der Helper wirft NIE — DB-Fehler → Warning + Code-Default. Aufrufer können sich blind drauf verlassen.

---

## 4. Admin-UI

**Route:** `/[locale]/admin/tile-ai-settings` (eigene Admin-Page, NICHT als Tab in `/settings`).

**Begründung:** Tile-AI ist Workspace-/Tenant-Konfig, nicht User-Setting. Gehört unter Admin.

**Schutz** (Page-Layout-Contract Punkt 7 in CLAUDE.md):

- API-Endpoint `app/api/admin/tile-ai-settings/route.ts` prüft via `requireRole('admin')`
- Page-Component prüft serverseitig (Server Component) zusätzlich + zeigt `accessDenied`-Screen
- Settings-Button im TopBar ist nur defense-in-depth

**Layout:**

- Liste aller Tiles aus `KNOWN_TILES` (neue Konstante in `shared/config/tiles.ts`)
- Pro Tile eine Card mit:
  - Modell-Picker (aus `AVAILABLE_MODELS`, Default-Option = "Code-Default")
  - System-Prompt Textarea (mit Zeichenzähler, `null` = "Tile-Interner Default verwenden")
  - Temperature Slider 0.0–1.5 (mit `null`-Option für "Code-Default")
  - Knowledge-Index-Picker (aus existierender Customer/Tenant-Liste, optional)
  - Enabled-Toggle (Notbremse)
  - "Reset auf Code-Default" Button (setzt alle DB-Felder auf NULL)
- Bei Save: Validation (model in AVAILABLE_MODELS, temperature 0–1.5) + Audit-Log-Eintrag

**API-Endpoints:**

```
GET  /api/admin/tile-ai-settings              → Liste aller Tile-Konfigs
GET  /api/admin/tile-ai-settings/[tileKey]    → Einzeln
PUT  /api/admin/tile-ai-settings/[tileKey]    → Upsert
DELETE /api/admin/tile-ai-settings/[tileKey]  → Reset (Row löschen, fällt auf Code-Default)
```

---

## 5. Migrations-Strategie für bestehende Configs

**Phase A: Helper einbauen (kein Verhaltens-Change)**

- `resolveTileAiConfig` in [shared/lib/ai/tile-ai-config.ts](../../../shared/lib/ai/tile-ai-config.ts) anlegen
- Existierende `MODEL_*`-Override-Env-Vars als zusätzlicher Fallback (nach DB-Wert, vor Code-Default) — Backward-Compat für Admins die das schon nutzen

**Phase B: Tile-für-Tile umstellen**

Je Tile ein kleiner PR:

```diff
- const model = DEFAULT_BC_ANALYZER_MODEL;
+ const cfg = await resolveTileAiConfig('dev-board');
+ const model = cfg.model;
```

11 Touch-Points, jeder klein. Reihenfolge: Tiles mit aktivem LLM-Call zuerst (Dev Board, Doc-Generator, Swarm, AL App Factory, Diagram, Leads, Knowledge); Tiles ohne LLM (Projektplaner, Resource Planner, Workspace) nehmen die Tile-Config nur als Default für künftige Erweiterungen mit.

**Phase C: Admin-UI live**

- Admin kann jetzt pro Tile konfigurieren
- Default-Verhalten unverändert (alle Felder NULL → Code-Default greift)

**Phase D (optional, später):** Env-Var-Overrides (`MODEL_*`) als deprecated markieren, irgendwann entfernen

---

## 6. Risk & Defensive Behavior

| Risiko | Mitigation |
|---|---|
| DB-Verbindung weg → alle Tile-LLM-Calls brechen | `resolveTileAiConfig` wirft nie, nur Warning + Code-Default |
| Admin setzt ungültiges Modell (nicht in `AVAILABLE_MODELS`) | API-Validation beim PUT, plus Resolver normalisiert: wenn `model` nicht in `AVAILABLE_MODELS`, fallback Code-Default + Warning-Log |
| Riesen-System-Prompt (10MB) bricht Token-Budget | Validation: `system_prompt.length ≤ 50_000` Zeichen (gleich wie Settings-API) |
| Admin deaktiviert Tile (`enabled=0`), aber Code ruft trotzdem | Aufrufer prüft `cfg.enabled`, wirft eigene `TileAiDisabledError` mit klarer Meldung. Dokumentiert in Migrations-Anleitung. |
| Config-JSON malformed | `parseJson()` aus DB-Helper wirft schon stillschweigend, fällt auf `{}` |
| Race-Condition Admin schreibt während LLM-Call läuft | Akzeptabel: nächster Call sieht den neuen Wert. Kein Lock nötig. |

---

## 7. Resolved Questions (Entscheidungen 2026-04-28)

1. **Per-User-Override?** → **Nein, nur Tenant/Admin.** User-Override würde Daten-Modell verdoppeln (Override-Tabelle + Merge-Logik). v2 falls echter Bedarf.
2. **System-Prompt: Append oder Replace?** → **Replace.** DB-NULL = Tile-interner Default-Prompt aus Code, sonst übersteuert komplett. Klarere Semantik, keine Reihenfolge-Konflikte mit Few-Shot-Beispielen.
3. **JSONB-Extras jetzt schon definieren?** → **Leer lassen.** Spalte vorhanden, kein Schema. Pro Tile bei konkretem Bedarf in späteren Extension-PRs.
4. **Cache?** → **Im MVP weglassen.** 11 Rows, eine Query pro LLM-Call ist neben 5–30s LLM-Roundtrip vernachlässigbar. Cache nachrüsten falls Profiler tatsächlich was zeigt.
5. **AVAILABLE_MODELS erweitern?** → **Außerhalb dieser Spec.** Picker zeigt was in `AVAILABLE_MODELS` steht; wenn neue Foundry-Deployments dazukommen, automatisch verfügbar.

---

## 8. Definition of Done

- Migration `036_tile_ai_settings.sql` läuft sauber
- `resolveTileAiConfig`-Helper hat Unit-Test-äquivalente Manual-Tests (DB-Verbindung weg, ungültiges Modell, NULL-Werte) — Repo hat keine Test-Suite, also Smoke-Test im Browser
- Admin-Page rendert Liste, lädt einzelne Konfig, speichert sauber, postet Audit-Log-Eintrag
- Mind. 3 Tiles (Dev Board, Doc-Generator, Swarm) auf den Helper umgestellt — Verhalten unverändert wenn DB leer
- Memory-Eintrag `project_tile_ai_settings.md` aktualisiert mit "MVP live"

---

## 9. Vorgehensweise

1. Diese Spec vom Owner approven lassen
2. Plan-Doc nach `docs/superpowers/plans/2026-04-28-tile-ai-settings.md` mit konkreten Schritten + DB-Migration-SQL
3. Worktree `.worktrees/tile-ai-settings` von `origin/main`
4. Implementation in 4 Phasen (siehe §5), je eigener PR
5. Nach Merge: Migration via `/api/migrate` (oder manuell aus `shared/lib/db/migrations/036_*.sql`)
6. Prod-Deploy via `gh workflow run deploy.yml -f environment=production`
