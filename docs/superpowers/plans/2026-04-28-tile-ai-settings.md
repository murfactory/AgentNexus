# Pro-Tile-KI-Settings — Implementation Plan

**Status:** Ready
**Owner:** @timoesemann (Tim Hosemann)
**Issue:** #146
**Spec:** [../specs/2026-04-28-tile-ai-settings-design.md](../specs/2026-04-28-tile-ai-settings-design.md)

---

## Phase A — Datenmodell + Resolver (1 PR)

**Ziel:** DB-Tabelle, Typen, Resolver-Helper. Kein Verhaltens-Change in bestehenden Tiles.

### A.1 Migration `036_tile_ai_settings.sql`

Neue Datei `shared/lib/db/migrations/036_tile_ai_settings.sql`:

```sql
-- Migration 036: TileAiSettings
-- Pro-Tile-KI-Konfiguration (Modell, Prompt, Temp, Knowledge-Index)
-- Eine Row pro Tile (max 11). NULL-Werte = Code-Default greift.

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'TileAiSettings')
BEGIN
    CREATE TABLE TileAiSettings (
        tile_key        NVARCHAR(64)   NOT NULL PRIMARY KEY,
        model           NVARCHAR(64)   NULL,
        system_prompt   NVARCHAR(MAX)  NULL,
        temperature     FLOAT          NULL,
        knowledge_index NVARCHAR(120)  NULL,
        config_json     NVARCHAR(MAX)  NULL,
        enabled         BIT            NOT NULL DEFAULT 1,
        updated_by      NVARCHAR(128)  NOT NULL,
        updated_at      DATETIME2      NOT NULL DEFAULT GETUTCDATE()
    );
END;
```

### A.2 Konstante `KNOWN_TILES`

Neue Datei `shared/config/tiles.ts`:

```ts
export interface TileMeta {
  key: string;            // requireTileAccess key
  label: string;          // UI label (DE)
  hasLlm: boolean;        // currently makes LLM calls?
}

export const KNOWN_TILES: TileMeta[] = [
  { key: 'doc-generator',     label: 'Doc Generator',      hasLlm: true  },
  { key: 'swarm',             label: 'Swarm',              hasLlm: true  },
  { key: 'projektplaner',     label: 'Projektplaner',      hasLlm: false },
  { key: 'resource-planner',  label: 'Resource Planner',   hasLlm: false },
  { key: 'leads',             label: 'Leads',              hasLlm: true  },
  { key: 'knowledge',         label: 'Knowledge Base',     hasLlm: true  },
  { key: 'diagram-generator', label: 'Diagram Generator',  hasLlm: true  },
  { key: 'al-app-factory',    label: 'AL App Factory',     hasLlm: true  },
  { key: 'agents',            label: 'Agents',             hasLlm: true  },
  { key: 'dev-board',         label: 'Dev Board',          hasLlm: true  },
  { key: 'workspace',         label: 'Workspace',          hasLlm: false },
];
```

### A.3 Types

Neue Datei `shared/lib/db/types/tile-ai-settings.ts` mit `TileAiSettingsRow` und `TileAiConfig` (siehe Spec §2).

### A.4 DB-Layer

Neue Datei `shared/lib/db/tile-ai-settings.ts`:

- `getTileAiSettings(tileKey: string): Promise<TileAiSettingsRow | null>`
- `getAllTileAiSettings(): Promise<TileAiSettingsRow[]>`
- `upsertTileAiSettings(row: Partial<TileAiSettingsRow> & { tile_key: string; updated_by: string }): Promise<void>`
- `deleteTileAiSettings(tileKey: string): Promise<void>`

Verwendet bestehenden `getPool()` aus [shared/lib/db/sql-client.ts](../../../shared/lib/db/sql-client.ts) und `parseJson()` Helper.

### A.5 Resolver

Neue Datei `shared/lib/ai/tile-ai-config.ts` — implementiert `resolveTileAiConfig(tileKey)` exakt wie in Spec §3. Defensive: wirft nie, fällt auf Code-Default zurück.

