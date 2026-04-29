-- =============================================
-- Migration 034 — Swarm V3 LLM-Token-Kosten
-- =============================================
-- Bisher tracked SwarmWorkspaces nur ACI-Code-Execution-Kosten in
-- total_execution_cost_eur. V3-Runs verbrauchen dominant Foundry-LLM-Tokens.
-- Neue Spalte total_llm_cost_eur sammelt die Token-Kosten pro Run.
-- =============================================

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
     WHERE object_id = OBJECT_ID('SwarmWorkspaces')
       AND name = 'total_llm_cost_eur'
)
BEGIN
    ALTER TABLE SwarmWorkspaces ADD total_llm_cost_eur DECIMAL(10,4) DEFAULT 0;
END
GO
