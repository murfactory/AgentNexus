-- =============================================
-- Migration 032 — Swarm V3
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

-- ── Rename: SwarmFlowTemplates → SwarmTeamTemplates ─
IF EXISTS (SELECT 1 FROM sys.objects WHERE name = 'SwarmFlowTemplates' AND type = 'U')
   AND NOT EXISTS (SELECT 1 FROM sys.objects WHERE name = 'SwarmTeamTemplates' AND type = 'U')
BEGIN
    EXEC sp_rename 'SwarmFlowTemplates', 'SwarmTeamTemplates';
END
GO

-- ── Rename: SwarmWorkspaces.flow_template_id → template_id ─
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'flow_template_id')
   AND NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'template_id')
BEGIN
    EXEC sp_rename 'SwarmWorkspaces.flow_template_id', 'template_id', 'COLUMN';
END
GO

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

-- ── SwarmMessages: User-as-Sender + Targeting ──
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmMessages') AND name = 'from_user_id')
    ALTER TABLE SwarmMessages ADD from_user_id NVARCHAR(255) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmMessages') AND name = 'target_type')
    ALTER TABLE SwarmMessages ADD target_type NVARCHAR(20) DEFAULT 'channel';
GO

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

-- ── SwarmAgentRoles: mcp_connection_ids ────────
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgentRoles') AND name = 'mcp_connection_ids')
    ALTER TABLE SwarmAgentRoles ADD mcp_connection_ids NVARCHAR(MAX) NULL;
GO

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

-- ── Seed: Free-Form Template ───────────────────
IF EXISTS (SELECT 1 FROM SwarmAgentRoles WHERE is_system = 1 AND name = 'Lead-Coordinator')
   AND NOT EXISTS (SELECT 1 FROM SwarmTeamTemplates WHERE name = 'Free-Form' AND created_by = 'system')
BEGIN
    DECLARE @leadRoleId NVARCHAR(36);
    SELECT @leadRoleId = LOWER(CONVERT(NVARCHAR(36), id))
      FROM SwarmAgentRoles
     WHERE is_system = 1 AND name = 'Lead-Coordinator';

    DECLARE @flowGraph NVARCHAR(MAX) = N'{
  "nodes": [
    {
      "id": "lead",
      "type": "lead_coordinator",
      "role_id": "__LEAD_ROLE_ID__",
      "skill_ids": [],
      "label": "Lead-Coordinator",
      "config": {
        "can_spawn_agents": true,
        "can_spawn_coordinators": true,
        "allowed_spawn_role_ids": ["*"],
        "max_spawn_depth": 3,
        "max_spawn_per_node": 5,
        "can_create_channels": true,
        "can_message_user": true
      },
      "position": { "x": 200, "y": 200 }
    }
  ],
  "edges": []
}';

    SET @flowGraph = REPLACE(@flowGraph, '__LEAD_ROLE_ID__', @leadRoleId);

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
