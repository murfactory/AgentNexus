# Swarm V3 — M1 — Engine-Pivot + Lead-Coordinator + Spawning

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** V2's hardcoded 5-Phasen-Pipeline durch eine reine flow-graph-basierte V3-Engine ersetzen, mit einem Lead-Coordinator der rekursiv Sub-Agents spawnen kann (vereint Issues #139 + #140), und die DB-Schema-Grundlage für M2-M4 (Templates + Skill-Versionen + MCP + Schedules) legen.

**Architecture:** Hard-Cut: alle V1-Phasen-Wrapper (`swarm-engine.ts`, `coordinator-agent.ts`, `builder-agent.ts`, `scout-agent.ts`, `reviewer-agent.ts`) werden gelöscht. `graph-engine.ts` wird zur einzigen Engine, erweitert um Spawn-Mutation-Handling, Skill-Version-Resolution und User-Operator-Messaging-Buffer. Schema-Migration `030_swarm_v3.sql` legt alle Tabellen für M1-M4 in einem Schritt an, M1 nutzt nur den Lead-Coord/Spawn-Teil. Free-Form-Template (Lead-Coord-only, allow-spawn-all) ist der Smoke-Test-Pfad.

**Tech Stack:** TypeScript, Next.js 15 App-Router, Azure SQL (`mssql`), Vercel AI SDK (`ai` package) via Azure Foundry (`shared/lib/ai/ai-service.ts`), Zod für Tool-Schemas. **Keine Test-Suite** — Verifikation pro Task via TS-Compile (`npm run typecheck`), Dev-Server-Smoke-Test, manuelle SQL-Probes.

**Spec:** [docs/superpowers/specs/2026-04-27-swarm-v3-design.md](../specs/2026-04-27-swarm-v3-design.md) — Sections 1–5, 11, 12 (M1).

---

## Notes Before Starting

**TDD-Anpassung:** Dieses Repo hat keine Test-Suite (CLAUDE.md: "Keine Test-Suite vorhanden — Verifikation via Dev Server und manuelle Tests"). Wir ersetzen den TDD-Pattern aus dem writing-plans Skill durch:
- **Verify**: TypeScript-Compile (`npm run typecheck`), bei UI-Tasks zusätzlich Dev-Server-Smoke-Test, bei DB-Tasks manuelle SQL-Probe via `/api/migrate`-Endpoint oder `sqlcmd`.
- **Commit**: nach jedem grünen Verify-Schritt.

**Worktree:** Alle Tasks laufen im Worktree `.worktrees/swarm-v3/` auf Branch `feature/swarm-v3` (von `origin/main`). Pfade in den Tasks sind relativ zum Worktree-Root.

**PR-Mechanik:** Final-PR via `npm run pr` (refresht graphify-Output und stagt automatisch), nicht via `gh pr create` direkt. Nach Edits an `*.md`-Files vorher `/graphify --update .` laufen lassen.

---

## File Structure

### Created
- `shared/lib/db/migrations/030_swarm_v3.sql` — Schema + Seeds für M1–M4 (in einem Schritt, idempotent)
- `features/swarm/lib/types-v3.ts` — V3-Type-Definitionen, ersetzt `types-v2.ts`
- `features/swarm/lib/engine-v3.ts` — Hauptengine (Rewrite/Erweiterung von `graph-engine.ts`)
- `features/swarm/lib/spawn-tool.ts` — V3-`spawn_agent`-Tool inkl. Cycle-Detection und Validierungen
- `features/swarm/lib/messaging-tools.ts` — `message_user`, `message_lead`, erweiterte Channel-Tools für V3
- `shared/lib/db/swarm-v3-client.ts` — DB-Helpers für V3 (Skill-Version-Resolution, Spawn-Inserts, Operator-Messages)

### Modified
- `features/swarm/lib/agent-executor.ts` — Skill-Version-Resolution, Operator-Message-Buffer-Read, Sender-Spalten setzen
- `features/swarm/lib/tool-registry.ts` — V3-Tools verdrahten, V2-Spawn-Tool-Variante mit V3 ersetzen
- `app/api/swarm/v2/[id]/route.ts` — Engine-Aufruf von `runSwarmV2` auf `runSwarmV3` umstellen
- `app/api/swarm/v2/route.ts` — neuer Workspace bekommt `engine_version='v3'` und Free-Form-Template als Default falls kein Template
- `features/swarm/components/swarm-dashboard-v2.tsx` — Setup-Wizard nutzt Free-Form-Template als Default

### Deleted
- `features/swarm/lib/swarm-engine.ts`
- `features/swarm/lib/coordinator-agent.ts`
- `features/swarm/lib/builder-agent.ts`
- `features/swarm/lib/scout-agent.ts`
- `features/swarm/lib/reviewer-agent.ts`
- `features/swarm/lib/flow-presets.ts`
- `features/swarm/lib/types.ts` (V1)
- `features/swarm/lib/types-v2.ts` (V2 — nach komplettem Migrate auf v3-Imports)
- `features/swarm/components/swarm-dashboard.tsx` (V1-Variante)

### Kept untouched (für M2/M3/M4)
- `features/swarm/components/flow-editor/*` — wird in M2 erweitert
- `features/swarm/components/role-management/*` und `skill-management/*` — wird in M4 erweitert
- `app/api/swarm/v2/[id]/git/*`, `executions/*`, `export/*` — bleiben funktionsfähig
- `shared/lib/git/swarm-git-service.ts` — bleibt wie es ist

---

## Tasks

### Task 1: Migration 030 — Skeleton + Tabellen-Renames

**Files:**
- Create: `shared/lib/db/migrations/030_swarm_v3.sql`

- [ ] **Step 1: Migration-Datei mit Header anlegen**

`shared/lib/db/migrations/030_swarm_v3.sql`:
```sql
-- =============================================
-- Migration 030 — Swarm V3
-- =============================================
-- Pivot: 5-Phasen-Pipeline → flow-graph-only Engine
-- Adds: Skill-Versionierung, MCP-Connections, Schedules, Team-Templates
-- Hard-Cut: laufende V2-Runs werden auf 'failed' gesetzt
-- Idempotent über IF NOT EXISTS-Pattern
-- =============================================

-- ── Hard-Cut: laufende V2-Runs stoppen ─────────
UPDATE SwarmWorkspaces
   SET status='failed',
       result_summary='Migrated to V3 — please restart with the new template library',
       finished_at=GETUTCDATE()
 WHERE status IN ('running','paused');
GO
```

- [ ] **Step 2: Tabellen-Rename SwarmFlowTemplates → SwarmTeamTemplates**

Anhängen:
```sql
-- ── Rename: SwarmFlowTemplates → SwarmTeamTemplates ─
IF EXISTS (SELECT 1 FROM sys.objects WHERE name = 'SwarmFlowTemplates' AND type = 'U')
   AND NOT EXISTS (SELECT 1 FROM sys.objects WHERE name = 'SwarmTeamTemplates' AND type = 'U')
BEGIN
    EXEC sp_rename 'SwarmFlowTemplates', 'SwarmTeamTemplates';
END
GO
```

- [ ] **Step 3: Spalten-Rename SwarmWorkspaces.flow_template_id → template_id**

```sql
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'flow_template_id')
   AND NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'template_id')
BEGIN
    EXEC sp_rename 'SwarmWorkspaces.flow_template_id', 'template_id', 'COLUMN';
END
GO
```

- [ ] **Step 4: Verify SQL-Syntax via sqlcmd-Parse**

Run:
```bash
# Auf Windows mit sqlcmd verfügbar — Syntax-Check ohne Ausführung
sqlcmd -i shared/lib/db/migrations/030_swarm_v3.sql -d nexus-prod -S "<server>" -U "<user>" -P "<pwd>" -P -W -Y 1 -E -p 2>&1 | head -5
```
Falls kein lokaler `sqlcmd`: Datei gegen das `/api/migrate`-Endpoint posten (siehe Task 5). Hier vorerst: visuell prüfen.

- [ ] **Step 5: Commit**

```bash
git add shared/lib/db/migrations/030_swarm_v3.sql
git commit -m "feat(swarm-v3): migration 030 skeleton + workspace/template renames"
```

---

### Task 2: Migration 030 — Erweiterung SwarmTeamTemplates + Workspaces

**Files:**
- Modify: `shared/lib/db/migrations/030_swarm_v3.sql`

- [ ] **Step 1: Neue Spalten auf SwarmTeamTemplates**

Anhängen:
```sql
-- ── SwarmTeamTemplates: V3-Felder ─────────────
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmTeamTemplates') AND name = 'input_schema')
    ALTER TABLE SwarmTeamTemplates ADD input_schema NVARCHAR(MAX) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmTeamTemplates') AND name = 'mcp_connection_ids')
    ALTER TABLE SwarmTeamTemplates ADD mcp_connection_ids NVARCHAR(MAX) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmTeamTemplates') AND name = 'template_version')
    ALTER TABLE SwarmTeamTemplates ADD template_version INT DEFAULT 1;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmTeamTemplates') AND name = 'parent_template_id')
    ALTER TABLE SwarmTeamTemplates ADD parent_template_id UNIQUEIDENTIFIER NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmTeamTemplates') AND name = 'icon_emoji')
    ALTER TABLE SwarmTeamTemplates ADD icon_emoji NVARCHAR(10) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmTeamTemplates') AND name = 'category')
    ALTER TABLE SwarmTeamTemplates ADD category NVARCHAR(100) NULL;
GO
```

- [ ] **Step 2: Neue Spalten auf SwarmWorkspaces**

Anhängen:
```sql
-- ── SwarmWorkspaces: V3-Felder ─────────────────
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'input_values')
    ALTER TABLE SwarmWorkspaces ADD input_values NVARCHAR(MAX) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'schedule_id')
    ALTER TABLE SwarmWorkspaces ADD schedule_id UNIQUEIDENTIFIER NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'parent_run_id')
    ALTER TABLE SwarmWorkspaces ADD parent_run_id UNIQUEIDENTIFIER NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'engine_version')
    ALTER TABLE SwarmWorkspaces ADD engine_version NVARCHAR(10) DEFAULT 'v3';
GO
```

- [ ] **Step 3: Neue Spalten auf SwarmAgents (Spawn-Tracking)**

