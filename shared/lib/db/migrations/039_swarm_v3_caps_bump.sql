-- =============================================
-- Migration 039 — Swarm V3 Caps Bump
-- =============================================
-- Stresstest-Ready: max_spawnable_agents 12→50, max_spawn_depth 3→5,
-- max_spawn_per_node 5→10 auf allen seeded System-Templates.
-- Idempotent via JSON_MODIFY.
-- =============================================

-- ── default_settings.max_spawnable_agents ───────
UPDATE SwarmTeamTemplates
   SET default_settings = JSON_MODIFY(
       default_settings,
       '$.max_spawnable_agents',
       50
   )
 WHERE created_by = 'system'
   AND JSON_VALUE(default_settings, '$.max_spawnable_agents') IS NOT NULL;
GO

-- ── flow_graph.nodes[lead_coordinator].config.max_spawn_depth ───
-- All current system templates have a single Lead-Coord node at index 0.
-- We only bump nodes whose type is 'lead_coordinator' (defense-in-depth so
-- worker-only templates don't accidentally inherit lead caps).
UPDATE SwarmTeamTemplates
   SET flow_graph = JSON_MODIFY(
       flow_graph,
       '$.nodes[0].config.max_spawn_depth',
       5
   )
 WHERE created_by = 'system'
   AND JSON_VALUE(flow_graph, '$.nodes[0].type') = 'lead_coordinator';
GO

-- ── flow_graph.nodes[lead_coordinator].config.max_spawn_per_node ───
UPDATE SwarmTeamTemplates
   SET flow_graph = JSON_MODIFY(
       flow_graph,
       '$.nodes[0].config.max_spawn_per_node',
       10
   )
 WHERE created_by = 'system'
   AND JSON_VALUE(flow_graph, '$.nodes[0].type') = 'lead_coordinator';
GO
