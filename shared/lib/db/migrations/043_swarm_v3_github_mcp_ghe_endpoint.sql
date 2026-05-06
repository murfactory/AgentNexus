-- =============================================
-- Migration 043 — Swarm V3 GitHub-MCP-Endpoint auf GHE-Cloud-URL umstellen
-- =============================================
-- M3b-1 hatte den GitHub-MCP-Endpoint auf api.githubcopilot.com/mcp/ geseeded
-- (das ist GitHub-Cloud-only). Wir leben in einem GHE-Cloud-with-Data-
-- Residency-Tenant (rsm-es-microsoft.ghe.com), der einen eigenen MCP-Endpoint
-- bereitstellt: https://copilot-api.rsm-es-microsoft.ghe.com/mcp.
--
-- Idempotent. Schadet nicht wenn die URL schon korrekt ist.
-- =============================================

UPDATE SwarmMcpConnections
   SET endpoint = 'https://copilot-api.rsm-es-microsoft.ghe.com/mcp'
 WHERE name = 'github'
   AND is_system = 1
   AND endpoint = 'https://api.githubcopilot.com/mcp/';
GO
