-- =============================================
-- Migration 038 — Seed: Marketing / Dev-Audit / Customer-PDF System Templates
-- =============================================
-- Adds three system-owned team templates that exercise the M2b-2 picker +
-- mission-templating path. Each template uses a single Lead-Coordinator node
-- (the Lead spawns sub-agents dynamically at runtime) plus a tailored
-- `input_schema` and `mission_template` (stored inside `default_settings`
-- JSON, no schema change).
--
-- Idempotent: each template is wrapped in its own IF NOT EXISTS guard.
-- =============================================

-- ── Shared: pre-resolve Lead-Coordinator role-id once per template ──
-- (Each block declares its own scoped variables so re-runs stay safe.)

-- =============================================
-- 1. Marketing-Team
-- =============================================
IF EXISTS (SELECT 1 FROM SwarmAgentRoles WHERE is_system = 1 AND name = 'Lead-Coordinator')
   AND NOT EXISTS (SELECT 1 FROM SwarmTeamTemplates WHERE name = 'Marketing-Team' AND created_by = 'system')
BEGIN
    DECLARE @leadRoleIdMkt NVARCHAR(36);
    SELECT @leadRoleIdMkt = LOWER(CONVERT(NVARCHAR(36), id))
      FROM SwarmAgentRoles
     WHERE is_system = 1 AND name = 'Lead-Coordinator';

    DECLARE @flowGraphMkt NVARCHAR(MAX) = N'{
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
    SET @flowGraphMkt = REPLACE(@flowGraphMkt, '__LEAD_ROLE_ID__', @leadRoleIdMkt);

    DECLARE @inputSchemaMkt NVARCHAR(MAX) = N'[
  {"key":"topic","type":"text","label":"Thema","required":true,"placeholder":"z.B. KI-Sicherheit für Mittelstand"},
  {"key":"audience","type":"text","label":"Zielgruppe","required":false,"placeholder":"Mittelstand-IT-Leiter"},
  {"key":"format","type":"enum","label":"Format","required":false,
   "options":[
     {"value":"Blog-Artikel","label":"Blog-Artikel"},
     {"value":"LinkedIn-Post","label":"LinkedIn-Post"},
     {"value":"Whitepaper","label":"Whitepaper"}
   ],"default":"Blog-Artikel"}
]';

    DECLARE @defaultSettingsMkt NVARCHAR(MAX) = N'{
  "effort_level":"standard",
  "max_spawnable_agents":8,
  "max_iterations":4,
  "mission_template":"Erstelle einen {{format | default:''Blog-Artikel''}} zum Thema {{topic}} für die Zielgruppe {{audience | default:''Mittelstand-IT''}}."
}';

    INSERT INTO SwarmTeamTemplates (
        user_id, name, description, flow_graph, default_settings,
        is_published, created_by, icon_emoji, category,
        input_schema, mcp_connection_ids, template_version
    )
    VALUES (
        'system',
        'Marketing-Team',
        'Erstellt Marketing-Content (Blog-Artikel, LinkedIn-Post, Whitepaper) zu einem Thema deiner Wahl. Lead-Coordinator spawnt Research-, Schreib- und Review-Agents nach Bedarf.',
        @flowGraphMkt,
        @defaultSettingsMkt,
        1,
        'system',
        N'📣',
        'Marketing',
        @inputSchemaMkt,
        N'[]',
        1
    );
END
GO

-- =============================================
-- 2. Development-Audit-Team
-- =============================================
IF EXISTS (SELECT 1 FROM SwarmAgentRoles WHERE is_system = 1 AND name = 'Lead-Coordinator')
   AND NOT EXISTS (SELECT 1 FROM SwarmTeamTemplates WHERE name = 'Development-Audit-Team' AND created_by = 'system')