```sql
-- ── SwarmAgents: V3-Spawn-Tracking ─────────────
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgents') AND name = 'spawn_reason')
    ALTER TABLE SwarmAgents ADD spawn_reason NVARCHAR(MAX) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgents') AND name = 'allowed_spawn_role_ids')
    ALTER TABLE SwarmAgents ADD allowed_spawn_role_ids NVARCHAR(MAX) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgents') AND name = 'scope_label')
    ALTER TABLE SwarmAgents ADD scope_label NVARCHAR(100) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgents') AND name = 'scope_paths')
    ALTER TABLE SwarmAgents ADD scope_paths NVARCHAR(MAX) NULL;
GO
```

- [ ] **Step 4: Neue Spalten auf SwarmMessages (User-as-Sender)**

```sql
-- ── SwarmMessages: User-as-Sender + Targeting ──
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmMessages') AND name = 'from_user_id')
    ALTER TABLE SwarmMessages ADD from_user_id NVARCHAR(255) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmMessages') AND name = 'target_type')
    ALTER TABLE SwarmMessages ADD target_type NVARCHAR(20) DEFAULT 'channel';
GO
```

- [ ] **Step 5: Commit**

```bash
git add shared/lib/db/migrations/030_swarm_v3.sql
git commit -m "feat(swarm-v3): migration 030 — workspace/template/agent/message column extensions"
```

---

### Task 3: Migration 030 — Skill-Versionierung

**Files:**
- Modify: `shared/lib/db/migrations/030_swarm_v3.sql`

- [ ] **Step 1: SwarmAgentSkills um Version-Pointer erweitern**

Anhängen:
```sql
-- ── SwarmAgentSkills: Version-Pointer ──────────
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgentSkills') AND name = 'active_version_id')
    ALTER TABLE SwarmAgentSkills ADD active_version_id UNIQUEIDENTIFIER NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgentSkills') AND name = 'total_versions')
    ALTER TABLE SwarmAgentSkills ADD total_versions INT DEFAULT 1;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgentSkills') AND name = 'last_learned_at')
    ALTER TABLE SwarmAgentSkills ADD last_learned_at DATETIME2 NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgentSkills') AND name = 'additional_mcp_ids')
    ALTER TABLE SwarmAgentSkills ADD additional_mcp_ids NVARCHAR(MAX) NULL;
GO
```

- [ ] **Step 2: SwarmAgentSkillVersions-Tabelle anlegen**

```sql
-- ── SwarmAgentSkillVersions ────────────────────
IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE name = 'SwarmAgentSkillVersions' AND type = 'U')
BEGIN
    CREATE TABLE SwarmAgentSkillVersions (
        id                  UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        skill_id            UNIQUEIDENTIFIER NOT NULL,
        version_number      INT NOT NULL,
        prompt_snippet      NVARCHAR(MAX) NOT NULL,
        additional_tool_ids NVARCHAR(MAX) NULL,
        status              NVARCHAR(20) NOT NULL,
        source              NVARCHAR(50) NOT NULL,
        source_swarm_id     UNIQUEIDENTIFIER NULL,
        diff_explanation    NVARCHAR(MAX) NULL,
        signal_summary      NVARCHAR(MAX) NULL,
        confidence          DECIMAL(3,2) NULL,
        approved_by         NVARCHAR(255) NULL,
        approved_at         DATETIME2 NULL,
        created_at          DATETIME2 DEFAULT GETUTCDATE(),
        CONSTRAINT FK_SkillVersions_Skill FOREIGN KEY (skill_id)
            REFERENCES SwarmAgentSkills(id) ON DELETE CASCADE,
        CONSTRAINT UQ_SkillVersions_Number UNIQUE (skill_id, version_number)
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_SkillVersions_Status')
    CREATE INDEX IX_SkillVersions_Status ON SwarmAgentSkillVersions(status, skill_id);
GO
```

- [ ] **Step 3: Initial-Backfill: pro Skill v1-Row anlegen, active_version_id setzen**

```sql
-- ── Backfill: pro existierendem Skill v1 anlegen ──
INSERT INTO SwarmAgentSkillVersions
    (skill_id, version_number, prompt_snippet, additional_tool_ids, status, source, created_at)
SELECT
    s.id,
    1,
    ISNULL(s.prompt_snippet, ''),
    s.additional_tool_ids,
    'active',
    'manual',
    s.created_at
FROM SwarmAgentSkills s
WHERE NOT EXISTS (
    SELECT 1 FROM SwarmAgentSkillVersions v
     WHERE v.skill_id = s.id AND v.version_number = 1
);
GO

UPDATE s
   SET s.active_version_id = v.id,
       s.total_versions = 1
  FROM SwarmAgentSkills s
  JOIN SwarmAgentSkillVersions v
    ON v.skill_id = s.id AND v.version_number = 1
 WHERE s.active_version_id IS NULL;
GO
```

- [ ] **Step 4: Commit**

```bash
git add shared/lib/db/migrations/030_swarm_v3.sql
git commit -m "feat(swarm-v3): migration 030 — skill-versionierung + backfill v1 rows"
```

---

### Task 4: Migration 030 — MCP, Schedules, Roles-MCP-Opt-in

**Files:**
- Modify: `shared/lib/db/migrations/030_swarm_v3.sql`

- [ ] **Step 1: SwarmMcpConnections-Tabelle (Admin-only Pool)**

```sql
-- ── SwarmMcpConnections (Admin-only) ───────────
IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE name = 'SwarmMcpConnections' AND type = 'U')
BEGIN
    CREATE TABLE SwarmMcpConnections (
        id              UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        name            NVARCHAR(100) NOT NULL UNIQUE,
        description     NVARCHAR(MAX) NULL,
        transport       NVARCHAR(20) NOT NULL,
        endpoint        NVARCHAR(500) NULL,
        command         NVARCHAR(500) NULL,
        auth_type       NVARCHAR(50) NOT NULL,
        auth_secret_ref NVARCHAR(200) NULL,
        icon_emoji      NVARCHAR(10) NULL,
        is_enabled      BIT DEFAULT 1,
        is_system       BIT DEFAULT 0,
        created_at      DATETIME2 DEFAULT GETUTCDATE(),
        updated_at      DATETIME2 DEFAULT GETUTCDATE()
    );
END
GO
```

- [ ] **Step 2: SwarmAgentRoles um mcp_connection_ids ergänzen**

```sql
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgentRoles') AND name = 'mcp_connection_ids')
    ALTER TABLE SwarmAgentRoles ADD mcp_connection_ids NVARCHAR(MAX) NULL;
GO
```

- [ ] **Step 3: SwarmSchedules-Tabelle**

```sql
-- ── SwarmSchedules (Cron) ──────────────────────
IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE name = 'SwarmSchedules' AND type = 'U')
BEGIN
    CREATE TABLE SwarmSchedules (
        id              UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        user_id         NVARCHAR(255) NOT NULL,
        template_id     UNIQUEIDENTIFIER NOT NULL,
        name            NVARCHAR(255) NOT NULL,
        cron_expression NVARCHAR(100) NOT NULL,
        input_values    NVARCHAR(MAX) NULL,
        enabled         BIT DEFAULT 1,
        last_run_at     DATETIME2 NULL,
        next_run_at     DATETIME2 NULL,
        created_at      DATETIME2 DEFAULT GETUTCDATE(),
        CONSTRAINT FK_Schedules_Template FOREIGN KEY (template_id)
            REFERENCES SwarmTeamTemplates(id)
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Schedules_NextRun')
    CREATE INDEX IX_Schedules_NextRun ON SwarmSchedules(next_run_at) WHERE enabled = 1;
GO
```

- [ ] **Step 4: Commit**

```bash
git add shared/lib/db/migrations/030_swarm_v3.sql
git commit -m "feat(swarm-v3): migration 030 — mcp-pool + schedules tables"
```

---

### Task 5: Migration 030 — Lead-Coord-System-Role + Free-Form-Template Seeds

**Files:**
- Modify: `shared/lib/db/migrations/030_swarm_v3.sql`

- [ ] **Step 1: Lead-Coordinator-System-Role seeden**

Anhängen:
```sql
-- ── Seed: Lead-Coordinator System Role ─────────
IF NOT EXISTS (SELECT 1 FROM SwarmAgentRoles WHERE is_system = 1 AND name = 'Lead-Coordinator')
BEGIN
    INSERT INTO SwarmAgentRoles (
        user_id, name, description, system_prompt, tool_ids,
        icon_emoji, color, gradient, permissions, is_system, is_published, created_by
    )
    VALUES (
        'system',
        'Lead-Coordinator',
        'Über-Coordinator: analysiert die Mission, spawnt Sub-Coordinatoren und Worker, synthetisiert Ergebnisse.',
        N'Du bist der Lead-Coordinator.
Du analysierst die Mission und entscheidest:
1. Welche Sub-Coordinatoren brauche ich (1-3 typischerweise)?
2. Welche Worker spawnt jeder Sub-Coordinator?
3. Welche Scopes (Pfade/Themen) decken sie ab?

Wenn die Mission klein ist (< 3 Sub-Tasks), spawne KEINE Sub-Coords —
spawne direkt Worker.
Wenn die Mission groß und mehrdimensional ist, spawne 2-3 Sub-Coords
mit klaren Scopes.

Verfügbare Tools: spawn_agent, message_user, message_agent,
                  read_file, list_files, search_files, generate_markdown.

Regeln:
- Begründe jeden spawn_agent-Call im "reason"-Feld
- Erstelle einen "coord"-Channel sobald du den ersten Sub-Coord spawnst
- Gehe sparsam mit max_spawn — der User trägt die Kosten
- Synthetisiere am Ende: lese alle Channels, fasse Ergebnisse zusammen,
  schreibe Final-Output via generate_markdown.',
        N'["read_file","list_files","search_files","generate_markdown","web_search","web_read"]',
        N'👑',
        '#7C3AED',
        'linear-gradient(135deg, #7C3AED 0%, #4F46E5 100%)',
        N'{"can_spawn_agents":true,"can_adjust_effort":true,"can_create_channels":true,"can_reset_context":true}',
        1,
        1,
        'system'
    );
END
GO
```

