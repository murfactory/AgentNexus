# Swarm V3 M3b-1 — MCP-Bridge (Backend + Engine-Integration + 2 Seeds)

**Goal:** Swarm-Agents bekommen Tools von externen MCP-Servern. Roles können MCP-Connection-IDs zugeordnet bekommen; beim Agent-Build werden die MCP-Tools mit Prefix gemounted. Erste 2 System-Seeds: GitHub-MCP (für App-Erstellung+Push) und Microsoft-Learn-MCP (für BC-Doku-Lookup).

**Architecture:**
- DB-Tabelle `SwarmMcpConnections` existiert seit Migration 032 (id, name, transport, endpoint, command, auth_type, auth_secret_ref, is_enabled, is_system).
- `auth_secret_ref` ist ein Pointer ins Azure Key Vault `kv-rsm-solution-nexus`. Format: `kv-rsm-solution-nexus/<secret-name>` (z.B. `kv-rsm-solution-nexus/github-mcp-token`). Resolver fetcht zur Connect-Zeit via `@azure/keyvault-secrets` mit `DefaultAzureCredential` (= App-Service Managed Identity auf Prod, `az login`-User lokal).
- `mcp-bridge.ts` nutzt **Vercel AI SDK v6** `experimental_createMCPClient()` für die Connection (das wraps `@modelcontextprotocol/sdk`). Pro Run: Lazy connection-pool keyed on connection-id. Per-Tool-Call-Timeout 30s. Connection-Failure beim Build → Tool wird übersprungen, Warning-Message in den Operator-Log.
- Engine-V3-Hook: `buildToolsForAgent` (in `tool-registry.ts`) lädt zusätzlich zu den Built-In-Tools die MCP-Tools die der Role zugeordnet sind. Tool-Names werden geprefixed mit dem Connection-Namen-slug, z.B. `github.create_repository`, `mslearn.search_docs`.

**Tech:**
- `@modelcontextprotocol/sdk@^1.29.0` (schon installed)
- `ai@^6.0.12` (Vercel AI SDK, hat experimental_createMCPClient)
- `@azure/identity@^4.13.1` (schon installed)
- Neu installieren: `@azure/keyvault-secrets`

**Out of scope (M3b-2/3):**
- Admin-Page `/admin/mcp-servers` mit CRUD + Test-Connection-Button → M3b-2
- Role-Editor MCP-Multi-Select-Tab + Skill-Editor MCP-Tab → M3b-2
- OAuth-Passthrough für MCPs (heute nur Bearer/API-Key/None) → M3b-3 / V4
- Connection-Pool zwischen Runs (heute pro-Run) → V4

---

## File Structure

**Created:**
- `features/swarm/lib/mcp-bridge.ts` — `connectMcp(connection)` returnt einen Disposable mit `tools` (record). Internal: secret-fetch via Key Vault, Vercel AI SDK MCP-Client.
- `shared/lib/azure/key-vault.ts` — Singleton `getKeyVaultSecret(secretName)` mit Cache (TTL 5min). Nutzt `DefaultAzureCredential` + `SecretClient`.
- `app/api/swarm/mcp-connections/route.ts` — Admin-only GET (list) + POST (create).
- `app/api/swarm/mcp-connections/[id]/route.ts` — Admin-only PATCH + DELETE.
- `app/api/swarm/mcp-connections/[id]/test/route.ts` — Admin-only POST: connect + tools/list + disconnect, returnt `{ok, toolCount, tools: [...names], error?}`.
- `shared/lib/db/migrations/040_swarm_v3_mcp_seeds.sql` — Idempotente INSERTs für 2 System-Connections (GitHub, MS-Learn). Plus Update auf Lead-Coordinator-Role: `mcp_connection_ids` enthält beide IDs (so kann jeder Free-Form-Run sie out-of-the-box nutzen).

**Modified:**
- `features/swarm/lib/types-v3.ts` — `McpConnection` interface (mapped DB-row).
- `shared/lib/db/swarm-v3-client.ts` (oder swarm-v2-client.ts) — `mapMcpConnection`, `listMcpConnections`, `getMcpConnection`, `createMcpConnection`, `updateMcpConnection`, `deleteMcpConnection`, `getMcpConnectionsForRole(roleId)`.
- `features/swarm/lib/tool-registry.ts` (oder agent-executor.ts wo `buildToolsForAgent` lebt) — vor return: lade MCP-Connections für die Role, connect + merge tools mit Prefix.