BEGIN
    DECLARE @leadRoleIdDev NVARCHAR(36);
    SELECT @leadRoleIdDev = LOWER(CONVERT(NVARCHAR(36), id))
      FROM SwarmAgentRoles
     WHERE is_system = 1 AND name = 'Lead-Coordinator';

    DECLARE @flowGraphDev NVARCHAR(MAX) = N'{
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
    SET @flowGraphDev = REPLACE(@flowGraphDev, '__LEAD_ROLE_ID__', @leadRoleIdDev);

    DECLARE @inputSchemaDev NVARCHAR(MAX) = N'[
  {"key":"repo","type":"github_repo_picker","label":"GitHub-Repo","required":true},
  {"key":"since_date","type":"date","label":"Seit Datum","required":false}
]';

    DECLARE @defaultSettingsDev NVARCHAR(MAX) = N'{
  "effort_level":"thorough",
  "max_spawnable_agents":8,
  "max_iterations":4,
  "mission_template":"Audite das Repository {{repo.fullName}} (Branch {{repo.defaultBranch}}) auf Code-Quality, Security und Dependency-Risiken seit {{since_date | default:''30 Tagen''}}."
}';

    INSERT INTO SwarmTeamTemplates (
        user_id, name, description, flow_graph, default_settings,
        is_published, created_by, icon_emoji, category,
        input_schema, mcp_connection_ids, template_version
    )
    VALUES (
        'system',
        'Development-Audit-Team',
        'Auditiert ein GitHub-Repository auf Code-Quality, Security und Dependency-Risiken. Lead-Coordinator spawnt spezialisierte Sub-Agents (Static-Analysis, Dependency-Check, Security-Scanner).',
        @flowGraphDev,
        @defaultSettingsDev,
        1,
        'system',
        N'🔍',
        'Development',
        @inputSchemaDev,
        N'[]',
        1
    );
END
GO

-- =============================================
-- 3. Customer-PDF-Team
-- =============================================
IF EXISTS (SELECT 1 FROM SwarmAgentRoles WHERE is_system = 1 AND name = 'Lead-Coordinator')
   AND NOT EXISTS (SELECT 1 FROM SwarmTeamTemplates WHERE name = 'Customer-PDF-Team' AND created_by = 'system')
BEGIN
    DECLARE @leadRoleIdCus NVARCHAR(36);
    SELECT @leadRoleIdCus = LOWER(CONVERT(NVARCHAR(36), id))
      FROM SwarmAgentRoles
     WHERE is_system = 1 AND name = 'Lead-Coordinator';

    DECLARE @flowGraphCus NVARCHAR(MAX) = N'{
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
    SET @flowGraphCus = REPLACE(@flowGraphCus, '__LEAD_ROLE_ID__', @leadRoleIdCus);

    DECLARE @inputSchemaCus NVARCHAR(MAX) = N'[
  {"key":"customer","type":"customer_picker","label":"Kunde","required":true},
  {"key":"topic","type":"text","label":"Schwerpunkt-Thema","required":true,"placeholder":"z.B. Cloud-Migration"},
  {"key":"since_date","type":"date","label":"Seit Datum","required":false}
]';

    DECLARE @defaultSettingsCus NVARCHAR(MAX) = N'{
  "effort_level":"standard",
  "max_spawnable_agents":8,
  "max_iterations":4,
  "mission_template":"Recherchiere und schreibe ein PDF-Dossier zu {{customer.name}}: Geschäftsmodell, IT-Landschaft, aktuelle Themen ({{topic}}). Berücksichtige Ereignisse seit {{since_date | default:''30 Tagen''}}."
}';

    INSERT INTO SwarmTeamTemplates (
        user_id, name, description, flow_graph, default_settings,
        is_published, created_by, icon_emoji, category,
        input_schema, mcp_connection_ids, template_version
    )
    VALUES (
        'system',
        'Customer-PDF-Team',
        'Erstellt ein PDF-Dossier zu einem Kunden inkl. Geschäftsmodell, IT-Landschaft und aktuellem Schwerpunkt-Thema. Lead-Coordinator orchestriert Web-Research, Knowledge-Base-Lookups und PDF-Generation.',
        @flowGraphCus,
        @defaultSettingsCus,
        1,
        'system',
        N'📄',
        'Research',
        @inputSchemaCus,
        N'[]',
        1
    );
END
GO