- [ ] **Step 2: Free-Form-Template seeden**

```sql
-- ── Seed: Free-Form Template ───────────────────
DECLARE @leadRoleId UNIQUEIDENTIFIER;
SELECT @leadRoleId = id FROM SwarmAgentRoles WHERE is_system = 1 AND name = 'Lead-Coordinator';

IF @leadRoleId IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM SwarmTeamTemplates WHERE name = 'Free-Form' AND created_by = 'system')
BEGIN
    DECLARE @flowGraph NVARCHAR(MAX) = (
        SELECT
            (SELECT
                'lead' AS id,
                'lead_coordinator' AS [type],
                CONVERT(NVARCHAR(36), @leadRoleId) AS role_id,
                JSON_QUERY('[]') AS skill_ids,
                'Lead-Coordinator' AS label,
                JSON_QUERY('{
                    "can_spawn_agents": true,
                    "can_spawn_coordinators": true,
                    "allowed_spawn_role_ids": ["*"],
                    "max_spawn_depth": 3,
                    "max_spawn_per_node": 5,
                    "can_create_channels": true,
                    "can_message_user": true
                }') AS [config],
                JSON_QUERY('{"x": 200, "y": 200}') AS [position]
             FOR JSON PATH) AS nodes,
            JSON_QUERY('[]') AS edges
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
    );

    INSERT INTO SwarmTeamTemplates (
        user_id, name, description, flow_graph, default_settings,
        is_published, created_by, icon_emoji, category,
        input_schema, mcp_connection_ids, template_version
    )
    VALUES (
        'system',
        'Free-Form',
        'Lead-Coordinator-only Template. Der Lead entscheidet zur Laufzeit selbst, welche Sub-Agents er spawnt. Universell einsetzbar für Ad-Hoc-Missionen.',
        @flowGraph,
        N'{"effort_level":"standard","max_spawnable_agents":12,"max_iterations":5}',
        1,
        'system',
        N'🎯',
        'Generic',
        N'[{"key":"mission_text","type":"long_string","label":"Mission","required":true}]',
        N'[]',
        1
    );
END
GO
```

- [ ] **Step 3: Commit**

```bash
git add shared/lib/db/migrations/030_swarm_v3.sql
git commit -m "feat(swarm-v3): migration 030 — lead-coord role + free-form template seeds"
```

---

### Task 6: Migration 030 gegen Prod-DB fahren — DEFERRED bis post-merge

**Deploy-Ordering-Hinweis:** Migration 030 enthält **breaking renames** (`SwarmFlowTemplates → SwarmTeamTemplates`, `SwarmWorkspaces.flow_template_id → template_id`). Wenn die Migration läuft bevor V3-Code deployed ist, bricht V2 in Prod (V2-Code referenziert die alten Namen in `swarm-v2-client.ts`, `types-v2.ts`, `app/api/swarm/v2/route.ts`).

**Korrekte Reihenfolge:**
1. Tasks 7–18 (Code-Arbeit) abschließen + PR merge
2. Prod-Deploy via `gh workflow run deploy.yml -f environment=production`
3. **DANN** Migration 030 fahren (Tasks 6.1–6.3 unten)
4. Smoke-Test (Task 19)

D.h. Task 6 wird zusammen mit Task 19 nach Merge + Deploy ausgeführt — siehe Task 19.

- [ ] **Step 1: Migrate-Endpoint mit AUTH_SECRET aufrufen** (NACH Prod-Deploy von V3-Code)

Memory-Eintrag „Migrationen eigenständig fahren": AUTH_SECRET aus Nexus-App/.env.local.

```bash
set -a && source ../../.env.local && set +a
curl -fsS -X POST \
     -H "Authorization: Bearer $AUTH_SECRET" \
     -H "Content-Type: application/json" \
     --data-binary @shared/lib/db/migrations/030_swarm_v3.sql \
     https://rsm-nxs-prd-8r2.azurewebsites.net/api/migrate
```

Erwartet: HTTP 200.

- [ ] **Step 2: Probe-SQL — neue Tabellen + Spalten prüfen**

```sql
SELECT COUNT(*) AS templates_count FROM SwarmTeamTemplates;
SELECT COUNT(*) AS skill_versions_count FROM SwarmAgentSkillVersions;
SELECT COUNT(*) AS lead_role_count FROM SwarmAgentRoles WHERE name = 'Lead-Coordinator';
SELECT COUNT(*) AS free_form_count FROM SwarmTeamTemplates WHERE name = 'Free-Form';
```
Erwartet: alle ≥ 1.

- [ ] **Step 3: Migration-Ausführung dokumentieren**

```bash
git commit --allow-empty -m "chore(swarm-v3): migration 030 applied to prod DB"
```

---

### Task 7: types-v3.ts anlegen

**Files:**
- Create: `features/swarm/lib/types-v3.ts`

- [ ] **Step 1: Datei anlegen mit Literal-Types und Core-Interfaces**

`features/swarm/lib/types-v3.ts`:
```ts
// =============================================
// Agent Swarm V3 – Type Definitions
// =============================================
// Standalone V3 types. Replaces V1 (`types.ts`) and V2 (`types-v2.ts`).
// See spec: docs/superpowers/specs/2026-04-27-swarm-v3-design.md
// =============================================

// ---------------------
// Literal / Enum Types
// ---------------------

export type SwarmStatus = 'setup' | 'running' | 'paused' | 'completed' | 'failed';
export type SwarmAgentStatus = 'idle' | 'running' | 'blocked' | 'done' | 'error';
export type SwarmTaskStatus = 'todo' | 'in_progress' | 'in_review' | 'complete' | 'cancelled';
export type SwarmMessageSeverity = 'info' | 'warn' | 'err' | 'done';
export type SwarmMessageType = 'direct' | 'broadcast' | 'channel';
export type SwarmMessageTargetType = 'broadcast' | 'lead' | 'direct' | 'channel';
export type EffortLevel = 'quick' | 'standard' | 'thorough' | 'max';
export type FlowNodeType = 'agent' | 'spawn_pool' | 'lead_coordinator';
export type FlowEdgeType = 'standard' | 'conditional' | 'loop' | 'terminal';
export type FlowNodeStatus = 'pending' | 'ready' | 'running' | 'completed' | 'failed' | 'blocked';
export type CodeLanguage = 'python' | 'javascript' | 'shell';
export type SkillVersionStatus = 'proposed' | 'active' | 'archived' | 'rejected';
export type SkillVersionSource = 'manual' | 'ai_proposal' | 'user_correction';
export type McpTransport = 'http' | 'sse' | 'stdio';
export type McpAuthType = 'none' | 'bearer' | 'api_key';
```

- [ ] **Step 2: RolePermissions, AgentRole, AgentSkill + SkillVersion ergänzen**

Anhängen:
```ts
export interface RolePermissions {
    can_spawn_agents: boolean;
    can_adjust_effort: boolean;
    can_create_channels: boolean;
    can_reset_context: boolean;
    can_spawn_coordinators?: boolean;
    can_message_user?: boolean;
}

export interface AgentRole {
    id: string;
    user_id: string | null;
    name: string;
    description: string | null;
    system_prompt: string;
    tool_ids: string[];
    mcp_connection_ids: string[];
    icon_url: string | null;
    icon_emoji: string | null;
    color: string;
    gradient: string;
    permissions: RolePermissions;
    is_system: boolean;
    is_published: boolean;
    created_by: string | null;
    created_at: string;
    updated_at: string;
}

export interface Attachment {
    type: 'image' | 'file';
    url: string;
    name: string;
    mime_type?: string;
}

export interface AgentSkill {
    id: string;
    user_id: string | null;
    name: string;
    description: string | null;
    category: string | null;
    /** Resolved active version snippet (joined at read time). */
    prompt_snippet: string;
    additional_tool_ids: string[];
    additional_mcp_ids: string[];
    default_attachments: Attachment[];
    compatible_role_ids: string[] | null;
    active_version_id: string | null;
    total_versions: number;
    last_learned_at: string | null;
    is_published: boolean;
    created_by: string | null;
    created_at: string;
    updated_at: string;
}

export interface AgentSkillVersion {
    id: string;
    skill_id: string;
    version_number: number;
    prompt_snippet: string;
    additional_tool_ids: string[] | null;
    status: SkillVersionStatus;
    source: SkillVersionSource;
    source_swarm_id: string | null;
    diff_explanation: string | null;
    signal_summary: string[] | null;
    confidence: number | null;
    approved_by: string | null;
    approved_at: string | null;
    created_at: string;
}
```

- [ ] **Step 3: FlowNode, FlowEdge, FlowGraph, FlowState (V3-erweitert)**

```ts
export interface FlowNodeConfig {
    can_spawn_agents?: boolean;
    can_spawn_coordinators?: boolean;
    allowed_spawn_role_ids?: string[];   // '*' = alle
    max_spawn_depth?: number;            // default 3
    max_spawn_per_node?: number;         // default 5
    scope_paths?: string[];
    scope_label?: string;
    requires_inputs?: string[];
    auto_subscribe_channels?: string[];
    can_create_channels?: boolean;
    can_message_user?: boolean;
    can_adjust_effort?: boolean;
    effort_level?: EffortLevel;
    is_supervisor?: boolean;
    max_iterations?: number;
    dynamic_pool?: boolean;
    max_instances?: number;
    max_spawn?: number;
}

export interface FlowNode {
    id: string;
    type: FlowNodeType;
    role_id: string;
    skill_ids: string[];
    label: string;
    config: FlowNodeConfig;
    position: { x: number; y: number };
    context_images?: string[];
}

export interface FlowEdgeCondition {
    type: string;
    field: string;
    value: unknown;
}

export interface FlowEdge {
    id: string;
    source: string;
    target: string | null;
    condition: FlowEdgeCondition | null;
    edge_type?: FlowEdgeType;
    label?: string;
}

export interface FlowGraph {
    nodes: FlowNode[];
    edges: FlowEdge[];
}

export interface FlowNodeState {
    node_id: string;
    status: FlowNodeStatus;
    iteration: number;
    result: unknown | null;
    agent_ids: string[];
    started_at: string | null;
    completed_at: string | null;
}

export interface FlowState {
    node_states: Record<string, FlowNodeState>;
    current_iteration: number;
    started_at: string;
}
```

