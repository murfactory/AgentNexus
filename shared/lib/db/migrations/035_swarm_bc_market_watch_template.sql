-- =============================================
-- Migration 035 — Seed: BC-Market-Watch System Template
-- =============================================
-- Adds a system-owned team template that exercises the M2b-1 input-form path:
-- single Lead-Coordinator node + 3-field input_schema (topic / time_window /
-- mission_text). Idempotent — re-runs are no-ops.
-- =============================================

IF EXISTS (SELECT 1 FROM SwarmAgentRoles WHERE is_system = 1 AND name = 'Lead-Coordinator')
   AND NOT EXISTS (SELECT 1 FROM SwarmTeamTemplates WHERE name = 'BC-Market-Watch' AND created_by = 'system')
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

    DECLARE @inputSchema NVARCHAR(MAX) = N'[
  {"key":"topic","type":"text","label":"Thema","required":true,"placeholder":"z.B. Microsoft Dynamics 365 Business Central"},
  {"key":"time_window","type":"enum","label":"Zeitraum","required":true,
   "options":[
     {"value":"7d","label":"Letzte 7 Tage"},
     {"value":"30d","label":"Letzte 30 Tage"},
     {"value":"90d","label":"Letzte 90 Tage"}
   ],"default":"30d"},
  {"key":"mission_text","type":"long_string","label":"Zusätzliche Mission-Hinweise","required":false,"placeholder":"Was soll besonders beachtet werden?"}
]';

    INSERT INTO SwarmTeamTemplates (
        user_id, name, description, flow_graph, default_settings,
        is_published, created_by, icon_emoji, category,
        input_schema, mcp_connection_ids, template_version
    )
    VALUES (
        'system',
        'BC-Market-Watch',
        'Recherchiert aktuelle Markt- und News-Entwicklungen zu einem von dir gewählten Thema (z.B. Microsoft Dynamics 365 Business Central) im gewünschten Zeitraum. Lead-Coordinator spawnt Research-Agents nach Bedarf.',
        @flowGraph,
        N'{"effort_level":"standard","max_spawnable_agents":8,"max_iterations":4}',
        1,
        'system',
        N'📈',
        'Research',
        @inputSchema,
        N'[]',
        1
    );
END
GO