---

## Task 1: Key Vault helper

- [ ] `npm install @azure/keyvault-secrets`
- [ ] `shared/lib/azure/key-vault.ts`:
  ```typescript
  import { DefaultAzureCredential } from '@azure/identity';
  import { SecretClient } from '@azure/keyvault-secrets';

  const VAULT_URL = process.env.AZURE_KEY_VAULT_URL ?? 'https://kv-rsm-solution-nexus.vault.azure.net/';
  const cache = new Map<string, { value: string; expiresAt: number }>();
  const TTL_MS = 5 * 60 * 1000;

  let _client: SecretClient | null = null;
  function client(): SecretClient {
      if (!_client) _client = new SecretClient(VAULT_URL, new DefaultAzureCredential());
      return _client;
  }

  export async function getKeyVaultSecret(name: string): Promise<string> {
      const now = Date.now();
      const hit = cache.get(name);
      if (hit && hit.expiresAt > now) return hit.value;
      const secret = await client().getSecret(name);
      const value = secret.value ?? '';
      cache.set(name, { value, expiresAt: now + TTL_MS });
      return value;
  }
  ```
- [ ] Resolver für `auth_secret_ref` (z.B. `kv-rsm-solution-nexus/github-mcp-token`): split on `/`, last element is secret-name. Vault-name in der ref muss mit `VAULT_URL` matchen — wenn nicht, throw clear error.
- [ ] Add `AZURE_KEY_VAULT_URL=https://kv-rsm-solution-nexus.vault.azure.net/` to App-Service env-vars (controller does this after merge).
- [ ] Commit: `feat(azure): key-vault secret helper mit cache`

## Task 2: McpConnection type + DB-Helpers

- [ ] `types-v3.ts`: 
  ```typescript
  export interface McpConnection {
      id: string;
      name: string;
      description: string | null;
      transport: McpTransport;  // 'http' | 'sse' | 'stdio'
      endpoint: string | null;   // for http/sse
      command: string | null;    // for stdio (e.g. "npx -y @modelcontextprotocol/server-github")
      authType: McpAuthType;     // 'none' | 'bearer' | 'api_key'
      authSecretRef: string | null;
      iconEmoji: string | null;
      isEnabled: boolean;
      isSystem: boolean;
      createdAt: string;
      updatedAt: string;
  }
  ```
- [ ] `swarm-v3-client.ts`: 6 helpers + mapper. `getMcpConnectionsForRole(roleId)` joint via `SwarmAgentRoles.mcp_connection_ids` JSON-array → `WHERE id IN (...)` clause.
- [ ] Commit: `feat(swarm-v3): McpConnection type + DB-helpers`

## Task 3: mcp-bridge.ts