- [ ] **Step 4: TeamTemplate, Workspace, Agent, Message, Schedule, McpConnection, ExecutionContext, FullState**

```ts
export type TemplateInputType =
    | 'string' | 'long_string' | 'number' | 'boolean'
    | 'date' | 'date_range'
    | 'customer_picker' | 'github_repo_picker' | 'project_picker' | 'knowledge_hub_picker'
    | 'enum';

export interface TemplateInput {
    key: string;
    type: TemplateInputType;
    label: string;
    description?: string;
    required: boolean;
    default?: unknown;
    picker_config?: Record<string, unknown>;
}

export interface TeamTemplateSettings {
    effort_level: EffortLevel;
    max_spawnable_agents: number;
    max_iterations: number;
    model_id?: string;
}

export interface TeamTemplate {
    id: string;
    user_id: string | null;
    name: string;
    description: string | null;
    flow_graph: FlowGraph;
    default_settings: TeamTemplateSettings;
    input_schema: TemplateInput[];
    mcp_connection_ids: string[];
    template_version: number;
    parent_template_id: string | null;
    icon_emoji: string | null;
    category: string | null;
    is_published: boolean;
    created_by: string | null;
    created_at: string;
    updated_at: string;
}

export interface ExecutionConfig {
    vcpu: number;
    memory_gb: number;
    timeout_seconds: number;
    max_cost_per_execution_eur?: number;
    max_cost_per_swarm_eur?: number;
}

export interface SwarmWorkspace {
    id: string;
    user_id: string;
    name: string;
    mission: string;
    status: SwarmStatus;
    template_id: string | null;
    flow_graph: FlowGraph | null;
    flow_state: FlowState | null;
    input_values: Record<string, unknown> | null;
    schedule_id: string | null;
    parent_run_id: string | null;
    engine_version: 'v3';
    effort_level: EffortLevel;
    max_spawnable_agents: number;
    max_iterations: number;
    current_iteration: number;
    git_repo_path: string | null;
    git_branch: string | null;
    execution_config: ExecutionConfig | null;
    total_execution_cost_eur: number;
    result_summary: string | null;
    started_at: string | null;
    finished_at: string | null;
    created_at: string;
    updated_at: string;
}

export interface SwarmAgent {
    id: string;
    swarm_id: string;
    role_id: string;
    agent_name: string;
    agent_index: number;
    status: SwarmAgentStatus;
    current_task: string | null;
    assigned_files: string[];
    skill_ids: string[];
    spawned_by_agent_id: string | null;
    is_dynamic: boolean;
    context_summary: string | null;
    effort_level: EffortLevel;
    flow_node_id: string | null;
    spawn_reason: string | null;
    allowed_spawn_role_ids: string[] | null;
    scope_label: string | null;
    scope_paths: string[] | null;
    message_count: number;
    runtime_seconds: number;
    last_output: string | null;
    last_activity: string | null;
    created_at: string;
    role_name?: string;
    role_color?: string;
    role_gradient?: string;
    role_icon_emoji?: string;
    role_icon_url?: string;
}

export interface SwarmMessage {
    id: string;
    swarm_id: string;
    from_agent_id: string | null;
    from_user_id: string | null;
    to_agent_id: string | null;
    channel_id: string | null;
    message_type: SwarmMessageType;
    target_type: SwarmMessageTargetType;
    severity: SwarmMessageSeverity;
    content: string;
    attachments: Attachment[] | null;
    created_at: string;
    from_agent_name?: string;
    from_agent_role_name?: string;
    from_agent_role_color?: string;
    to_agent_name?: string;
    channel_name?: string;
}

export interface CommChannel {
    id: string;
    swarm_id: string;
    name: string;
    description: string | null;
    created_by_agent_id: string | null;
    created_at: string;
    subscriber_count?: number;
}

export interface McpConnection {
    id: string;
    name: string;
    description: string | null;
    transport: McpTransport;
    endpoint: string | null;
    command: string | null;
    auth_type: McpAuthType;
    auth_secret_ref: string | null;
    icon_emoji: string | null;
    is_enabled: boolean;
    is_system: boolean;
    created_at: string;
    updated_at: string;
}

export interface SwarmSchedule {
    id: string;
    user_id: string;
    template_id: string;
    name: string;
    cron_expression: string;
    input_values: Record<string, unknown> | null;
    enabled: boolean;
    last_run_at: string | null;
    next_run_at: string | null;
    created_at: string;
}

export interface SwarmExecutionContext {
    swarmId: string;
    userId: string;
    mission: string;
    flowGraph: FlowGraph;
    flowState: FlowState;
    inputValues: Record<string, unknown>;
    effortLevel: EffortLevel;
    maxSpawnableAgents: number;
    maxIterations: number;
    executionConfig: ExecutionConfig;
    modelId: string;
    gitRepoPath: string | null;
    gitBranch: string | null;
    agents: SwarmAgent[];
    roles: AgentRole[];
    skills: AgentSkill[];
    leadAgentId: string | null;
}

export interface SwarmFullState {
    workspace: SwarmWorkspace;
    agents: SwarmAgent[];
    messages: SwarmMessage[];
    channels: CommChannel[];
}
```

- [ ] **Step 5: Verify TS-Compile (isolated)**

```bash
npx tsc --noEmit features/swarm/lib/types-v3.ts
```
Erwartet: kein Output (Erfolg). Falls Fehler: korrigieren bevor weitergegangen wird.

- [ ] **Step 6: Commit**

```bash
git add features/swarm/lib/types-v3.ts
git commit -m "feat(swarm-v3): types-v3.ts as standalone V3 type definitions"
```

---

### Task 8: swarm-v3-client.ts — DB-Helper-Layer

**Files:**
- Create: `shared/lib/db/swarm-v3-client.ts`

- [ ] **Step 1: Skill-Resolver mit aktiver Version**

`shared/lib/db/swarm-v3-client.ts`:
```ts
import sql from 'mssql';
import { getPool } from './sql-client';
import type {
    AgentSkill,
    AgentSkillVersion,
    TeamTemplate,
    SwarmAgent,
    SwarmMessage,
    SwarmMessageTargetType,
    McpConnection,
} from '@/features/swarm/lib/types-v3';

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
    if (!raw) return fallback;
    try { return JSON.parse(raw) as T; } catch { return fallback; }
}

/**
 * Read all skills for a user with their currently-active prompt_snippet
 * resolved from SwarmAgentSkillVersions (active_version_id pointer).
 */
export async function getUserSkillsWithActiveVersion(userId: string): Promise<AgentSkill[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('uid', sql.NVarChar, userId)
        .query(`
            SELECT
              s.id, s.user_id, s.name, s.description, s.category,
              ISNULL(v.prompt_snippet, s.prompt_snippet) AS prompt_snippet,
              s.additional_tool_ids, s.additional_mcp_ids,
              s.default_attachments, s.compatible_role_ids,
              s.active_version_id, s.total_versions, s.last_learned_at,
              s.is_published, s.created_by, s.created_at, s.updated_at
            FROM SwarmAgentSkills s
            LEFT JOIN SwarmAgentSkillVersions v ON v.id = s.active_version_id
            WHERE s.user_id = @uid OR s.is_published = 1
        `);
    return result.recordset.map((r: any) => ({
        ...r,
        additional_tool_ids: parseJson(r.additional_tool_ids, []),
        additional_mcp_ids: parseJson(r.additional_mcp_ids, []),
        default_attachments: parseJson(r.default_attachments, []),
        compatible_role_ids: parseJson(r.compatible_role_ids, null),
    }));
}
```

- [ ] **Step 2: Operator-Message-Insert (User-as-Sender)**

Anhängen:
```ts
/**
 * Insert a SwarmMessage from a User (operator), not from an agent.
 * One of from_agent_id/from_user_id must be set; here from_user_id is set.
 */
export async function addOperatorMessage(args: {
    swarmId: string;
    fromUserId: string;
    targetType: SwarmMessageTargetType;
    toAgentId?: string | null;
    channelId?: string | null;
    content: string;
}): Promise<{ id: string }> {
    const pool = await getPool();
    const result = await pool.request()
        .input('sid', sql.UniqueIdentifier, args.swarmId)
        .input('uid', sql.NVarChar, args.fromUserId)
        .input('to', sql.UniqueIdentifier, args.toAgentId ?? null)
        .input('cid', sql.UniqueIdentifier, args.channelId ?? null)
        .input('tt', sql.NVarChar, args.targetType)
        .input('mt', sql.NVarChar, args.targetType === 'channel' ? 'channel' : args.targetType === 'direct' || args.targetType === 'lead' ? 'direct' : 'broadcast')
        .input('sev', sql.NVarChar, 'info')
        .input('content', sql.NVarChar, args.content)
        .query(`
            INSERT INTO SwarmMessages
                (swarm_id, from_agent_id, from_user_id, to_agent_id, channel_id,
                 message_type, target_type, severity, content)
            OUTPUT INSERTED.id
            VALUES (@sid, NULL, @uid, @to, @cid, @mt, @tt, @sev, @content);
        `);
    return { id: result.recordset[0].id };
}
```

- [ ] **Step 3: Operator-Message-Buffer-Read (für Agent-Tick)**

```ts
/**
 * Get operator messages addressed to this agent since `since` (ISO string).
 * Includes:
 *  - broadcast (target_type='broadcast')
 *  - lead (target_type='lead' AND agent is the lead)
 *  - direct (target_type='direct' AND to_agent_id = agentId)
 *  - channel (target_type='channel' AND channel_id ∈ subscriptions)
 */
export async function getOperatorMessagesForAgent(args: {
    swarmId: string;
    agentId: string;
    isLead: boolean;
    since: string;
}): Promise<SwarmMessage[]> {
    const pool = await getPool();
    const r = await pool.request()
        .input('sid', sql.UniqueIdentifier, args.swarmId)
        .input('aid', sql.UniqueIdentifier, args.agentId)
        .input('isLead', sql.Bit, args.isLead ? 1 : 0)
        .input('since', sql.DateTime2, args.since)
        .query(`
            SELECT m.*
              FROM SwarmMessages m
             WHERE m.swarm_id = @sid
               AND m.from_user_id IS NOT NULL
               AND m.created_at > @since
               AND (
                    m.target_type = 'broadcast'
                 OR (m.target_type = 'lead' AND @isLead = 1)
                 OR (m.target_type = 'direct' AND m.to_agent_id = @aid)
                 OR (m.target_type = 'channel' AND EXISTS (
                        SELECT 1 FROM SwarmChannelSubscriptions s
                         WHERE s.channel_id = m.channel_id AND s.agent_id = @aid
                    ))
               )
             ORDER BY m.created_at ASC
        `);
    return r.recordset.map((row: any) => ({
        ...row,
        attachments: parseJson(row.attachments, null),
    })) as SwarmMessage[];
}
```

