# Swarm V3 M3b-2 — MCP Admin-UI + Role/Skill MCP-Tabs

**Goal:** Admins können MCP-Connections in einer eigenen Page (`/admin/mcp-servers`) anlegen/editieren/löschen + per "Test connection" verifizieren. Roles + Skills bekommen jeweils ein "MCPs"-Tab im Editor wo Multi-Select über alle aktivierten Connections gemacht werden kann (Backend speichert `mcp_connection_ids` / `additional_mcp_ids` JSON-Array).

**Architecture:**
- Admin-API existiert seit M3b-1 (`/api/swarm/mcp-connections/{,[id],[id]/test}`).
- Page `/admin/mcp-servers` mirrors the existing `/admin/tile-ai-settings`-Pattern: client component mit `usePageTitle`, Admin-Check via `requireTileAccess('admin')` (oder so), List + Edit-Drawer.
- Role-Editor: bestehender `role-editor.tsx` bekommt einen neuen Tab "MCPs" (oder eine Sektion am Ende). Multi-Select-Combobox über alle `is_enabled=1` Connections. Schreibt `mcp_connection_ids: string[]` ins existing Update-Payload.
- Skill-Editor: gleicher Pattern für `additional_mcp_ids`.

**Out of scope (V4):**
- OAuth-Konfigurationen
- Stdio-Container-Management

---

## File Structure

**Created:**
- `app/[locale]/admin/mcp-servers/page.tsx` — Liste + Inline-Edit-Drawer + "Add"-Button + "Test connection"-Button pro Card
- `features/swarm/components/role-management/mcp-multi-select.tsx` — generic combobox (kann auch von Skill-Editor genutzt werden)

**Modified:**
- `features/swarm/components/role-management/role-editor.tsx` — neue "MCPs"-Sektion ähnlich wie tools/skills
- `features/swarm/components/skill-management/skill-editor.tsx` — neue "Zusätzliche MCPs"-Sektion

---

## Task 1: McpMultiSelect Component

- [ ] `features/swarm/components/role-management/mcp-multi-select.tsx`
- [ ] Props: `{ value: string[]; onChange: (next: string[]) => void; }`
- [ ] On mount: fetch `/api/swarm/mcp-connections` → filter `is_enabled === true`
- [ ] Pill-Style-Multi-Select: jede Connection als clickable badge; ausgewählte sind cyan, nicht-ausgewählte slate. Click toggled.
- [ ] Empty state: "Keine MCP-Connections konfiguriert. Anlegen unter /admin/mcp-servers"
- [ ] Loading state: 3 skeleton-pills
- [ ] Commit: `feat(swarm-v3): McpMultiSelect generic combobox`

## Task 2: Admin-Page `/admin/mcp-servers`

- [ ] `app/[locale]/admin/mcp-servers/page.tsx`. Mirror tile-ai-settings structure.
- [ ] Auth-Check: fetch `/api/swarm/mcp-connections` — if 401/403 → "Zugriff verweigert" empty state
- [ ] List view: cards für jede Connection, zeigt name + transport + auth_type + endpoint/command + emoji + isEnabled-toggle
- [ ] Per Card: "Test"-Button → POST `/{id}/test`, zeigt result inline (success: green checkmark + "X tools loaded", fail: red error message). "Edit" + "Delete"-Buttons
- [ ] "Neue Connection"-Button oben rechts
- [ ] Inline-Edit-Drawer (right-side):
  - name (text, required)
  - description (textarea)
  - transport (radio: http/sse/stdio)
  - endpoint (text, shown when transport=http/sse)
  - command (text, shown when transport=stdio, e.g. `npx -y @modelcontextprotocol/server-github`)
  - auth_type (select: none/bearer/api_key/github_app)
  - auth_secret_ref (text, shown when auth_type ∈ bearer/api_key, hint: "Format: kv-rsm-solution-nexus/<secret-name>")
  - icon_emoji (text, single char)
  - is_enabled (toggle)
- [ ] Save: POST oder PATCH je nach create/edit
- [ ] Delete: confirm dialog → DELETE
- [ ] Commit: `feat(swarm-v3): /admin/mcp-servers admin page`

## Task 3: Role-Editor MCP-Section

- [ ] `features/swarm/components/role-management/role-editor.tsx` — find die existing tools/skills/permissions Sektion. Neue Section "MCPs" nach Tools.
- [ ] Use `<McpMultiSelect value={role.mcp_connection_ids ?? []} onChange={mcpIds => updateField('mcp_connection_ids', mcpIds)} />`
- [ ] Helper-Text: "Welche MCP-Server soll diese Rolle nutzen können? Tools werden mit dem Connection-Namen-Prefix verfügbar (z.B. `github.list_issues`)."
- [ ] Commit: `feat(swarm-v3): role-editor MCP-multi-select section`

## Task 4: Skill-Editor MCP-Section

- [ ] `features/swarm/components/skill-management/skill-editor.tsx` — analogous, field `additional_mcp_ids`. Helper-Text: "Diese MCPs werden zur Verfügung gestellt sobald diese Skill aktiv ist (additiv zu den Role-MCPs)."
- [ ] Commit: `feat(swarm-v3): skill-editor additional-MCP section`

## Task 5: Build + push (controller deploys)

- [ ] `npm run build` → TS green
- [ ] Final report
