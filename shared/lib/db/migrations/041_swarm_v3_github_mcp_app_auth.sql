-- =============================================
-- Migration 041 — Swarm V3 GitHub MCP auf GitHub-App-Auth umstellen
-- =============================================
-- M3b-1 hatte 'bearer' + auth_secret_ref auf einen einzelnen PAT-Secret seeded.
-- Jetzt: GitHub-App-Auth (sauberer, rotation-friendly). Bridge liest die 3
-- Secrets per Konvention (github-mcp-app-id / install-id / private-key) aus
-- dem Key Vault, signiert JWT, holt 60-min-Installation-Token.
-- Idempotent.
-- =============================================

UPDATE SwarmMcpConnections
   SET auth_type       = 'github_app',
       auth_secret_ref = NULL
 WHERE name = 'github'
   AND is_system = 1;
GO