- [ ] **Step 4: Spawn-Insert mit V3-Feldern**

```ts
/**
 * Create a new SwarmAgent row spawned by another agent (V3).
 * Returns the inserted row with all required fields populated.
 */
export async function spawnAgentRow(args: {
    swarmId: string;
    roleId: string;
    agentName: string;
    agentIndex: number;
    skillIds: string[];
    spawnedByAgentId: string;
    flowNodeId: string | null;
    spawnReason: string;
    scopeLabel?: string | null;
    scopePaths?: string[] | null;
    allowedSpawnRoleIds?: string[] | null;
    effortLevel: string;
}): Promise<SwarmAgent> {
    const pool = await getPool();
    const r = await pool.request()
        .input('sid', sql.UniqueIdentifier, args.swarmId)
        .input('rid', sql.UniqueIdentifier, args.roleId)
        .input('name', sql.NVarChar, args.agentName)
        .input('idx', sql.Int, args.agentIndex)
        .input('skills', sql.NVarChar, JSON.stringify(args.skillIds))
        .input('spawnedBy', sql.UniqueIdentifier, args.spawnedByAgentId)
        .input('node', sql.NVarChar, args.flowNodeId)
        .input('reason', sql.NVarChar, args.spawnReason)
        .input('scopeLabel', sql.NVarChar, args.scopeLabel ?? null)
        .input('scopePaths', sql.NVarChar, args.scopePaths ? JSON.stringify(args.scopePaths) : null)
        .input('allowed', sql.NVarChar, args.allowedSpawnRoleIds ? JSON.stringify(args.allowedSpawnRoleIds) : null)
        .input('effort', sql.NVarChar, args.effortLevel)
        .query(`
            INSERT INTO SwarmAgents
                (swarm_id, role_id, agent_name, agent_index, status, skill_ids,
                 spawned_by_agent_id, is_dynamic, flow_node_id, spawn_reason,
                 scope_label, scope_paths, allowed_spawn_role_ids, effort_level)
            OUTPUT INSERTED.*
            VALUES (@sid, @rid, @name, @idx, 'idle', @skills,
                    @spawnedBy, 1, @node, @reason,
                    @scopeLabel, @scopePaths, @allowed, @effort);
        `);
    const row = r.recordset[0];
    return {
        ...row,
        assigned_files: parseJson(row.assigned_files, []),
        skill_ids: parseJson(row.skill_ids, []),
        scope_paths: parseJson(row.scope_paths, null),
        allowed_spawn_role_ids: parseJson(row.allowed_spawn_role_ids, null),
    } as SwarmAgent;
}
```

- [ ] **Step 5: Verify TS-Compile**

```bash
npx tsc --noEmit shared/lib/db/swarm-v3-client.ts
```
Erwartet: kein Output.

- [ ] **Step 6: Commit**

```bash
git add shared/lib/db/swarm-v3-client.ts
git commit -m "feat(swarm-v3): swarm-v3-client.ts — skill-version + operator-msg + spawn helpers"
```

---

### Task 9: spawn-tool.ts — V3-spawn_agent mit Cycle-Detection

**Files:**
- Create: `features/swarm/lib/spawn-tool.ts`

- [ ] **Step 1: Datei mit Tool-Factory anlegen**

`features/swarm/lib/spawn-tool.ts`:
```ts
// =============================================
// Swarm V3 — spawn_agent Tool
// =============================================
// Single-target spawn (V2 hatte plural). Mit Scope, Reason,
// Cycle-Detection und Permission-Check.
// =============================================

import { tool, zodSchema, type ToolSet } from 'ai';
import { z } from 'zod';
import { spawnAgentRow } from '@/shared/lib/db/swarm-v3-client';
import { addSwarmMessageV2 } from '@/shared/lib/db/swarm-v2-client';
import type {
    SwarmExecutionContext,
    SwarmAgent,
    AgentRole,
    FlowNode,
} from './types-v3';
import crypto from 'node:crypto';

/**
 * Compute a stable hash of a spawn-spec for cycle-detection.
 */
function specHash(roleId: string, initialTask: string | undefined): string {
    const norm = `${roleId}|${(initialTask ?? '').trim().toLowerCase().replace(/\s+/g, ' ')}`;
    return crypto.createHash('sha256').update(norm).digest('hex').slice(0, 16);
}

function depthOf(agent: SwarmAgent, ctx: SwarmExecutionContext): number {
    let depth = 0;
    let cur: SwarmAgent | undefined = agent;
    while (cur?.spawned_by_agent_id) {
        depth += 1;
        if (depth > 32) return depth;
        cur = ctx.agents.find((a) => a.id === cur!.spawned_by_agent_id);
    }
    return depth;
}

function ancestorsOf(agent: SwarmAgent, ctx: SwarmExecutionContext): SwarmAgent[] {
    const acc: SwarmAgent[] = [];
    let cur: SwarmAgent | undefined = agent;
    while (cur?.spawned_by_agent_id) {
        const parent = ctx.agents.find((a) => a.id === cur!.spawned_by_agent_id);
        if (!parent) break;
        acc.push(parent);
        cur = parent;
    }
    return acc;
}

export function createSpawnAgentTool(
    ctx: SwarmExecutionContext,
    caller: SwarmAgent,
    callerRole: AgentRole,
    callerNode: FlowNode | null,
): ToolSet[string] {
    const schema = z.object({
        role_id: z.string().describe('Role-ID des zu spawnenden Agents (UUID)'),
        skill_ids: z.array(z.string()).optional().default([]).describe('Optional: Skill-IDs'),
        agent_name: z.string().describe('Anzeige-Name z.B. "Frontend-Coord", "Sec-Scanner-1"'),
        scope_label: z.string().optional().describe('Optional: "Frontend" / "Backend" usw.'),
        scope_paths: z.array(z.string()).optional().describe('Optional: ["app/", "components/"]'),
        reason: z.string().describe('Begründung (audit + UI tooltip)'),
        initial_task: z.string().optional().describe('Optionale erste Aufgabe in Worten'),
        parent_channel: z.string().optional().describe('Channel-ID dem der gespawnte Agent beitritt'),
        effort_level: z.enum(['quick', 'standard', 'thorough', 'max']).optional(),
    });

    return tool({
        description:
            'Spawn ein neues Agent-Mitglied (Coordinator oder Worker). Maximal eines pro Call. ' +
            'Nutze mehrere Calls für mehrere Spawns.',
        inputSchema: zodSchema(schema),
        execute: async (args: z.infer<typeof schema>) => {
            // 1) allowed_spawn_role_ids check
            const allowed = caller.allowed_spawn_role_ids
                ?? callerNode?.config?.allowed_spawn_role_ids
                ?? [];
            const isWildcard = allowed.includes('*');
            if (!isWildcard && !allowed.includes(args.role_id)) {
                return JSON.stringify({
                    success: false,
                    error: `Role ${args.role_id} ist nicht in deiner allowed_spawn_role_ids-Liste.`,
                });
            }

            // 2) workspace cap
            if (ctx.agents.length + 1 > ctx.maxSpawnableAgents) {
                return JSON.stringify({
                    success: false,
                    error: `Workspace cap reached: ${ctx.agents.length}/${ctx.maxSpawnableAgents}`,
                });
            }

            // 3) depth cap
            const callerDepth = depthOf(caller, ctx);
            const maxDepth = callerNode?.config?.max_spawn_depth ?? 3;
            if (callerDepth + 1 > maxDepth) {
                return JSON.stringify({
                    success: false,
                    error: `Spawn-Tiefe überschritten (caller-depth=${callerDepth}, max=${maxDepth}).`,
                });
            }

            // 4) per-node cap
            const perNodeCap = callerNode?.config?.max_spawn_per_node ?? 5;
            const directChildren = ctx.agents.filter((a) => a.spawned_by_agent_id === caller.id).length;
            if (directChildren + 1 > perNodeCap) {
                return JSON.stringify({
                    success: false,
                    error: `Per-node spawn-cap erreicht (${directChildren}/${perNodeCap}).`,
                });
            }

            // 5) skills compatibility
            const role = ctx.roles.find((r) => r.id === args.role_id);
            if (!role) {
                return JSON.stringify({
                    success: false,
                    error: `Role ${args.role_id} nicht in ctx.roles gefunden.`,
                });
            }
            for (const sid of args.skill_ids ?? []) {
                const skill = ctx.skills.find((s) => s.id === sid);
                if (!skill) continue;
                if (skill.compatible_role_ids && !skill.compatible_role_ids.includes(args.role_id)) {
                    return JSON.stringify({
                        success: false,
                        error: `Skill ${skill.name} ist nicht kompatibel mit Role ${role.name}.`,
                    });
                }
            }

            // 6) cycle detection
            const newHash = specHash(args.role_id, args.initial_task);
            const ancestors = ancestorsOf(caller, ctx);
            const ancestorHashes = ancestors.map((a) =>
                specHash(a.role_id, a.current_task ?? undefined),
            );
            if (ancestorHashes.includes(newHash)) {
                return JSON.stringify({
                    success: false,
                    error: 'Cycle detected — derselbe (role, task) existiert in deiner Spawn-Kette.',
                });
            }

            // 7) insert + memory-context update
            const nextIndex = ctx.agents.reduce(
                (max, a) => Math.max(max, a.agent_index),
                0,
            ) + 1;

            const newAgent = await spawnAgentRow({
                swarmId: ctx.swarmId,
                roleId: args.role_id,
                agentName: args.agent_name,
                agentIndex: nextIndex,
                skillIds: args.skill_ids ?? [],
                spawnedByAgentId: caller.id,
                flowNodeId: callerNode?.id ?? null,
                spawnReason: args.reason,
                scopeLabel: args.scope_label ?? null,
                scopePaths: args.scope_paths ?? null,
                allowedSpawnRoleIds: caller.allowed_spawn_role_ids ?? allowed,
                effortLevel: args.effort_level ?? caller.effort_level ?? ctx.effortLevel,
            });
            ctx.agents.push(newAgent);

            await addSwarmMessageV2(
                ctx.swarmId,
                caller.id,
                null,
                'info',
                `[Spawn] ${caller.agent_name} → ${newAgent.agent_name} (${role.name}). Reason: ${args.reason}`,
            );

            return JSON.stringify({
                success: true,
                agent_id: newAgent.id,
                agent_name: newAgent.agent_name,
            });
        },
    });
}
```