- [ ] `features/swarm/lib/mcp-bridge.ts`:
  ```typescript
  import { experimental_createMCPClient as createMCPClient } from 'ai';
  import { Experimental_StdioMCPTransport as StdioTransport } from 'ai/mcp-stdio';
  import type { ToolSet } from 'ai';
  import { getKeyVaultSecret } from '@/shared/lib/azure/key-vault';
  import type { McpConnection } from './types-v3';

  export interface ConnectedMcp {
      connection: McpConnection;
      tools: ToolSet;
      close: () => Promise<void>;
  }

  /** Resolve `kv-rsm-solution-nexus/<secret-name>` → secret value. */
  async function resolveSecret(ref: string): Promise<string> {
      const parts = ref.split('/');
      const secretName = parts[parts.length - 1];
      return getKeyVaultSecret(secretName);
  }

  function slugify(name: string): string {
      return name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  }

  /** Connect to one MCP server, load tools, return disposable handle. */
  export async function connectMcp(conn: McpConnection): Promise<ConnectedMcp> {
      const headers: Record<string, string> = {};
      if (conn.authType === 'bearer' && conn.authSecretRef) {
          headers.Authorization = `Bearer ${await resolveSecret(conn.authSecretRef)}`;
      } else if (conn.authType === 'api_key' && conn.authSecretRef) {
          headers['X-API-Key'] = await resolveSecret(conn.authSecretRef);
      }

      let client;
      if (conn.transport === 'stdio') {
          if (!conn.command) throw new Error(`MCP "${conn.name}": stdio transport requires command.`);
          const [cmd, ...args] = conn.command.split(/\s+/);
          client = await createMCPClient({ transport: new StdioTransport({ command: cmd, args }) });
      } else {
          if (!conn.endpoint) throw new Error(`MCP "${conn.name}": ${conn.transport} requires endpoint.`);
          client = await createMCPClient({
              transport: { type: conn.transport, url: conn.endpoint, headers },
          });
      }

      const rawTools = await client.tools();
      // Prefix tool-names with `${slug(connection.name)}.` so they don't collide
      // with built-in tools or other MCP servers.
      const prefix = slugify(conn.name);
      const tools: ToolSet = {};
      for (const [name, tool] of Object.entries(rawTools)) {
          tools[`${prefix}.${name}`] = tool as ToolSet[string];
      }

      return { connection: conn, tools, close: async () => { await client.close(); } };
  }

  /** Best-effort connect + tool-list. Used by the admin "Test connection" button. */
  export async function probeMcp(conn: McpConnection): Promise<{ ok: boolean; toolNames: string[]; error?: string }> {
      try {
          const handle = await connectMcp(conn);
          const toolNames = Object.keys(handle.tools);
          await handle.close();
          return { ok: true, toolNames };
      } catch (err) {
          return { ok: false, toolNames: [], error: err instanceof Error ? err.message : String(err) };
      }
  }
  ```
- [ ] **CRITICAL VERIFICATION**: Vercel AI SDK v6's MCP-API may have moved/renamed since the version we're on. Check `node_modules/ai/dist/*.d.ts` for the exact export names. If `experimental_createMCPClient` was renamed/promoted (e.g. `createMCPClient`), use the current name. If `Experimental_StdioMCPTransport` is in a different submodule path, fix the import. Document the exact import paths in a comment.
- [ ] Commit: `feat(swarm-v3): mcp-bridge — connect + tool-loading mit prefix`

## Task 4: Engine-Integration

- [ ] Find where agent-tools are assembled per agent. Likely `features/swarm/lib/tool-registry.ts` exports a function like `buildToolsForAgent(ctx, agent, role, node)` (already imported by `agent-executor.ts:112`).
- [ ] After the existing built-in tools assembly, add:
  ```typescript
  // M3b-1: load MCP tools for this role's enabled connections.
  const mcpIds = (role as { mcp_connection_ids?: string[] }).mcp_connection_ids ?? [];
  if (mcpIds.length > 0) {
      const conns = await getMcpConnectionsByIds(mcpIds.filter(id => id));
      const enabledConns = conns.filter(c => c.isEnabled);
      const handles = await Promise.allSettled(enabledConns.map(connectMcp));
      for (const settled of handles) {
          if (settled.status === 'fulfilled') {
              Object.assign(tools, settled.value.tools);
              // Note: we leak the connection until the run ends. Acceptable for
              // M3b-1 — connection-pool-per-run is V4 polish.
          } else {
              console.warn('[mcp-bridge] connect failed:', settled.reason);
              // Optional: addSwarmMessageV2(swarmId, agent.id, null, 'warn',
              //   `MCP-Connection failed: ${settled.reason}`);
          }
      }
  }
  ```
- [ ] Add `getMcpConnectionsByIds(ids: string[])` helper if not in Task 2.
- [ ] Same path for skills (`role.mcp_connection_ids` AND `skill.additional_mcp_ids` — additive merge, dedupe by id).
- [ ] Commit: `feat(swarm-v3): engine mountet MCP-tools für role+skill connections`

## Task 5: Admin-API CRUD

- [ ] `app/api/swarm/mcp-connections/route.ts` — GET (list, admin only), POST (create, admin only).
- [ ] `app/api/swarm/mcp-connections/[id]/route.ts` — PATCH + DELETE, admin only.
- [ ] `app/api/swarm/mcp-connections/[id]/test/route.ts` — POST: load conn from DB, call `probeMcp(conn)`, return result.
- [ ] Admin-check: re-use existing pattern from `/admin/tile-ai-settings` API. Likely `requireAdmin()` or check `session.user.role === 'admin'`.
- [ ] Commit: `feat(swarm-v3): /api/swarm/mcp-connections CRUD + test-connection`