**Validation-Logik im Resolver:** Wenn `dbRow.model` nicht in `AVAILABLE_MODELS`, Warning loggen und Code-Default nehmen (gegen versehentlich entfernte Foundry-Deployments).

### A.6 Smoke-Tests (manual)

- `node -e "require('./shared/lib/ai/tile-ai-config').resolveTileAiConfig('doc-generator').then(console.log)"` — sollte Code-Default zurückgeben (DB leer)
- DB-Verbindung trennen → erneut aufrufen → Warning + Code-Default, kein Throw

### A.7 Phase-A Definition of Done

- Migration läuft sauber gegen `nexus-prod` (lokal getestet)
- `resolveTileAiConfig` liefert für alle 11 Tile-Keys einen sinnvollen Config (auch ohne DB-Row)
- Bestehende Tiles unverändert (keiner ruft den Resolver bisher)

**PR-Titel:** `feat(tile-ai): Phase A — DB schema + resolver helper (#146)`

---

## Phase B — Admin-UI (1 PR)

**Ziel:** Admin-Page + API-Endpoints. Settings können gespeichert werden, aber noch nicht von Tiles gelesen.

### B.1 API-Routes

- `app/api/admin/tile-ai-settings/route.ts` — `GET` Liste aller Configs + Tile-Metadata
- `app/api/admin/tile-ai-settings/[tileKey]/route.ts` — `GET`, `PUT`, `DELETE`

Auth-Schutz pro Route via `requireRole('admin')`. Validation:
- `model` ∈ `AVAILABLE_MODELS` (oder `null`)
- `temperature` ∈ [0, 1.5] (oder `null`)
- `system_prompt.length ≤ 50_000` (oder `null`)
- `tile_key` ∈ `KNOWN_TILES` keys

Audit-Log-Eintrag pro PUT/DELETE via existierendes `AuditLog` (Migration 020).

### B.2 Page

`app/[locale]/admin/tile-ai-settings/page.tsx` — Server Component:

- Server-side Admin-Check (Page-Layout-Contract Punkt 7)
- Wenn `!admin` → `accessDenied`-Screen
- Sonst: Lade alle Configs serverseitig, render Client-Component mit Tile-Liste

`app/[locale]/admin/tile-ai-settings/tile-ai-settings-form.tsx` — Client Component:

- Liste der 11 Tiles aus `KNOWN_TILES`
- Pro Tile eine Card mit Modell-Picker, Prompt-Textarea (Zeichenzähler), Temperature-Slider, Knowledge-Index-Picker, Enabled-Toggle, Reset-Button
- Speichern via `PUT /api/admin/tile-ai-settings/[tileKey]`
- Verwendet `usePageTitle("Tile-KI-Einstellungen")` + Standard-Layout-Patterns

### B.3 Page-Layout-Contract

- Keine eigenen Header-Aktionen (kein eigener Settings-/Back-Button)
- `usePageTitle("Tile-KI-Einstellungen")` setzt TopBar-Center
- Padding `p-6`, keine `max-w-*`-Wrapper, keine `min-h-screen`
- Fall-back UI für Non-Admin: `accessDenied` Screen

### B.4 i18n-Strings

Neue Keys in `messages/de.json` + `messages/en.json` unter `Admin.TileAiSettings.*`. UI-Texte deutsch (DE primary).

### B.5 Phase-B Definition of Done

- Admin sieht alle 11 Tiles, kann jeden konfigurieren und speichern
- Validation greift (ungültiges Modell wird abgelehnt)
- Audit-Log-Eintrag pro Save sichtbar
- Non-Admin sieht `accessDenied`

**PR-Titel:** `feat(tile-ai): Phase B — admin page + API (#146)`

---

## Phase C — Tile-für-Tile Umstellung (3 kleine PRs)

**Ziel:** Bestehende Tiles auf Resolver umstellen. Verhalten unverändert wenn DB leer.

### C.1 PR 1: Dev Board, Doc-Generator, Swarm (3 Tiles)

Pro Tile suchen & ersetzen:

```diff
- const model = DEFAULT_BC_ANALYZER_MODEL;
- const result = await streamText({ model: openai(model), system: SYSTEM_PROMPT, ... });
+ const cfg = await resolveTileAiConfig('dev-board');
+ if (!cfg.enabled) throw new TileAiDisabledError('dev-board');
+ const result = await streamText({
+   model: openai(cfg.model),
+   system: cfg.systemPrompt ?? SYSTEM_PROMPT,
+   temperature: cfg.temperature,
+   ...
+ });
```

Touch-Points (zu ermitteln per `grep` zu Implementations-Beginn):
- Dev Board: `features/dev-board/lib/*` BC-Analyzer-Calls
- Doc-Generator: `features/doc-generator/lib/*` BRD/SVD-Generation
- Swarm: `features/swarm/lib/*` Coordinator/Worker-Calls

`TileAiDisabledError` neu in `shared/lib/ai/errors.ts`.

### C.2 PR 2: AL App Factory, Diagram Generator, Agents (3 Tiles)

Gleiche Mechanik.

### C.3 PR 3: Leads, Kundenhub (2 Tiles)

Gleiche Mechanik. Tiles ohne LLM-Call (Projektplaner, Resource Planner, Workspace) bleiben unangetastet — die haben keine Touch-Points.

### C.4 Phase-C Definition of Done

- Alle 8 Tiles mit aktivem LLM-Call rufen `resolveTileAiConfig`
- Browser-Smoke-Test pro Tile: noch ohne DB-Settings funktioniert alles wie vorher
- Mit DB-Settings (Modell auf gpt-5.4-mini, neuer Prompt) wird das übernommen

**PR-Titel je:** `feat(tile-ai): Phase C.{1|2|3} — wire <tile-list> to resolver (#146)`

---

## Phase D — Dokumentation + Memory-Update (Teil von Phase C.3 PR)

- README im Admin-Bereich kurz erweitern (`docs/admin/tile-ai-settings.md` — falls solche Doc-Struktur existiert; sonst überspringen)
- Memory `project_tile_ai_settings.md` auf "MVP live" aktualisieren
- Env-Var-Overrides `MODEL_*` als deprecated im JSDoc von [shared/config/defaults.ts](../../../shared/config/defaults.ts) markieren (kein Removal — Backward-Compat)

---

## Worktree & Branch-Strategie

```bash
git fetch origin
git worktree add .worktrees/tile-ai-settings -b feature/tile-ai-settings origin/main
cd .worktrees/tile-ai-settings
```

Pro Phase eigener Sub-Branch von `feature/tile-ai-settings` falls nötig, oder linear in einem Branch mit mehreren PRs. **Empfehlung:** linear, ein Branch, mehrere PRs gegen `main` (Phase A → merge → Phase B → merge → Phase C splits).

---

## Deployment

Nach jedem Merge in main:

1. Migration 036 manuell auf Prod ausführen (nur einmal, nach Phase-A-Merge)
2. `gh workflow run deploy.yml -f environment=production`

Migration via Azure Data Studio oder `sqlcmd` gegen `nexus-prod`.

---

## Risiken & Rollback

| Risiko | Rollback |
|---|---|
| Migration bricht | `DROP TABLE TileAiSettings;` — keine Datenverluste, da andere Tabellen nicht betroffen |
| Resolver wirft trotz Defensive | Helper temporär in Tile-Code mit `try/catch` umgeben, Default-Konstante zurück |
| Admin-Page lädt nicht | Page-Datei löschen / Route auf `notFound()` — beeinflusst keine produktiven Flows |
| Falsches Modell in DB → Tile bricht | Resolver normalisiert auf Code-Default; Admin kann via UI zurücksetzen oder DB-Row löschen |

---

## Out-of-Scope (für v2 / später)

- Per-User-Override
- A/B-Test zwischen Modellen
- Per-Operation-Tuning innerhalb eines Tiles (BRD vs. SVD im Doc-Generator)
- Live-Validierung gegen Foundry-Endpoint beim Speichern
- In-Memory-Cache mit TTL