- [ ] **Step 2: Verify TS-Compile**

```bash
npx tsc --noEmit features/swarm/lib/spawn-tool.ts
```
Erwartet: kein Output.

- [ ] **Step 3: Commit**

```bash
git add features/swarm/lib/spawn-tool.ts
git commit -m "feat(swarm-v3): spawn_agent tool with depth/cycle/cap validation"
```

---

### Task 10: messaging-tools.ts — message_user + message_lead

**Files:**
- Create: `features/swarm/lib/messaging-tools.ts`

- [ ] **Step 1: message_user-Tool**

`features/swarm/lib/messaging-tools.ts`:
```ts
// =============================================
// Swarm V3 — Messaging Tools
// =============================================
// message_user (Agent → User), message_lead (Worker → Lead).
// Operator → Agent geht NICHT über ein Tool, sondern über
// /api/swarm/[id]/messages/operator (siehe Task in M3).
// =============================================

import { tool, zodSchema, type ToolSet } from 'ai';
import { z } from 'zod';
import sql from 'mssql';
import { getPool } from '@/shared/lib/db/sql-client';
import { addSwarmMessageV2 } from '@/shared/lib/db/swarm-v2-client';
import type { SwarmExecutionContext, SwarmAgent } from './types-v3';

export function createMessageUserTool(
    ctx: SwarmExecutionContext,
    agent: SwarmAgent,
): ToolSet[string] {
    const schema = z.object({
        content: z.string().describe('Nachricht an den User (Operator).'),
        urgency: z.enum(['info', 'question', 'blocked']).default('info')
            .describe('info=passive Statusmeldung; question=pausiert diesen Agent bis Antwort; blocked=pausiert den ganzen Run.'),
    });

    return tool({
        description: 'Sende eine Nachricht direkt an den User (Operator). Nutze sparsam.',
        inputSchema: zodSchema(schema),
        execute: async (args: z.infer<typeof schema>) => {
            const tag = args.urgency === 'info' ? 'info'
                : args.urgency === 'question' ? 'warn' : 'err';
            await addSwarmMessageV2(
                ctx.swarmId, agent.id, null, tag,
                `[→User|${args.urgency}] ${args.content}`,
            );

            if (args.urgency === 'question') {
                const pool = await getPool();
                await pool.request()
                    .input('id', sql.UniqueIdentifier, agent.id)
                    .input('s', sql.NVarChar, 'blocked')
                    .query(`UPDATE SwarmAgents SET status = @s WHERE id = @id`);
            } else if (args.urgency === 'blocked') {
                const pool = await getPool();
                await pool.request()
                    .input('id', sql.UniqueIdentifier, ctx.swarmId)
                    .query(`UPDATE SwarmWorkspaces SET status = 'paused' WHERE id = @id`);
            }
            return JSON.stringify({ success: true });
        },
    });
}

export function createMessageLeadTool(
    ctx: SwarmExecutionContext,
    agent: SwarmAgent,
): ToolSet[string] {
    const schema = z.object({
        content: z.string().describe('Nachricht an den Lead-Coordinator dieses Runs.'),
    });

    return tool({
        description: 'Schicke eine direkte Nachricht an den Lead-Coordinator (sichtbar nur für ihn).',
        inputSchema: zodSchema(schema),
        execute: async (args: z.infer<typeof schema>) => {
            if (!ctx.leadAgentId) {
                return JSON.stringify({ success: false, error: 'Kein Lead-Agent registriert.' });
            }
            await addSwarmMessageV2(
                ctx.swarmId, agent.id, ctx.leadAgentId, 'info',
                `[→Lead] ${args.content}`,
            );
            return JSON.stringify({ success: true });
        },
    });
}
```

- [ ] **Step 2: Verify TS-Compile**

```bash
npx tsc --noEmit features/swarm/lib/messaging-tools.ts
```
Erwartet: kein Output.

- [ ] **Step 3: Commit**

```bash
git add features/swarm/lib/messaging-tools.ts
git commit -m "feat(swarm-v3): messaging-tools — message_user, message_lead"
```

---

### Task 11: tool-registry.ts — V3-Tools verdrahten

**Files:**
- Modify: `features/swarm/lib/tool-registry.ts`

- [ ] **Step 1: V3-Type-Imports + neue Tool-Imports**

Ändere Zeilen 24–30:
```ts
// alt:
// import { addSwarmMessageV2, createSwarmAgentV2 } from '@/shared/lib/db/swarm-v2-client';
// import type { SwarmExecutionContextV2, SwarmAgentV2, AgentRole, FlowNode } from './types-v2';

// neu:
import { addSwarmMessageV2 } from '@/shared/lib/db/swarm-v2-client';
import type {
    SwarmExecutionContext,
    SwarmAgent,
    AgentRole,
    FlowNode,
} from './types-v3';
import { createSpawnAgentTool } from './spawn-tool';
import { createMessageUserTool, createMessageLeadTool } from './messaging-tools';
```

- [ ] **Step 2: V2-Spawn-Tool entfernen, V3-Spawn einsetzen**

Lösche `createSpawnAgentsTool` (Zeilen 111–203). Ersetze in `buildToolsForAgent` (am Ende, vor `return tools`):
```ts
    if (role.permissions.can_spawn_agents && node.config.can_spawn_agents) {
        tools.spawn_agent = createSpawnAgentTool(ctx, agent, role, node);
    }

    if (role.permissions.can_message_user || node.config.can_message_user) {
        tools.message_user = createMessageUserTool(ctx, agent);
    }

    if (ctx.leadAgentId && agent.id !== ctx.leadAgentId) {
        tools.message_lead = createMessageLeadTool(ctx, agent);
    }
```

(Behalte `createResetContextTool` und `createSetEffortLevelTool` — die laufen unverändert weiter unter den V3-Types.)

- [ ] **Step 3: Type-Anpassungen in den Helpern**

In `createResetContextTool` und `createSetEffortLevelTool`: ändere alle `SwarmExecutionContextV2` → `SwarmExecutionContext` und `SwarmAgentV2` → `SwarmAgent`. In `updateAgentField` keine Änderung (kein Type-Bezug).

In der Funktion `buildToolsForAgent` (Signatur und Body):
```ts
export function buildToolsForAgent(
    ctx: SwarmExecutionContext,
    agent: SwarmAgent,
    role: AgentRole,
    node: FlowNode,
): ToolSet {
    // ... unverändert bis "Conditionally add permission-gated tools"
```

- [ ] **Step 4: Verify TS-Compile**

```bash
npx tsc --noEmit
```
Erwartet: keine TS-Fehler in `features/swarm/lib/tool-registry.ts` (Fehler in anderen Files erwartet, weil noch nicht migriert — dazu nächste Tasks).

- [ ] **Step 5: Commit**

```bash
git add features/swarm/lib/tool-registry.ts
git commit -m "feat(swarm-v3): tool-registry on V3 types + V3 spawn/message tools"
```

---

### Task 12: agent-executor.ts — Skill-Version-Resolution + Operator-Buffer

**Files:**
- Modify: `features/swarm/lib/agent-executor.ts`

- [ ] **Step 1: Type-Imports + Skill-Resolver-Import**

Ersetze die Type-Imports am Dateianfang (`import type { ... } from './types-v2'`) durch:
```ts
import type {
    SwarmExecutionContext,
    SwarmAgent,
    AgentRole,
    AgentSkill,
    FlowNode,
} from './types-v3';
import { getOperatorMessagesForAgent } from '@/shared/lib/db/swarm-v3-client';
```

Pass jede Funktions-Signatur mit `SwarmExecutionContextV2` / `SwarmAgentV2` an: rename auf `SwarmExecutionContext` / `SwarmAgent`. Stellen findet der TS-Compiler.

- [ ] **Step 2: Skill-Snippet aus aktiver Version lesen**

Im Code, wo Skills für den System-Prompt zusammengebaut werden (suche nach `skill.prompt_snippet`), bleibt der Zugriff identisch — die Resolution ist bereits in `getUserSkillsWithActiveVersion` (Task 8) gemacht. Stelle sicher, dass `ctx.skills` über den V3-Loader befüllt wird, nicht über den V2-Loader. (Wir hooken den Loader in Task 14 in der Engine-Init.)

- [ ] **Step 3: Operator-Message-Buffer pro Agent-Tick einlesen**

In der Hauptfunktion `runAgentNode`, direkt vor dem Foundry-Call (suche nach `generateText(` in `agent-executor.ts`):

```ts
// V3: hole Operator-Messages für diesen Agent seit dem letzten Tick
const sinceIso = agent.last_activity ?? new Date(0).toISOString();
const opMessages = await getOperatorMessagesForAgent({
    swarmId: ctx.swarmId,
    agentId: agent.id,
    isLead: ctx.leadAgentId === agent.id,
    since: sinceIso,
});

// Inject als role:'user'-Nachrichten am Anfang dieses Ticks
const opMessagesAsAi = opMessages.map((m) => ({
    role: 'user' as const,
    content: m.target_type === 'lead'
        ? `[User-Direct-Message-To-Lead]: ${m.content}`
        : m.target_type === 'direct'
            ? `[User-Direct-Message]: ${m.content}`
            : `[Operator]: ${m.content}`,
}));

// In den `messages`-Array, der an generateText geht, am Ende anhängen:
const messagesWithOps = [...existingMessages, ...opMessagesAsAi];
```