## Task 6: Migration 040 — 2 system seeds

- [ ] `shared/lib/db/migrations/040_swarm_v3_mcp_seeds.sql`. Each seed in its own `IF NOT EXISTS`-guard.

- [ ] **Microsoft-Learn-MCP** (öffentlich, keine Auth):
  ```sql
  IF NOT EXISTS (SELECT 1 FROM SwarmMcpConnections WHERE name = 'mslearn')
  BEGIN
      INSERT INTO SwarmMcpConnections (name, description, transport, endpoint, auth_type, icon_emoji, is_enabled, is_system)
      VALUES ('mslearn',
              'Microsoft Learn MCP — Live-Lookup von BC/Azure/M365-Docs.',
              'http',
              'https://learn.microsoft.com/api/mcp',
              'none',
              N'📚',
              1,
              1);
  END
  ```

- [ ] **GitHub-MCP** (Auth via PAT):
  ```sql
  IF NOT EXISTS (SELECT 1 FROM SwarmMcpConnections WHERE name = 'github')
  BEGIN
      INSERT INTO SwarmMcpConnections (name, description, transport, endpoint, auth_type, auth_secret_ref, icon_emoji, is_enabled, is_system)
      VALUES ('github',
              'GitHub MCP — Repos lesen, Issues/PRs/Files anlegen+pushen, Workflows triggern.',
              'http',
              'https://api.githubcopilot.com/mcp/',
              'bearer',
              'kv-rsm-solution-nexus/github-mcp-token',
              N'🐙',
              1,
              1);
  END
  ```

- [ ] Update Lead-Coordinator-Role to opt-in to both MCPs out-of-the-box:
  ```sql
  UPDATE SwarmAgentRoles
     SET mcp_connection_ids = JSON_QUERY((
             SELECT id FROM SwarmMcpConnections WHERE name IN ('mslearn', 'github') FOR JSON AUTO
         ))
   WHERE is_system = 1 AND name = 'Lead-Coordinator';
  ```
  (If JSON_QUERY-Subselect doesn't work cleanly, fall back to: load IDs in TS-script and execute the UPDATE separately.)

- [ ] Commit: `feat(swarm-v3): seed GitHub + Microsoft-Learn MCP-connections (Migration 040)`

## Task 7: Build, push, PR (controller will deploy + migrate + set Key Vault secret)

- [ ] `npm run build` (TypeScript phase green; ignore "Collecting page data" env-errors)
- [ ] Final report.

**Operator-Setup nach Merge (controller writes in PR description):**
1. **Azure Key Vault Secret setzen:**
   ```bash
   az keyvault secret set --vault-name kv-rsm-solution-nexus --name github-mcp-token --value <PAT>
   ```
   (PAT braucht Scopes: `repo`, `workflow`, `read:org`. User generiert via https://github.com/settings/tokens.)

2. **App-Service Managed Identity Berechtigung im Key Vault**:
   ```bash
   APP_PRINCIPAL=$(az webapp identity show --name rsm-nxs-prd-8r2 --resource-group rsm-solution-nexus --query principalId -o tsv)
   az keyvault set-policy --name kv-rsm-solution-nexus --object-id $APP_PRINCIPAL --secret-permissions get list
   ```
   (Falls Managed Identity nicht aktiv: `az webapp identity assign --name rsm-nxs-prd-8r2 --resource-group rsm-solution-nexus`.)

3. **AZURE_KEY_VAULT_URL** als App-Service env-var:
   ```bash
   az webapp config appsettings set --name rsm-nxs-prd-8r2 --resource-group rsm-solution-nexus --settings AZURE_KEY_VAULT_URL=https://kv-rsm-solution-nexus.vault.azure.net/
   ```

4. **Migration 040 fahren** via `/api/migrate`.

5. **Smoketest**: Free-Form-Run starten mit Mission "Liste mir die letzten 5 Issues im Repo RSM-Solution-Nexus auf." → Lead-Coord sollte das `github.list_issues`-Tool finden und nutzen.
