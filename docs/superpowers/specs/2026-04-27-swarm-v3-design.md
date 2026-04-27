# Swarm V3 — Templates, Multi-Coordinator, Skills mit Lernkurve

**Status:** Design (Brainstorming abgeschlossen)
**Datum:** 2026-04-27
**Autor:** Jonas Merfeld + Claude
**Issues:** #138, #139, #140, #141
**Vorgänger:** [2026-04-14 Swarm V2 Redesign](2026-04-14-swarm-v2-redesign.md)

---

## 1. Motivation und Ziel

Die Swarm V2 Architektur (PR #79, live seit 2026-04-22) bringt zwar Roles/Skills/Flow-Templates als Schema mit, fährt aber zur Laufzeit eine fix verdrahtete 5-Phasen-Pipeline (Scout → Decompose → Build → Review → Synthesize) und unterstützt damit weder austauschbare Aktivitätsprofile (#138) noch dynamisches Coordinator-Spawning (#139), parallele Coordinatoren (#140) oder einen Lernpfad für Skills (#141).

V3 löst alle vier Issues in einem zusammenhängenden Architektur-Pivot:

- **Hard-Cut weg von der 5-Phasen-Pipeline** zu einer reinen flow-graph-basierten Engine
- **Team Templates** als wiederverwendbare, parametrisierte Prozesse mit System-Seeds (Marketing, Development-Audit, Customer-PDF, BC-Market-Watch, Free-Form)
- **Hierarchisches Spawning** über einen Lead-Coordinator, der Sub-Coordinatoren und Worker rekursiv erzeugt
- **Versionierte Skills** mit AI-Vorschlägen und User-Approval-Gate
- **MCP-Integration** über einen globalen Admin-Pool (Microsoft Learn als Seed)
- **Scheduled Runs** via Cron für wiederkehrende Prozesse
- **Bidirektionales User-Operator-Messaging** (Broadcast / Lead / Channel / Direct) mit `message_user`-Tool

## 2. Architektur-Entscheidungen (locked)

| # | Entscheidung | Begründung |
|---|---|---|
| 1 | Hard-Cut: 5-Phasen-Pipeline raus, V3 läuft rein flow-graph-basiert | #139/#140 sind in Phasen-Welt nicht sauber baubar; Side-by-side würde V2-Tech-Debt fortschreiben |
| 2 | Team = umbenannte/erweiterte FlowTemplate (eine Tabelle, ein Konzept) | Topologie + Roles + Skills + Inputs gehören zusammen, sonst keine echte Reproduzierbarkeit |
| 3 | Skills versioniert mit AI-Vorschlägen + User-Approval-Gate | Echte Evolution ohne Skill-Drift; Audit-Trail; jederzeit Rollback |
| 4 | Über-Coordinator/Lead spawnt rekursiv Sub-Coords + Worker (#139+#140 unifiziert) | Eine Spawn-Mechanik deckt beide Issues; Topologie emergiert zur Laufzeit |
| 5 | Strukturierte typisierte Inputs mit Pickern | Nutzer haben konkrete Beispiele (anderer Kunde, anderes Repo); Freitext fehleranfällig |
| 6 | Globaler Admin-MCP-Pool, Rollen opt-in | User können MCP-Setup nicht selbst betreiben; Admin pflegt zentral |
| 7 | User→Agent-Messaging (Broadcast / Lead / Channel / Direct) im Operator-Console-V3 | Nutzer will jederzeit eingreifen können |

## 3. Architektur-Überblick

```
┌─────────────────────────────────────────────────────────────┐
│  Setup-Wizard                                                │
│  1. Team Template wählen ──────► aus SwarmTeamTemplates      │
│  2. Inputs ausfüllen   ────────► input_schema rendert Form   │
│  3. Run-Mode (once / scheduled) + Effort                     │
└─────────────────┬───────────────────────────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────────────────────────┐
│  Flow Engine V3 (graph-engine.ts erweitert,                 │
│                  swarm-engine.ts entfernt)                  │
│                                                              │
│  - Iteriert FlowGraph-Nodes nach Topologie                  │
│  - Pro Node: spawnt Agent(s), reicht Input-Werte rein       │
│  - Lead-Coord-Node hat spawn_agent-Tool → mutiert Graph     │
│  - Sub-Coords spawnen Worker, eigener Channel pro Sub-Tree  │
│  - User-Operator-Console schreibt Live in Channels          │
└─────────────────┬───────────────────────────────────────────┘
                  │
        ┌─────────┴────────┐
        ▼                  ▼
┌──────────────┐    ┌──────────────────┐
│ Tool Layer   │    │ Foundry-Calls    │
│ - Native     │    │ (Azure AI)       │
│ - MCP (admin)│    │                  │
└──────────────┘    └──────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────────────────────────┐
│  Post-Run Skill-Learning-Pipeline                            │
│  1. Capture: Foundry liest Run-Log + User-Korrekturen       │
│  2. Schlägt Skill-Snippet-Diff vor                           │
│  3. Landet in Approval-Inbox (UI)                            │
│  4. User accept → neue SwarmSkillVersions-Row, active=true  │
└─────────────────────────────────────────────────────────────┘
```

### 3.1 Komponenten-Inventar

**Was rausfliegt:**
- `features/swarm/lib/swarm-engine.ts` (5-Phasen-Pipeline)
- `features/swarm/lib/coordinator-agent.ts`
- `features/swarm/lib/scout-agent.ts`
- `features/swarm/lib/builder-agent.ts`
- `features/swarm/lib/reviewer-agent.ts`
- `features/swarm/lib/flow-presets.ts` (statische Presets — ersetzt durch DB-Seeds)
- `features/swarm/lib/types.ts` (V1) und `features/swarm/lib/types-v2.ts`
- `features/swarm/components/swarm-dashboard.tsx` (V1-Variante)

**Was erweitert wird:**
- `features/swarm/lib/graph-engine.ts` — wird einzige Engine
- `features/swarm/lib/agent-executor.ts` — bekommt MCP-Tool-Loader, Spawn-Mutation-Handling, Skill-Version-Resolution
- `features/swarm/lib/tool-registry.ts` — neue Tools `spawn_agent`, `message_user`, `propose_skill_learning`
- `features/swarm/components/operator-console.tsx` → V3 mit Targeting

**Was neu kommt:**
- `features/swarm/lib/types-v3.ts`
- `features/swarm/lib/learning-capture.ts` — Foundry-basierter Vorschlags-Generator
- `features/swarm/lib/mcp-bridge.ts` — MCP-Connection-Pool, Tool-Discovery-Cache
- `features/swarm/lib/input-resolver.ts` — Schema-Validierung, Token-Resolution, Tool-Parameter-Injection
- `features/swarm/components/team-library/` — Template-Browser/Picker
- `features/swarm/components/input-form/` — Renderer für input_schema
- `features/swarm/components/skill-learnings-inbox/` — Approval-UI
- `features/swarm/components/schedule-form/` — Cron-Editor + Run-Mode-Picker
- `app/[locale]/swarm/schedules/page.tsx` — Schedules-Verwaltung
- `app/[locale]/swarm/skill-learnings/page.tsx` — Approval-Inbox
- `app/[locale]/settings/mcp-servers/page.tsx` — Admin-MCP-CRUD

## 4. Data Model

### 4.1 Migration `030_swarm_v3.sql`

Idempotent (`IF NOT EXISTS`-Pattern), kreuzabhängige Schema-Changes als ein Migrationsschritt.

#### Rename + Erweiterung: `SwarmFlowTemplates → SwarmTeamTemplates`

```sql
EXEC sp_rename 'SwarmFlowTemplates', 'SwarmTeamTemplates';
ALTER TABLE SwarmTeamTemplates ADD
    input_schema       NVARCHAR(MAX) NULL,
    mcp_connection_ids NVARCHAR(MAX) NULL,
    template_version   INT           DEFAULT 1,
    parent_template_id UNIQUEIDENTIFIER NULL,
    icon_emoji         NVARCHAR(10)  NULL,
    category           NVARCHAR(100) NULL;
```

`flow_graph` bleibt; bekommt erweitertes JSON-Schema (siehe 4.3).

#### Skills-Versionierung

```sql
ALTER TABLE SwarmAgentSkills ADD
    active_version_id UNIQUEIDENTIFIER NULL,
    total_versions    INT           DEFAULT 1,
    last_learned_at   DATETIME2     NULL;

CREATE TABLE SwarmAgentSkillVersions (
  id                  UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
  skill_id            UNIQUEIDENTIFIER NOT NULL,
  version_number      INT NOT NULL,
  prompt_snippet      NVARCHAR(MAX) NOT NULL,
  additional_tool_ids NVARCHAR(MAX) NULL,
  status              NVARCHAR(20) NOT NULL,   -- 'proposed' | 'active' | 'archived' | 'rejected'
  source              NVARCHAR(50) NOT NULL,   -- 'manual' | 'ai_proposal' | 'user_correction'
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
CREATE INDEX IX_SkillVersions_Status ON SwarmAgentSkillVersions(status, skill_id);
```

Initial-Datenmigration: pro Skill in `SwarmAgentSkills` eine Row mit `version_number=1`, `status='active'`, `source='manual'`, `prompt_snippet` aus dem Skill-Datensatz übernommen. `active_version_id` wird gesetzt.

#### MCP-Connections (Admin-only Pool)

```sql
CREATE TABLE SwarmMcpConnections (
  id              UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
  name            NVARCHAR(100) NOT NULL UNIQUE,
  description     NVARCHAR(MAX) NULL,
  transport       NVARCHAR(20) NOT NULL,        -- 'http' | 'sse' | 'stdio'
  endpoint        NVARCHAR(500) NULL,
  command         NVARCHAR(500) NULL,
  auth_type       NVARCHAR(50) NOT NULL,        -- 'none' | 'bearer' | 'api_key'
  auth_secret_ref NVARCHAR(200) NULL,           -- Pointer in Azure Key Vault
  icon_emoji      NVARCHAR(10) NULL,
  is_enabled      BIT DEFAULT 1,
  is_system       BIT DEFAULT 0,
  created_at      DATETIME2 DEFAULT GETUTCDATE(),
  updated_at      DATETIME2 DEFAULT GETUTCDATE()
);
```

Seed: Microsoft Learn MCP (`is_system=1`, transport=http, endpoint laut MS-Doku, auth_type=none, icon=📚).

`oauth_passthrough` ist im V3-Scope **nicht** vorgesehen (V4-Backlog).

#### Roles & Skills MCP-Opt-in

```sql
ALTER TABLE SwarmAgentRoles  ADD mcp_connection_ids NVARCHAR(MAX) NULL;
ALTER TABLE SwarmAgentSkills ADD additional_mcp_ids NVARCHAR(MAX) NULL;
```

#### Workspaces V3-Felder

```sql
EXEC sp_rename 'SwarmWorkspaces.flow_template_id', 'template_id', 'COLUMN';
ALTER TABLE SwarmWorkspaces ADD
    input_values   NVARCHAR(MAX) NULL,
    schedule_id    UNIQUEIDENTIFIER NULL,
    parent_run_id  UNIQUEIDENTIFIER NULL,
    engine_version NVARCHAR(10) DEFAULT 'v3';
```

Hard-Cut auf laufende Runs:
```sql
UPDATE SwarmWorkspaces
   SET status='failed',
       result_summary='Migrated to V3 — please restart with new template',
       finished_at=GETUTCDATE()
 WHERE status IN ('running','paused');
```

#### Schedules

```sql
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
CREATE INDEX IX_Schedules_NextRun ON SwarmSchedules(next_run_at) WHERE enabled = 1;
```

#### Agents — Spawn-Tracking erweitern

```sql
ALTER TABLE SwarmAgents ADD
    spawn_reason            NVARCHAR(MAX) NULL,
    allowed_spawn_role_ids  NVARCHAR(MAX) NULL,
    scope_label             NVARCHAR(100) NULL,
    scope_paths             NVARCHAR(MAX) NULL;
```

#### Messages — User-as-Sender + Targeting

```sql
ALTER TABLE SwarmMessages ADD
    from_user_id NVARCHAR(255) NULL,
    target_type  NVARCHAR(20) DEFAULT 'channel'; -- 'broadcast' | 'lead' | 'direct' | 'channel'
```

Sender-Konvention (code-seitig durchgesetzt, kein DB-Constraint):
- User-Operator-Message: `from_user_id` gesetzt, `from_agent_id` NULL
- Agent-Message: `from_agent_id` gesetzt, `from_user_id` NULL
- System-Message (Phasen-Logs etc., wie heute): beide NULL — bleibt aus Kompat-Gründen erlaubt

### 4.2 Seeds in der Migration

- **Lead-Coordinator-System-Role** (`is_system=1`) mit System-Prompt aus 5.2
- **5 System-Templates** als `is_system=1`:
  - Marketing-Team (Lead + Researcher + Copy-Writer + Reviewer)
  - Development-Audit-Team (Lead + Code-Reader + Security-Scanner + Dependency-Auditor)
  - Customer-PDF-Team (Lead + Customer-Researcher + DevOps-Researcher + Online-Researcher + Writer)
  - BC-Market-Watch (Lead + Online-Researcher mit Microsoft-Learn-MCP + Summarizer)
  - Free-Form (Lead-only, allow-spawn-all)
- **Microsoft Learn MCP-Connection** (`is_system=1`)

### 4.3 FlowNode V3 JSON-Schema

```ts
interface FlowNodeV3 {
  id: string;
  type: 'agent' | 'spawn_pool' | 'lead_coordinator';
  role_id: string;
  skill_ids: string[];
  label: string;
  config: {
    can_spawn_agents?: boolean;
    can_spawn_coordinators?: boolean;
    allowed_spawn_role_ids?: string[];   // '*' = alle
    max_spawn_depth?: number;            // default 3
    max_spawn_per_node?: number;         // default 5
    scope_paths?: string[];
    scope_label?: string;
    requires_inputs?: string[];          // welche Template-Input-Keys nutzt der Node
    auto_subscribe_channels?: string[];
    can_create_channels?: boolean;
    can_message_user?: boolean;
    effort_level?: EffortLevel;
    max_iterations?: number;
    dynamic_pool?: boolean;
    max_instances?: number;
  };
  position: { x: number; y: number };
  context_images?: string[];
}
```

### 4.4 Input-Schema

```ts
interface TemplateInput {
  key: string;
  type: InputType;
  label: string;
  description?: string;
  required: boolean;
  default?: unknown;          // statisch oder Token wie "{{last_run_at}}"
  picker_config?: Record<string, unknown>;
}

type InputType =
  | 'string' | 'long_string' | 'number' | 'boolean'
  | 'date' | 'date_range'
  | 'customer_picker'
  | 'github_repo_picker'
  | 'project_picker'
  | 'knowledge_hub_picker'
  | 'enum';                   // picker_config: { options: [...] }
```

## 5. Engine V3

### 5.1 Lead-Coordinator und `spawn_agent`-Tool

```ts
spawn_agent({
  role_id: string,                 // muss in allowed_spawn_role_ids sein
  skill_ids: string[],             // muss compatible_role_ids matchen
  agent_name: string,
  scope_label?: string,
  scope_paths?: string[],
  reason: string,                  // audit + UI tooltip
  initial_task?: string,
  parent_channel?: string,
  effort_level?: EffortLevel,
}) → { agent_id, channel_id }
```

**Validierungen** (in dieser Reihenfolge):
1. `role_id ∈ allowed_spawn_role_ids` des Aufrufer-Agents
2. `count(SwarmAgents where swarm_id=X) + 1 ≤ workspace.max_spawnable_agents`
3. Spawn-Tiefe: `caller.spawn_depth + 1 ≤ caller.config.max_spawn_depth`
4. Per-Node-Cap: Anzahl der vom selben Caller gespawnten Agents ≤ `max_spawn_per_node`
5. Skills-Kompatibilität: `skill.compatible_role_ids` enthält `role_id` (oder ist NULL = kompatibel zu allen)

**Side Effects:**
- INSERT `SwarmAgents` mit `spawned_by_agent_id = caller`, `is_dynamic = 1`, `spawn_reason`, `scope_*`
- Optional: erstellt neuen Channel oder subscribed in `parent_channel`
- Mutiert `flow_state.node_states` zur Laufzeit (in-memory + persistiert)
- Triggert Agent-Start im selben Worker-Pool (kein Re-Schedule)

### 5.2 Lead-Coordinator System-Prompt (gespeichert in der Migration)

```
Du bist der Lead-Coordinator.
Du analysierst die Mission und entscheidest:
1. Welche Sub-Coordinatoren brauche ich (1-3 typischerweise)?
2. Welche Worker spawnt jeder Sub-Coordinator?
3. Welche Scopes (Pfade/Themen) decken sie ab?

Wenn die Mission klein ist (< 3 Sub-Tasks), spawne KEINE Sub-Coords —
spawne direkt Worker.
Wenn die Mission groß und mehrdimensional ist, spawne 2-3 Sub-Coords
mit klaren Scopes.

Verfügbare Tools: spawn_agent, message_user, message_agent,
                  propose_skill_learning, read_file, list_files, search_files.

Regeln:
- Begründe jeden spawn_agent-Call im "reason"-Feld
- Erstelle einen "coord"-Channel sobald du den ersten Sub-Coord spawnst
- Gehe sparsam mit max_spawn — der User trägt die Kosten
- Synthetisiere am Ende: lese alle Channels, fasse Ergebnisse zusammen,
  schreibe Final-Output

Verfügbare Rollen zum Spawnen:
{{allowed_spawn_role_ids ⇒ rendered list mit Beschreibungen}}
```

### 5.3 Channel-Strategie

- Bei Run-Start: ein `general`-Channel, alle Agents auto-subscribed
- Lead-Coord erstellt beim ersten Sub-Coord-Spawn einen `coord`-Channel (alle Coords)
- Jeder Sub-Coord erstellt beim ersten Worker-Spawn einen Sub-Channel (`frontend-team`, `backend-team`, ...)
- Worker sehen nur ihren Sub-Channel + `general`
- User-Operator-Console kann gezielt in jeden Channel schreiben

### 5.4 Engine-Loop (`graph-engine.ts`-Erweiterung)

1. **Init**: Workspace laden, Template + Inputs auflösen, Mission-Templating (`{{customer.name}}` → konkret)
2. **Spawn Lead**: einen Lead-Coord-Agent gemäß Template-Lead-Node anlegen
3. **Worker-Pool**: globaler `pLimit(workspace.max_concurrent_agents)` (default 4)
4. **Tick-Loop**: für jeden idle/ready Agent
   - Hole neue Operator-Messages für diesen Agent
   - Hole Channel-Messages für seine Subscriptions seit `last_tick_at`
   - Foundry-Call mit System-Prompt + Skill-Snippets + Mission + Recent Messages
   - Tool-Calls verarbeiten:
     - `spawn_agent` → Agent-Set wächst, neuer Tick-Eintrag
     - `message_*` → Messages schreiben
     - `propose_skill_learning` → Buffer für Run-End-Capture
     - native Tools / MCP-Tools → wie bisher
   - Status updaten (`idle | running | blocked | done | error`)
5. **Termination**:
   - (a) Lead-Coord schreibt finalen Output und setzt sich auf `done`, ODER
   - (b) Alle Agents `done`/`error` und Lead inaktiv für > 30s, ODER
   - (c) Hard-Caps gerissen (timeout, max_agents)
6. **Post-Run**: `learning-capture.ts` asynchron triggern, `result_summary` schreiben, Status auf `completed`

### 5.5 Cycle-Detection

- Pro Spawn-Call: Hash über `(role_id, normalized_initial_task)` bilden
- Wenn derselbe Hash in der Spawn-Kette des Aufrufers schon vorkommt → Tool-Call failt mit „Cycle detected, refused"
- Plus: Tiefen-Cap aus 5.1.3

## 6. Team Templates + Inputs

### 6.1 Library-UI

`/swarm/new` öffnet als Default die Template-Library:

- Cards (System / Custom Tabs): Icon, Name, Kategorie, Rollen-Anzahl, Beschreibung, Skills-Count
- Klick → **Detail-Drawer**: Mini-Graph-Vorschau (read-only), Liste Inputs, Liste MCPs, Skills mit aktueller Version
- Buttons: **Run with this team** / **Duplicate & customize** / (für Custom) **Edit** / **Delete**
- "+ Neues Team von Grund auf" → leeres Template-Editor

### 6.2 Mission-Templating

Mission im Template darf Mustache-light Platzhalter enthalten:

```
"Erstelle Kunden-PDF für {{customer.name}} (ID: {{customer.id}}).
Berücksichtige Aktivitäten seit {{since_date}}.
Fokus-Thema: {{topic | default: 'allgemein'}}."
```

Resolver (`input-resolver.ts`):
- Liest `input_values`-Blob
- Bei Picker-Inputs (Customer/Repo/...) lädt zusätzliche Felder per Loader (Name, Industry, Notes-Preview)
- `{{x | default: 'y'}}` Syntax für Fallbacks

### 6.3 Tool-Parameter-Injection

Im FlowNode-Config kann pro Skill/Role ein `input_binding` stehen:
```ts
input_binding: { tool: "customer_research", maps: { customer_id: "$inputs.customer_id" } }
```
Tool-Wrapper liest beim Call den Binding-Block und prefilliert die Args. Agent muss IDs nicht aus dem Prompt parsen.

### 6.4 Run-Wizard-Flow

```
1. /swarm/new
2. Library erscheint → Card auswählen
3. Input-Form (auto-generiert aus input_schema)
4. Run-Mode-Schritt: Effort, Schedule (off | once | cron), Operator-Notes
5. Run! → Workspace anlegen oder Schedule erstellen
```

### 6.5 Template-Versionierung

- `template_version INT` incrementiert bei Edit
- `parent_template_id` für Forks
- Schedules referenzieren `template_id` ohne Pin → nutzen automatisch aktuellste Version
- Pinned-Version pro Schedule ist V4-Backlog (YAGNI für V3)

### 6.6 System-Templates (Seeds)

| Template | Lead | Sub-Coords / Worker | Inputs |
|---|---|---|---|
| Marketing-Team | Lead-Coord | Researcher, Copy-Writer, Reviewer | `topic`, `audience`, `format` |
| Development-Audit-Team | Lead-Coord | Code-Reader, Security-Scanner, Dependency-Auditor | `github_repo`, `since_date` |
| Customer-PDF-Team | Lead-Coord | Customer-Researcher, DevOps-Researcher, Online-Researcher, Writer | `customer`, `since_date`, `topic` |
| BC-Market-Watch | Lead-Coord | Online-Researcher (Microsoft Learn MCP), Summarizer | `topic`, `time_window` |
| Free-Form | Lead-Coord (allow-spawn-all) | (none — Lead figures out) | `mission_text` |

## 7. Skill Learning Loop

### 7.1 Quellen für Vorschläge

1. **Reviewer-Findings** (auto): Reviewer-Agent lehnt mehrfach mit ähnlichen Begründungen ab → Capture-Routine triggert
2. **Explizite User-Korrektur** (manuell): User markiert Message-Stelle in Operator-Console → "Als Skill-Learning vorschlagen" → Dialog mit Korrekturtext → Foundry erzeugt Diff-Vorschlag
3. **Manuelle Bearbeitung im Skill-Editor** (full-control): jede Edit erzeugt eine neue Version mit `source='manual'`, direkt `status='active'`

### 7.2 Capture-Routine (`learning-capture.ts`)

```ts
async function captureSkillLearnings(swarmId: string): Promise<void> {
  const run = await getRunSnapshot(swarmId);

  for (const skill of run.usedSkills) {
    const signals = analyzeSignals(run, skill);
    if (signals.score < THRESHOLD) continue;

    const proposal = await foundry.complete({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: LEARNING_SYSTEM_PROMPT },
        { role: 'user', content: buildLearningContext(skill, signals) },
      ],
      response_format: { type: 'json_schema', schema: PROPOSAL_SCHEMA },
    });

    if (!proposal.should_propose) continue;
    if (proposal.confidence < 0.5) continue;
    if (await isDuplicateProposal(skill.id, proposal.diff)) continue;
    if (await hasOpenProposal(skill.id)) continue;
    if (await isInCoolingOff(skill.id)) continue;

    await proposeSkillVersion(skill.id, proposal, swarmId);
  }
}
```

Foundry-Modell: `gpt-4o-mini` via Foundry-Endpoint (Memory-Regel: nur Foundry, nie OpenAI direkt).

### 7.3 Foundry-Prompt für Capture

```
Du analysierst einen abgeschlossenen Multi-Agent-Run.
Du bekommst:
- Den aktuellen Skill-Prompt (v{n})
- Reviewer-Notes, Worker-Outputs, User-Korrekturen die diesen Skill betroffen haben

Deine Aufgabe:
1. Erkenne wiederkehrende Probleme (≥ 2 unabhängige Signale)
2. Schlage eine MINIMALE Snippet-Änderung vor (möglichst additiv, keine Umbauten)
3. Begründe das Pattern, das du siehst

Output (strict JSON):
{
  "should_propose": boolean,
  "confidence": 0..1,
  "new_snippet": "...",
  "diff_explanation": "...",
  "signal_summary": ["...", "..."]
}

Wenn nicht genug Evidenz: should_propose=false. Lieber keinen Vorschlag als
einen schlechten.
```

### 7.4 Approval-Inbox

Page `/swarm/skill-learnings`. Pro Vorschlag-Card:
- Skill-Name, Quelle, Confidence, Begründung, Diff-Vorschau
- **Akzeptieren** → INSERT `SwarmAgentSkillVersions` mit `status='active'`, alte Version → `archived`, `SwarmAgentSkills.active_version_id` zeigt auf neue Row
- **Bearbeiten & Akzeptieren** → öffnet inline-Diff-Editor, dann Akzept-Pfad
- **Verwerfen** → INSERT mit `status='rejected'`

### 7.5 Versions-Browser

Im `skill-editor.tsx` neuer Tab "History":
- Liste aller Versionen chronologisch
- Pro Version: Status-Badge, Source, Approver, Diff-Vorschau
- "Rollback to this version" → kopiert die alte Version als neue Row (append-only, niemals überschreiben)

### 7.6 Guardrails

- Max 1 offener Vorschlag pro Skill (vermeidet Inbox-Spam)
- Cooling-off: nach Reject 7 Tage keine neuen Vorschläge derselben Quelle für denselben Skill
- **Kein Auto-Promote** — jeder Skill-Change braucht menschlichen Klick
- System-Skills (`is_system=1`): Vorschläge erlaubt, Approval nur durch Admins

### 7.7 Konsequenz für `agent-executor.ts`

Skill-Lese-Code ändert sich: statt `prompt_snippet` direkt aus `SwarmAgentSkills`, jetzt JOIN auf `SwarmAgentSkillVersions WHERE id = active_version_id`. Pro Run werden aufgelöste Skill-Prompts gecached (Skills ändern sich während eines Runs nicht).

## 8. Scheduling / Cron

### 8.1 Konzept

Ein **Schedule** ist Template + Inputs + Cron-Expression. System triggert frischen Workspace, mit eingefrorenen Inputs (mit Token-Resolution), Output über Notifications.

### 8.2 Setup im Wizard

Schritt 4 (Run-Mode):
- ( ) Einmalig
- ( ) Scheduled — wiederkehrend
- ( ) Scheduled + jetzt erstmals

Cron-Picker: Presets ("täglich 8:00", "Mo+Mi+Fr 9:00", "monatlich 1.") + Custom-Free-Text mit Live-Validierung (`cron-parser` npm).

### 8.3 Trigger-Mechanismus

GitHub-Actions-Cron-Workflow `.github/workflows/swarm-scheduler.yml`, Schedule `*/5 * * * *`:

```yaml
on:
  schedule: [ cron: '*/5 * * * *' ]
jobs:
  tick:
    runs-on: ubuntu-latest
    steps:
      - run: |
          curl -fsS -X POST \
            -H "X-Cron-Secret: ${{ secrets.SWARM_CRON_SECRET }}" \
            https://rsm-nxs-prd-8r2.azurewebsites.net/api/swarm/schedules/tick
```

Begründung GitHub-Actions statt App-Service-WebJob: bereits erprobtes Pattern im Repo (regen-lock-Workflow), kein extra App-Service-Tier nötig. App-Service-WebJob ist V4-Backlog falls Granularität < 5min nötig wird.

### 8.4 Tick-Endpoint

`POST /api/swarm/schedules/tick`:
1. Auth via `X-Cron-Secret`-Header gegen Env-Variable `SWARM_CRON_SECRET`
2. Liest alle `SwarmSchedules WHERE enabled=1 AND next_run_at <= NOW()`
3. Pro Schedule:
   - **Concurrency-Check**: existiert ein Workspace mit `schedule_id=X AND status IN ('running','paused')`? → skip + Log
   - INSERT Workspace mit `template_id`, `schedule_id`, `parent_run_id` (letzter completed Run dieses Schedules), `input_values` (mit Token-Resolution)
   - Run wie ein normaler manueller Run starten
   - UPDATE `last_run_at = NOW()`, `next_run_at = cron.next()`

### 8.5 Token-Resolution

In `input_values` erlaubte Tokens (resolved zur Trigger-Zeit):
- `{{last_run_at}}` → `created_at` des Schedules wenn noch nie gelaufen, sonst ISO des vorherigen erfolgreichen Runs
- `{{now}}` → aktueller Zeitpunkt
- `{{now - 7d}}` → relative Datums-Arithmetik (`-Nd`, `-Nh`)
- Statische Werte unverändert

### 8.6 Output

V3: nur In-App-Notification + Run-Detail-Link. Output-Sinks (GitHub-Issue, Teams, Knowledge-Hub-Append) sind V4-Backlog.

### 8.7 Schedules-UI

Page `/swarm/schedules`:
- Liste: Name, Template-Card, Cron-Display, Next-Run, Last-Run-Status, Toggle Enabled
- Klick → Detail mit historischen Runs + Edit (Inputs/Cron) + Delete
- Sidebar-Eintrag mit Badge

### 8.8 Klarstellung: Schedule vs. `/schedule`-Skill

Der Superpowers-`/schedule`-Skill ist für Claude-Code-Sessions in einer Cloud-Sandbox — **nichts mit Swarm-Schedule zu tun**. Diese hier sind App-interne Cron-Jobs in Azure SQL, getriggert von GitHub Actions, ausgeführt im Nexus-App-Backend.

## 9. MCP-Integration

### 9.1 Admin-UI `/settings/mcp-servers`

Nur `role=admin`. CRUD inkl.:
- Transport-Wahl (`http` | `sse` | `stdio`)
- Auth-Wahl (`none` | `bearer` | `api_key`); Secrets nach Azure Key Vault, DB hält `auth_secret_ref`
- "Test connection"-Button: führt MCP-Handshake durch, zeigt entdeckte Tool-Liste

### 9.2 Rolle/Skill — MCP-Opt-in

Neuer Tab "MCP Servers" im Role-Editor und Skill-Editor: Multi-Select aller `is_enabled=1` MCP-Connections. Skills sind additiv (zusätzlich zur Role-Auswahl).

### 9.3 Runtime: `mcp-bridge.ts`

```ts
// Pro Agent beim Spawn:
const mcpIds = unique([...role.mcp_connection_ids, ...skill.additional_mcp_ids]);
const mcpTools = await mcpBridge.loadTools(mcpIds, { runId, agentId });
const allTools = [...nativeTools, ...mcpTools];
```

`loadTools()`:
1. Connection-Row aus DB lesen
2. Auth-Secret aus Key Vault auflösen (`auth_secret_ref`)
3. Connection öffnen/wiederverwenden (Pool pro Run, lazy)
4. `tools/list` MCP-Call, gecached für Run-Dauer
5. Wraps jedes MCP-Tool als AI-SDK-Tool. Tool-Namen mit Prefix: `mslearn.search_docs`, `jira.create_issue`

Lifecycle: Connections lazy auf, am Run-Ende zu. Idle-Pool zwischen Runs ist V4-Backlog. Per-Tool-Call-Timeout 30s; Fail = Tool-Result mit Error, Run läuft weiter.

## 10. User-Operator-Console V3

### 10.1 Targeting-UI

Im Run-Detail rechtsseitiger Drawer mit Send-Modi:
- Broadcast (alle Agents)
- Lead-Coordinator
- Channel (Auswahl aus Run-Channels)
- Direct (Auswahl aus Agent-Liste)

### 10.2 Backend

`POST /api/swarm/[id]/messages/operator`:
```ts
body: {
  target_type: 'broadcast' | 'lead' | 'channel' | 'direct';
  target_id?: string;        // channel_id oder agent_id
  content: string;
  attachments?: Attachment[];
}
```
Inserts `SwarmMessages` mit `from_user_id = user.id`, `target_type`, optional `to_agent_id`/`channel_id`.

### 10.3 Wie der Agent das sieht

Im Agent-Loop wird vor jedem Foundry-Call der Message-Buffer gelesen:
- `getNewMessagesFor(agentId, since=lastTickAt)` — Messages wo Agent in Empfänger-Set ist (broadcast / sein Channel / direkt an ihn / Lead-Targeting wenn er Lead ist)
- Diese werden als `role: 'user'`-Nachricht in den nächsten Foundry-Call eingefügt, mit Prefix `[Operator]:` oder `[User-Direct-Message]:`

### 10.4 `message_user`-Tool

```ts
message_user({
  content: string,
  urgency: 'info' | 'question' | 'blocked'
})
```
- `info` — Statusmeldung im Operator-Feed
- `question` — Pause-and-ask: dieser Agent pausiert bis User antwortet
- `blocked` — Run pausiert komplett, User-Eingriff erforderlich

### 10.5 SSE-Erweiterung

Stream-Events `/api/swarm/[id]/stream` bekommen `target`-Filter, damit UI nur Messages für aktuell offenen Channel-View nachzieht (Performance bei großen Runs).

## 11. Migration und Cutover

### 11.1 Reihenfolge

1. PR auf Branch `feature/swarm-v3` im Worktree `.worktrees/swarm-v3` von `origin/main`
2. Nach Merge in `main`: Staging-Auto-Deploy übersprungen (Memory: Staging-DB exhausted) → direkt Prod
3. Migration `030_swarm_v3.sql` via `/api/migrate` gegen Prod fahren (Memory: Migrationen eigenständig)
4. Manuell `gh workflow run deploy.yml -f environment=production`
5. GitHub-Actions-Cron-Workflow `swarm-scheduler.yml` deployt sich mit
6. Microsoft Learn MCP-Connection als `is_system=1` Seed in Migration → keine manuelle Admin-Aktion
7. Manueller Smoke-Test auf Prod: 1× Free-Form-Team, 1× Customer-PDF-Team, 1× Schedule (5min warten)

### 11.2 Backwards-Compatibility

Keine. Hard-Cut. V2-completed-Workspaces bleiben anzeigbar (read-only Detail), aber "Resume" deaktiviert mit Hinweis.

### 11.3 Risiken & Mitigations

| Risiko | Impact | Mitigation |
|---|---|---|
| Lead-Coord spawnt zu viele Agents (Foundry-Kosten) | Hoch | Hard-Cap `workspace.max_spawnable_agents` (default 12), `max_spawn_depth` (default 3), `max_spawn_per_node` (default 5) |
| Spawn-Loop (Coord A spawnt Coord A') | Mittel | Cycle-Detection auf Mission-Hash + Tiefen-Cap |
| MCP-Server hängt → Run hängt | Mittel | Per-Tool-Call-Timeout 30s, Tool-Fail = Tool-Result mit Error |
| Skill-Version-Drift durch zu eifrige AI | Mittel | Confidence-Threshold 0.5, Cooling-off 7d, max-1-open-pro-Skill, kein Auto-Promote |
| Scheduled Runs überlappen | Niedrig | Concurrency-Check vor Workspace-Create |
| GitHub-Actions-Cron unzuverlässig | Niedrig | 5min-Granularität tolerabel, Fallback App-Service-WebJob in V4 |
| Migration 030 zu groß | Mittel | Idempotente IF-NOT-EXISTS-Pattern, in Test-DB durchspielen |

## 12. Milestones

### M1 — Engine-Pivot + Lead-Coord + Spawning (Foundation)

- Migration 030 (alle Schema-Changes)
- `types-v3.ts` neu, `types.ts`/`types-v2.ts` löschen
- `graph-engine.ts` zur einzigen Engine umbauen
- 5-Phasen-Wrapper löschen
- `agent-executor.ts`: Skill-Version-Resolution, Spawn-Mutation-Handling
- `tool-registry.ts`: `spawn_agent`, `message_user`, `message_agent`, `message_channel` als V3-Tools
- Lead-Coord-System-Role + System-Prompt seedet Migration
- Free-Form-Template als Smoke-Test-Pfad
- Setup-Wizard: Free-Form als Default
- **Acceptance**: Mission "Liste alle .ts-Dateien in features/swarm/" erfolgreich vom Lead-Coord ausgeführt, ggf. mit 1-2 spawned Workers

→ Merge → Prod-Deploy vor M2-Start

### M2 — Team Templates Library + Inputs + System-Seeds (UX-Sprung)

- Template-Library-UI (`features/swarm/components/team-library/`)
- Template-Detail-Drawer mit Mini-Graph-Vorschau
- Input-Form-Renderer mit allen Picker-Typen
- Template-Editor: Flow-Editor + Inputs-Tab
- Mission-Templating + Tool-Parameter-Injection (`input-resolver.ts`)
- System-Seeds für 4 weitere Templates (additive Inserts in 030)
- "Duplicate & customize"-Flow für System-Templates
- **Acceptance**: User wählt Customer-PDF-Team, füllt Customer + Date aus, Run liefert sinnvolles PDF

→ Merge → Prod-Deploy

### M3 — Scheduling + MCP + Operator-Console (Power-User-Features)

- **Scheduling**: `SwarmSchedules`-CRUD + UI, `/api/swarm/schedules/tick`, `swarm-scheduler.yml`, Token-Resolution, Concurrency-Schutz, Wizard Run-Mode-Schritt
- **MCP**: Admin-Page, Key-Vault-Integration, `mcp-bridge.ts`, Microsoft-Learn-Seed funktional, Role/Skill-Editor MCP-Tab
- **Operator-Console-V3**: Targeting-UI, User-as-Sender, `message_user`-Tool inkl. `urgency='question'`-Pause
- **Acceptance**: Schedule "Weekly BC News" mit Microsoft-Learn-MCP läuft alle 5min im Test-Setup; User schreibt während Run an Lead "verkürze auf 3 Punkte" und Lead reagiert

→ Merge → Prod-Deploy

### M4 — Skill Learning Loop (Smartness)

- `learning-capture.ts` Foundry-Vorschlags-Generator
- Capture-Hook am Run-Ende (asynchron)
- Approval-Inbox-Page `/swarm/skill-learnings`
- Diff-Renderer für Skill-Vorschläge
- "User-Korrektur als Vorschlag"-Trigger in Operator-Console
- Skill-Editor "History"-Tab mit Rollback
- Guardrails (Cooling-off, Duplicate-Detection, Confidence-Threshold, max-1-open-pro-Skill)
- **Acceptance**: Reviewer lehnt 2x dieselbe Sache ab → nach Run-Ende Vorschlag in Inbox → User akzeptiert → nächster Run nutzt v2 des Skills

→ Merge → Prod-Deploy

## 13. Aus dem Scope draußen (V4-Backlog)

- Output-Sinks für Schedules (Auto-GitHub-Issue, Teams-Message, Knowledge-Hub-Append)
- OAuth-Passthrough für MCPs
- Auto-Promote von Skill-Versions nach N Approvals
- Vector-Memory pro Skill (RAG-Style)
- MCP-Connection-Pool zwischen Runs
- Pinned-Template-Version pro Schedule
- Versions-Browser für Templates (analog Skills)
- App-Service-WebJob als Cron-Fallback bei < 5min Granularität

## 14. Offene Punkte für die Implementation-Plan-Phase

- Konkrete Foundry-Modell-IDs pro Use-Case (Lead-Coord-Reasoning vs. Worker-Code-Gen vs. Learning-Capture)
- Genauer Prompt-Wortlaut der 5 System-Templates (Mission-Templates, Lead-Description, per-Role-System-Prompts)
- UI-Mockups für Library-Cards und Detail-Drawer (im Plan-Schritt mit Visual Companion)
- Datei-für-Datei Diff-Plan für M1 (kreuzabhängige Engine-Änderungen, Reihenfolge der Edits)
- Konkrete `cron-parser`-Library-Wahl + Validierungs-UI
- Konkrete MCP-Client-Library-Wahl (`@modelcontextprotocol/sdk` vs. handgerollt)