(Du musst die konkreten lokalen Variablen anpassen — `existingMessages` ist Platzhalter für den lokalen Namen im Bestandscode.)

- [ ] **Step 4: Sender-Spalten respektieren**

In allen `addSwarmMessageV2(...)`-Calls, die innerhalb des Agent-Loops absetzen: nichts zu ändern (`from_agent_id` ist Position 1). Wichtig nur: keine `from_user_id`-Sets hier, das ist Operator-Endpoint-Sache.

- [ ] **Step 5: Verify TS-Compile**

```bash
npx tsc --noEmit features/swarm/lib/agent-executor.ts
```
Erwartet: keine TS-Fehler.

- [ ] **Step 6: Commit**

```bash
git add features/swarm/lib/agent-executor.ts
git commit -m "feat(swarm-v3): agent-executor on V3 types + operator-msg buffer"
```

---

### Task 13: engine-v3.ts — Rewrite von graph-engine.ts

**Files:**
- Create: `features/swarm/lib/engine-v3.ts` (Kopie + V3-Anpassung von `graph-engine.ts`)

- [ ] **Step 1: Datei kopieren als Basis**

```bash
cp features/swarm/lib/graph-engine.ts features/swarm/lib/engine-v3.ts
```

- [ ] **Step 2: Imports auf V3 migrieren**

Im neuen `engine-v3.ts` ersetze:
```ts
// alt
import type {
    SwarmExecutionContextV2, FlowGraph, FlowState, FlowNodeState, SwarmAgentV2,
} from './types-v2';

// neu
import type {
    SwarmExecutionContext, FlowGraph, FlowState, FlowNodeState, SwarmAgent, AgentSkill, AgentRole,
} from './types-v3';
import { getUserSkillsWithActiveVersion } from '@/shared/lib/db/swarm-v3-client';
```

Alle `SwarmExecutionContextV2` → `SwarmExecutionContext`, `SwarmAgentV2` → `SwarmAgent`.

- [ ] **Step 3: Lead-Agent-Boot beim Run-Start**

Suche `createAgentsFromFlow(ctx)` und ersetze die Funktion durch eine V3-Variante, die die Lead-Coord-Node identifiziert und `ctx.leadAgentId` setzt:

```ts
export async function createAgentsFromFlowV3(
    ctx: SwarmExecutionContext,
): Promise<SwarmAgent[]> {
    const { flowGraph, flowState, swarmId, roles, effortLevel } = ctx;
    const agents: SwarmAgent[] = [];

    for (const node of flowGraph.nodes) {
        if (node.config?.dynamic_pool) continue;
        const role = roles.find(r => r.id === node.role_id);
        if (!role) {
            console.warn(`[EngineV3] Role "${node.role_id}" not found for node "${node.id}"`);
            continue;
        }

        const allowedSpawn = node.config?.allowed_spawn_role_ids;
        const newAgent = await import('@/shared/lib/db/swarm-v2-client').then(m => m.createSwarmAgentV2({
            swarmId,
            roleId: node.role_id,
            agentName: node.label || role.name,
            agentIndex: agents.length,
            skillIds: node.skill_ids ?? [],
            effortLevel: node.config?.effort_level ?? effortLevel,
            flowNodeId: node.id,
            isDynamic: false,
        }));

        // Persist V3-only fields via separate UPDATE (allowed_spawn_role_ids)
        if (allowedSpawn?.length) {
            const sql = await import('mssql');
            const { getPool } = await import('@/shared/lib/db/sql-client');
            const pool = await getPool();
            await pool.request()
                .input('id', sql.default.UniqueIdentifier, newAgent.id)
                .input('a', sql.default.NVarChar, JSON.stringify(allowedSpawn))
                .query(`UPDATE SwarmAgents SET allowed_spawn_role_ids = @a WHERE id = @id`);
        }

        agents.push(newAgent as SwarmAgent);
        if (node.type === 'lead_coordinator') {
            ctx.leadAgentId = newAgent.id;
        }
        const ns = flowState.node_states[node.id];
        if (ns) ns.agent_ids.push(newAgent.id);
    }
    return agents;
}
```

- [ ] **Step 4: Skills + Roles in Context laden (V3-Loader)**

Vor dem Hauptloop in `runSwarmV2` (jetzt `runSwarmV3` umbenennen — siehe nächster Schritt), ergänze:
```ts
// V3: Skills mit aktiver Version laden
ctx.skills = await getUserSkillsWithActiveVersion(ctx.userId);
```
(Roles werden bereits über den V2-Loader im API-Layer geladen — ändere wenn nötig den API-Caller in Task 15.)

- [ ] **Step 5: Spawn-Mutation-Awareness im Loop**

Der bestehende Loop iteriert über `findReadyNodes`. Spawned Agents haben keinen Node — sie werden über das `agents`-Array direkt geführt. Ergänze nach jedem Tick:

```ts
// V3: dynamisch gespawnte Agents (is_dynamic=1) ohne flow_node_id mit-iterieren
const dynamicReady = ctx.agents.filter(
    a => a.is_dynamic && a.status === 'idle',
);
for (const agent of dynamicReady) {
    const role = ctx.roles.find(r => r.id === agent.role_id);
    if (!role) continue;
    const fakeNode: FlowNode = {
        id: `dyn-${agent.id}`,
        type: 'agent',
        role_id: agent.role_id,
        skill_ids: agent.skill_ids,
        label: agent.agent_name,
        config: {
            can_spawn_agents: !!role.permissions.can_spawn_agents,
            allowed_spawn_role_ids: agent.allowed_spawn_role_ids ?? [],
            max_spawn_depth: 3,
            max_spawn_per_node: 5,
            scope_paths: agent.scope_paths ?? undefined,
            scope_label: agent.scope_label ?? undefined,
        },
        position: { x: 0, y: 0 },
    };
    ctx.flowGraph.nodes.push(fakeNode);
    ctx.flowState.node_states[fakeNode.id] = {
        node_id: fakeNode.id, status: 'ready', iteration: 0,
        result: null, agent_ids: [agent.id],
        started_at: null, completed_at: null,
    };
}
```

- [ ] **Step 6: Funktion umbenennen**

Suche-und-ersetze in `engine-v3.ts`: `runSwarmV2` → `runSwarmV3`, `createAgentsFromFlow` → `createAgentsFromFlowV3` (falls nicht schon getan).

- [ ] **Step 7: Verify TS-Compile**

```bash
npx tsc --noEmit features/swarm/lib/engine-v3.ts
```
Erwartet: keine TS-Fehler.

- [ ] **Step 8: Commit**

```bash
git add features/swarm/lib/engine-v3.ts
git commit -m "feat(swarm-v3): engine-v3.ts as V3 graph engine with spawn-mutation"
```

---

### Task 14: API-Route v2 auf V3-Engine umschalten

**Files:**
- Modify: `app/api/swarm/v2/[id]/route.ts`
- Modify: `app/api/swarm/v2/route.ts`

- [ ] **Step 1: route.ts (POST start) — Aufruf von runSwarmV2 → runSwarmV3**

In `app/api/swarm/v2/[id]/route.ts`, suche nach `runSwarmV2(` und ersetze den Import + Call:
```ts
// alt
// import { runSwarmV2 } from '@/features/swarm/lib/graph-engine';

// neu
import { runSwarmV3 } from '@/features/swarm/lib/engine-v3';
```
Alle `runSwarmV2(ctx)` → `runSwarmV3(ctx)`.

Im Context-Build den V3-Field `inputValues` und `leadAgentId` initialisieren:
```ts
const ctx: SwarmExecutionContext = {
    // ... existing fields
    inputValues: workspace.input_values ?? {},
    leadAgentId: null,
};
```

- [ ] **Step 2: route.ts (POST create) — Free-Form als Default-Template**

In `app/api/swarm/v2/route.ts` (POST-Handler für Workspace-Create): wenn kein `template_id` im Body geliefert wird, lade die Free-Form-Template-ID aus DB und setze sie:

```ts
// fallback to Free-Form
if (!body.template_id) {
    const pool = await getPool();
    const r = await pool.request()
        .query(`SELECT TOP 1 id FROM SwarmTeamTemplates WHERE name = 'Free-Form' AND created_by = 'system'`);
    if (r.recordset[0]?.id) {
        body.template_id = r.recordset[0].id;
    }
}
```
Anschließend `flow_graph` und `default_settings` aus dem geladenen Template ins neue Workspace kopieren (analog zum existierenden Code).

- [ ] **Step 3: engine_version='v3' setzen**

Im INSERT-Statement für `SwarmWorkspaces` ergänze `engine_version` mit Wert `'v3'`:
```ts
.input('ev', sql.NVarChar, 'v3')
// ... in der Spalten-Liste: engine_version
// ... in der VALUES-Liste: @ev
```

- [ ] **Step 4: Verify TS-Compile**

```bash
npx tsc --noEmit
```
Erwartet: keine TS-Fehler in den geänderten Routen-Files.

- [ ] **Step 5: Commit**

```bash
git add app/api/swarm/v2/[id]/route.ts app/api/swarm/v2/route.ts
git commit -m "feat(swarm-v3): API uses runSwarmV3 + Free-Form template default"
```

---

### Task 15: Setup-Wizard auf Free-Form-Default umstellen

**Files:**
- Modify: `features/swarm/components/swarm-dashboard-v2.tsx` (oder wo der Setup-Wizard für neuen Swarm aufgerufen wird; ggf. `setup-wizard.tsx`)

- [ ] **Step 1: Default-Template-Auswahl**

Suche im Wizard nach der Stelle, an der `template_id` ausgewählt wird (Dropdown / Card-Pick). Wenn die Logik clientside ist, ändere den Initial-State so, dass beim ersten Render Free-Form vor-selektiert ist; wenn der Wizard ohne Template-Pick zur API postet, ist die API-Default-Logik aus Task 14 schon ausreichend.

Konkret: such die Stelle, an der der `POST /api/swarm/v2`-Call gemacht wird und prüfe ob aktuell ein hardcoded `flow_template_id`-Lookup auf eine alte Preset-Datei (`flow-presets.ts`) erfolgt — den Code-Pfad entfernen.

- [ ] **Step 2: Smoke im Browser**

```bash
npm run dev
```
Im Browser auf `http://localhost:3000/de/swarm` öffnen, "Neuen Swarm starten" klicken, Mission "Liste alle .ts-Dateien in features/swarm/" eingeben, starten.

Erwartet: Workspace wird angelegt, Lead-Coord-Agent erscheint, beginnt zu listen, beendet ohne Fehler.

- [ ] **Step 3: Commit**

```bash
git add features/swarm/components/swarm-dashboard-v2.tsx
git commit -m "feat(swarm-v3): wizard uses Free-Form template as default"
```

---

### Task 16: V2-Phasen-Code löschen

**Files:**
- Delete: `features/swarm/lib/swarm-engine.ts`
- Delete: `features/swarm/lib/coordinator-agent.ts`
- Delete: `features/swarm/lib/builder-agent.ts`
- Delete: `features/swarm/lib/scout-agent.ts`
- Delete: `features/swarm/lib/reviewer-agent.ts`
- Delete: `features/swarm/lib/flow-presets.ts`

- [ ] **Step 1: Aufrufer-Suche**

Vor dem Löschen sicherstellen, dass nichts mehr darauf importiert. Suche pro Datei in `app/`, `features/`, `shared/`:

```bash
grep -rn "from '@/features/swarm/lib/swarm-engine'" app features shared 2>/dev/null
grep -rn "from '@/features/swarm/lib/coordinator-agent'" app features shared 2>/dev/null
grep -rn "from '@/features/swarm/lib/builder-agent'" app features shared 2>/dev/null
grep -rn "from '@/features/swarm/lib/scout-agent'" app features shared 2>/dev/null
grep -rn "from '@/features/swarm/lib/reviewer-agent'" app features shared 2>/dev/null
grep -rn "from '@/features/swarm/lib/flow-presets'" app features shared 2>/dev/null
```
Erwartet: keine Treffer. Falls Treffer: Importeur fixen, dann erst löschen.

- [ ] **Step 2: Löschen**

```bash
rm features/swarm/lib/swarm-engine.ts \
   features/swarm/lib/coordinator-agent.ts \
   features/swarm/lib/builder-agent.ts \
   features/swarm/lib/scout-agent.ts \
   features/swarm/lib/reviewer-agent.ts \
   features/swarm/lib/flow-presets.ts
```

- [ ] **Step 3: Verify TS-Compile**

```bash
npx tsc --noEmit
```
Erwartet: kein TS-Error wegen fehlender Files.

- [ ] **Step 4: Commit**

```bash
git add -A features/swarm/lib/
git commit -m "chore(swarm-v3): delete V1/V2 phase wrappers — engine-v3 takes over"
```

---

### Task 17: types.ts und types-v2.ts löschen — DEFERRED auf M2

**Aktueller Stand am Ende M1:** Es gibt noch ~20 UI-Komponenten in `features/swarm/components/` (workspace-list, swarm-graph, agent-card, setup-wizard, channels-panel, dashboard-right-panel, role-management/*, skill-management/*, flow-editor/flow-sidebar, etc.) die V1-Types (`./types`) und/oder V2-Types (`./types-v2`) importieren. Diese auf V3 zu migrieren ist ein eigenständiger UI-Refactor und fällt nicht mehr in M1's Scope ("Engine-Pivot").

**M1-Status der Cleanup-Schritte:**
- V1/V2-Phasen-Code (Task 16) ✅ — gelöscht (Engine ist die einzige Stelle, die V2-Types brauchte)
- V1-Dashboard + graph-engine (Task 18) ✅ — gelöscht
- V1+V2-Type-Files (dieser Task) ⏸ — bleibt in M1 erhalten, wird mit der Library-UI in M2 migriert

**M2-Pflicht:** Bevor M2's Library-UI fertig ist, sollten alle UI-Komponenten ihre V1/V2-Type-Imports auf V3 umgestellt haben. Erst dann können `types.ts` und `types-v2.ts` ersatzlos weg.

**Files (Aktion in M2):**
- Delete: `features/swarm/lib/types.ts`
- Delete: `features/swarm/lib/types-v2.ts`

- [ ] **Step 1: Aufrufer-Suche**

```bash
grep -rn "from '@/features/swarm/lib/types'" app features shared 2>/dev/null
grep -rn "from '@/features/swarm/lib/types-v2'" app features shared 2>/dev/null
```
Erwartet: keine Treffer. Bei Treffern: auf `types-v3` migrieren, dann erst löschen.

- [ ] **Step 2: Löschen**

```bash
rm features/swarm/lib/types.ts features/swarm/lib/types-v2.ts
```

- [ ] **Step 3: Verify TS-Compile**

```bash
npx tsc --noEmit
```
Erwartet: keine Fehler.

- [ ] **Step 4: Commit**

```bash
git add -A features/swarm/lib/
git commit -m "chore(swarm-v3): delete V1/V2 type files"
```

---

### Task 18: graph-engine.ts und V1-Dashboard löschen

**Files:**
- Delete: `features/swarm/lib/graph-engine.ts`
- Delete: `features/swarm/components/swarm-dashboard.tsx`

- [ ] **Step 1: Aufrufer-Suche**

```bash
grep -rn "from '@/features/swarm/lib/graph-engine'" app features shared 2>/dev/null
grep -rn "from '@/features/swarm/components/swarm-dashboard'" app features shared 2>/dev/null
```
Erwartet: keine Treffer (nach Task 14 keine Importer mehr).

- [ ] **Step 2: Löschen + Verify + Commit**

```bash
rm features/swarm/lib/graph-engine.ts features/swarm/components/swarm-dashboard.tsx
npx tsc --noEmit
git add -A features/swarm/
git commit -m "chore(swarm-v3): delete graph-engine.ts (replaced by engine-v3.ts) + V1 dashboard"
```

---

### Task 19: Smoke-Test auf Prod (nach Merge)

**Files:**
- Run: Manuelle Browser-Session

- [ ] **Step 1: PR mergen + Prod deployen**

```bash
# in worktree-root:
npm run pr   # öffnet PR via gh, refresht graphify
# nach Review: PR mergen via GitHub-UI
# danach manuell:
gh workflow run deploy.yml -f environment=production
```

- [ ] **Step 2: Free-Form-Smoke-Test in Prod**

Browser: `https://rsm-nxs-prd-8r2.azurewebsites.net/de/swarm`
Login mit Entra-ID oder Test-Account. Klick auf "Neuen Swarm".

Mission: `Liste alle .ts-Dateien in features/swarm/ und gib die Anzahl zurück.`

Run starten. Beobachten:
- Lead-Coord erscheint im Live-View (Icon 👑)
- Lead-Coord callt entweder `list_files` direkt ODER spawnt einen Worker
- Bei Spawn: zweiter Agent erscheint, hat `spawned_by_agent_id` gesetzt
- Run beendet, `result_summary` zeigt sinnvolle Antwort

- [ ] **Step 3: SQL-Probe (optional)**

```sql
-- Verify spawn-tracking
SELECT TOP 5 id, agent_name, spawned_by_agent_id, spawn_reason, scope_label, scope_paths, allowed_spawn_role_ids
  FROM SwarmAgents
 WHERE swarm_id = '<dein-swarm-id>'
 ORDER BY created_at DESC;
```
Erwartet: bei mind. 1 Agent ist `spawned_by_agent_id` gesetzt UND `spawn_reason` nicht NULL.

- [ ] **Step 4: M1-Acceptance dokumentieren**

```bash
git commit --allow-empty -m "test(swarm-v3): M1 acceptance smoke test — Free-Form Lead-Coord spawned + completed"
```

---

## Self-Review

**1. Spec coverage:** Spec-Sektionen für M1 sind 1 (Motivation), 2 (Entscheidungen), 3 (Komponenten), 4.1–4.4 (Schema, FlowNode-V3, Input-Schema), 5 (Engine V3 + spawn_agent + Lead-System-Prompt + Channels + Engine-Loop + Cycle-Detection), 11 (Migration), 12 (M1-Acceptance). Alle abgedeckt: Migration in Tasks 1–6, Types in 7, DB-Helpers in 8, spawn_agent in 9, message_user/lead in 10, Tool-Wiring in 11, Executor-Anpassung in 12, Engine-Rewrite in 13, API-Wiring in 14, Wizard-Default in 15, Cleanup in 16–18, Acceptance in 19.

**Nicht in M1:** Section 6 (Library/Inputs/Mission-Templating) → M2; Section 7 (Skill-Learning) → M4; Section 8 (Schedules) → M3; Section 9 (MCP) → M3; Section 10 (Operator-Console-UI) → M3 (das tool `message_user` ist hier in M1 schon drin, nur die UI fehlt). System-Templates Marketing/Dev-Audit/Customer-PDF/BC-Market-Watch sind explizit M2 (nur Free-Form in M1).

**2. Placeholder scan:** Alle Tool-Implementierungen mit echtem Code, alle Migrations-Schritte mit echtem SQL, alle Verify-Schritte mit konkretem Befehl + erwartetem Output. Keine "TBD"/"TODO"/"später" gefunden.

**3. Type consistency:** `SwarmExecutionContext` (V3) durchgehend statt V2-Mischname. `SwarmAgent` (V3) statt `SwarmAgentV2`. `runSwarmV3` als Engine-Entry. `createSpawnAgentTool` (singular) löst die V2-`createSpawnAgentsTool` (plural) ab — bewusster Refactor (singular = ein Spawn pro Call).

**4. Ambiguity check:** Lead-Coord-System-Role's `tool_ids` enthält `read_file/list_files/search_files/generate_markdown/web_search/web_read`. Die V3-spezifischen Tools (`spawn_agent`, `message_user`, `message_lead`) werden NICHT über `tool_ids` registriert, sondern dynamisch via `buildToolsForAgent` an Hand der Permissions vergeben — explizit dokumentiert in Task 11 Step 2. Konsistent.

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-04-27-swarm-v3-m1-engine-pivot.md`. Two execution options:

1. **Subagent-Driven (recommended)** — Ich dispatche pro Task einen frischen Subagent, prüfe zwischen Tasks, schnelle Iteration.
2. **Inline Execution** — Tasks in dieser Session ausführen via executing-plans, Batch-Execution mit Checkpoints.

Welcher Ansatz?
