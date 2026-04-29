# Swarm V3 M2a — Team-Templates Library (DB-driven)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the hardcoded Free-Form-only template picker with a DB-driven Team-Templates Library. Users see a System-Tab + Custom-Tab card grid, can click a card for details, and launch the swarm directly with the chosen template (no inputs form yet — M2b).

**Architecture:** No new migration. The `SwarmTeamTemplates` table already exists (Migration 032) with `input_schema`/`category`/`icon_emoji`/`mcp_connection_ids`/`template_version`/`parent_template_id` columns. Migration 032 also seeds the Free-Form-Template (`is_system=1` semantics — see Trap below). M2a is a pure UI/API slice on top: extend the existing `GET /api/swarm/templates` endpoint with a `scope` filter, expose `getTeamTemplates()` helper, build a `TeamLibrary` card-grid + detail drawer, and wire it into the existing `TemplatePickerModal` so the entry point and routing in `app/[locale]/swarm/page.tsx` stay unchanged.

**Tech Stack:** Next.js 15 App Router, TypeScript, Tailwind v4 (inline-style fallback for new markdown surfaces — see `markdown-renderer.tsx`), Azure SQL via `mssql`, ReactFlow (already installed for `flow-editor`) for read-only mini-graph preview.

**Out of scope (later milestones):**
- Inputs-Form-Renderer + typed pickers → M2b
- 4 additional system templates (Marketing/Dev-Audit/Customer-PDF/BC-Market-Watch) → M2b
- `input_binding` for Tool-Param-Injection → M2c
- V1+V2 type-file deletion → M2d

**Trap reminder:** "is_system" is encoded today by `user_id IS NULL` in `SwarmTeamTemplates` (Migration 032 seeds Free-Form with `user_id=NULL`). There is no separate `is_system` column. Treat `user_id IS NULL` as the canonical system-template signal until/unless a future migration adds an explicit column.

---

## File Structure

**Modified:**
- `app/api/swarm/templates/route.ts` — Extend `GET` with `?scope=system|user|all` query param. Default `all`.
- `shared/lib/db/swarm-v2-client.ts` — Add `getTeamTemplates({ scope, userId })`. Existing `getFlowTemplates(userId?)` stays for backwards-compat (no callers yet break).
- `features/swarm/components/template-picker-modal.tsx` — Replace single hardcoded Free-Form button with `<TeamLibrary />` component. Keep "Blank Canvas" option (= existing `onStartBlank()` callback).
- `features/swarm/components/workspace-list.tsx` — Rename `onPickPreset(presetId: FlowPresetId)` callback prop semantics: pass the real DB template id (string UUID) instead. `null` continues to mean "Free-Form/Blank".
- `app/[locale]/swarm/page.tsx` — Adjust the `handlePickPreset(presetId)` handler: if a real template id is passed, launch the swarm directly via `POST /api/swarm/v2` with `template_id` and route to `dashboard-v2`. `null` keeps the existing flow-editor branch. (Free-Form-Template comes through as a real DB id now, not as `null`.)

**Created:**
- `features/swarm/components/team-library/team-library.tsx` — Card grid component with System/Custom tab toggle. Loads from `GET /api/swarm/templates?scope=...`.
- `features/swarm/components/team-library/team-library-card.tsx` — Single card: icon_emoji + name + category + description + role count. Click → opens drawer.
- `features/swarm/components/team-library/team-library-detail-drawer.tsx` — Right-side overlay: full description, mini read-only ReactFlow preview of `flow_graph`, "Use Template" button.

---

## Task 1: Helper `getTeamTemplates` + scope-aware API

**Files:**
- Modify: `shared/lib/db/swarm-v2-client.ts` (add new export, do not touch existing `getFlowTemplates`)
- Modify: `app/api/swarm/templates/route.ts:GET`

- [ ] **Step 1: Add `getTeamTemplates` helper**

In `shared/lib/db/swarm-v2-client.ts` after the existing `getFlowTemplates` block, add:

```typescript
/**
 * V3-aware fetch.
 * - scope='system' → user_id IS NULL (system seeds, e.g. Free-Form from Migration 032)
 * - scope='user'   → user_id = @userId (caller's own custom templates)
 * - scope='all'    → both, system first
 */
export async function getTeamTemplates(opts: {
    scope: 'system' | 'user' | 'all';
    userId?: string;
}): Promise<FlowTemplate[]> {
    const pool = await getPool();
    const req = pool.request();
    let where: string;
    if (opts.scope === 'system') {
        where = 'user_id IS NULL';
    } else if (opts.scope === 'user') {
        if (!opts.userId) return [];
        req.input('userId', opts.userId);
        where = 'user_id = @userId';
    } else {
        if (!opts.userId) {
            where = 'user_id IS NULL';
        } else {
            req.input('userId', opts.userId);
            where = '(user_id IS NULL OR user_id = @userId)';
        }
    }
    const result = await req.query(
        `SELECT * FROM SwarmTeamTemplates WHERE ${where}
         ORDER BY CASE WHEN user_id IS NULL THEN 0 ELSE 1 END, name ASC`
    );
    return result.recordset.map(mapFlowTemplate);
}
```

- [ ] **Step 2: Wire scope param into GET endpoint**

Open `app/api/swarm/templates/route.ts`. The existing `GET` likely calls `getFlowTemplates(session.user.id)`. Change it to read `?scope=` from `request.nextUrl.searchParams`, validate against `'system'|'user'|'all'` (default `'all'`), and call `getTeamTemplates({ scope, userId: session.user.id })`. Keep the existing 401-on-no-session behavior.

```typescript
const scopeParam = request.nextUrl.searchParams.get('scope');
const scope: 'system' | 'user' | 'all' =
    scopeParam === 'system' || scopeParam === 'user' ? scopeParam : 'all';
const templates = await getTeamTemplates({ scope, userId: session.user.id });
return NextResponse.json({ templates });
```

- [ ] **Step 3: Smoke-check via curl**

Run after deploy (M1 deployment workflow):
```bash
curl -s -H "Cookie: $(grep next-auth ~/.cookies)" \
  https://rsm-nxs-prd-8r2.azurewebsites.net/api/swarm/templates?scope=system | jq '.templates | length'
```
Expected: `>=1` (Free-Form-Template seed from Migration 032).

- [ ] **Step 4: Commit**

```bash
git add shared/lib/db/swarm-v2-client.ts app/api/swarm/templates/route.ts
git commit -m "feat(swarm-v3): scope-filterable getTeamTemplates + GET /api/swarm/templates?scope=

System=user_id IS NULL, User=user_id=@me, All=both. Existing getFlowTemplates left untouched."
```

---

## Task 2: `TeamLibraryCard` component

**Files:**
- Create: `features/swarm/components/team-library/team-library-card.tsx`

- [ ] **Step 1: Implement card**

Visual contract (Tailwind v4 — same dark theme as `template-picker-modal.tsx`):
- Container: `bg-[#151921] hover:bg-[#1a1d21] border border-[#2d3136] hover:border-white/20 rounded-xl p-5 cursor-pointer transition`
- Top accent bar: `from-purple-500 to-cyan-500` gradient (1px line)
- Top row: `icon_emoji` (3xl) on left, optional `category` pill (`bg-white/5 text-[10px] px-2 py-0.5 rounded-full`) on right
- Title: `text-sm font-semibold text-slate-100`
- Subtitle: derive role-count from `flow_graph.nodes.length` → e.g. `"4 Rollen · Lead-Coord + 3 Worker"`
- Description: `text-xs text-slate-400 line-clamp-2`

Props:
```typescript
import type { FlowTemplate } from '@/features/swarm/lib/types-v2';

export interface TeamLibraryCardProps {
    template: FlowTemplate;
    onClick: (template: FlowTemplate) => void;
}
```

(Stay on `types-v2` for the FlowTemplate type for now — V2/V3 type cleanup is M2d.)

Render: parse `template.flow_graph` (already parsed by `mapFlowTemplate`); count nodes; if zero, fall back to `"Free-Form (1 Lead)"`.

- [ ] **Step 2: Commit**

```bash
git add features/swarm/components/team-library/team-library-card.tsx
git commit -m "feat(swarm-v3): TeamLibraryCard component"
```

---

## Task 3: `TeamLibraryDetailDrawer` with mini-graph

**Files:**
- Create: `features/swarm/components/team-library/team-library-detail-drawer.tsx`

- [ ] **Step 1: Implement drawer**

Right-side modal overlay (mirror `agent-detail-drawer.tsx` pattern from M1). Contents:
- Header: `icon_emoji` + `name` (text-2xl bold) + close button
- Body sections:
  - Description (full text, not truncated)
  - "Rollen-Aufstellung" — list of FlowGraph nodes: each line `<emoji> <role-name> — <node.label>`. Read role names by joining against `template.flow_graph.nodes[i].role_id` → caller passes a `roles` lookup, or fetch via `/api/swarm/roles` once on open.
  - "Vorschau" — read-only ReactFlow showing `template.flow_graph` (no edit handlers, `nodesDraggable={false}`, `nodesConnectable={false}`, `elementsSelectable={false}`, fitView). Height: `h-64`.
  - Bottom action: full-width "Mit diesem Team starten"-Button, gradient `from-purple-600 to-cyan-600`.

Props:
```typescript
import type { FlowTemplate, AgentRole } from '@/features/swarm/lib/types-v2';

export interface TeamLibraryDetailDrawerProps {
    template: FlowTemplate | null;  // null = closed
    onClose: () => void;
    onUseTemplate: (templateId: string) => void;
}
```

Implementation note: roles can be fetched once on open via `fetch('/api/swarm/roles').then(r => r.json())`. Cache in component state. Show skeleton while loading.

- [ ] **Step 2: Verify mini-graph renders for Free-Form**

Free-Form template has a single Lead-Coordinator node. ReactFlow should render that one node. If `flow_graph.nodes` is empty, show a tasteful empty state: "Lead-Coordinator entscheidet zur Laufzeit über Sub-Agenten".

- [ ] **Step 3: Commit**

```bash
git add features/swarm/components/team-library/team-library-detail-drawer.tsx
git commit -m "feat(swarm-v3): TeamLibraryDetailDrawer with read-only flow preview"
```

---

## Task 4: `TeamLibrary` parent component (tabs + grid + drawer state)

**Files:**
- Create: `features/swarm/components/team-library/team-library.tsx`

- [ ] **Step 1: Implement parent**

Layout:
- Header row: tab switcher `System` | `Eigene` (Tailwind: pill-style toggle)
- Below: `<TeamLibraryCard />` grid (`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4`)
- One drawer instance, keyed by selected `template`

Behavior:
- `useEffect` on mount: fetch `/api/swarm/templates?scope=all` once, split client-side into `system = templates.filter(t => t.user_id === null)` and `user = templates.filter(t => t.user_id !== null)`.
- Loading state: skeleton 3 cards
- Error state: red banner + retry button
- Empty `Eigene`-Tab: "Du hast noch keine eigenen Teams. Klick auf ein System-Template und 'Anpassen' (kommt in M2b)."
- Click on card → open drawer with that template
- Click on "Mit diesem Team starten" inside drawer → call `onPickTemplate(template.id)` and close

Props:
```typescript
export interface TeamLibraryProps {
    onPickTemplate: (templateId: string) => void;
    onStartBlank: () => void;  // "Eigenes Flowchart" button at top-right
}
```

Top-right `Eigenes Flowchart` button (= `Blank Canvas` from old picker) calls `onStartBlank` directly.

- [ ] **Step 2: Commit**

```bash
git add features/swarm/components/team-library/team-library.tsx
git commit -m "feat(swarm-v3): TeamLibrary container with system/custom tabs"
```

---

## Task 5: Wire `TeamLibrary` into `TemplatePickerModal`

**Files:**
- Modify: `features/swarm/components/template-picker-modal.tsx`

- [ ] **Step 1: Replace single Free-Form button with `<TeamLibrary>`**

Current modal renders one hardcoded `<button onClick={() => onPickPreset(null)}>Free-Form (Standard)</button>`. Remove that button. In its place, render:

```tsx
<TeamLibrary
    onPickTemplate={(templateId) => onPickPreset(templateId)}
    onStartBlank={onStartBlank}
/>
```

- [ ] **Step 2: Update prop type**

The `onPickPreset` callback signature in `TemplatePickerModalProps` already accepts `string | null`. Now real UUIDs flow through; `null` is no longer used (drop the `null` branch in the JSDoc, but keep the type permissive for backwards-compat if any caller still calls with `null`).

- [ ] **Step 3: Commit**

```bash
git add features/swarm/components/template-picker-modal.tsx
git commit -m "feat(swarm-v3): TemplatePickerModal renders DB-driven TeamLibrary"
```

---

## Task 6: Update `page.tsx` routing — direct-launch on template pick

**Files:**
- Modify: `app/[locale]/swarm/page.tsx` (the `handlePickPreset` handler around line 47-49)

- [ ] **Step 1: Change `handlePickPreset` semantics**

Current code:
```tsx
const handlePickPreset = (preset: FlowPresetId) => {
    setFlowPreset(preset);
    setView('flow-editor');
};
```

New code:
```tsx
const handlePickTemplate = async (templateId: string) => {
    // Direct-launch: create workspace from template, then open dashboard.
    const res = await fetch('/api/swarm/v2', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ template_id: templateId }),
    });
    if (!res.ok) {
        // Fallback: open flow-editor with preset hint so user can adjust
        console.error('Failed to launch template', await res.text());
        setView('workspace-list');
        return;
    }
    const data = await res.json();
    handleLaunch(data.workspace.id);  // existing helper sets activeSwarmId + view + URL
};
```

Pass `handlePickTemplate` down through `<WorkspaceList>` instead of `handlePickPreset`. Inside `WorkspaceList`, the `onPickPreset` prop name stays for now (refactor later); the value passed up is now a UUID string.

- [ ] **Step 2: Verify `POST /api/swarm/v2` accepts `template_id`**

If the existing endpoint doesn't read `template_id` from the body, add it:
- Read `template_id` from request body.
- If present, call `getTeamTemplates({ scope: 'all', userId })` and find by id, then create the workspace with `template_id` field on `SwarmWorkspaces` (column was added in Migration 032).
- The engine already handles the `template_id` resolve path (M1). No engine changes.

- [ ] **Step 3: Smoke-test on Prod after deploy**

Open `/de/swarm` → Library opens (System-Tab) → Free-Form-Card → Drawer opens → "Mit diesem Team starten" → Dashboard mit running swarm → bell rings → Result-Panel zeigt Markdown.

- [ ] **Step 4: Commit**

```bash
git add app/[locale]/swarm/page.tsx app/api/swarm/v2/route.ts
git commit -m "feat(swarm-v3): direct-launch swarm from team library

Picking a template card POSTs /api/swarm/v2 with template_id and routes straight
to the dashboard. No flow-editor detour, no input form (comes in M2b)."
```

---

## Task 7: Final code review + push + PR + Prod deploy

- [ ] **Step 1: Build verification**

```bash
cd .worktrees/swarm-v3-m2
npm run build
```
Expected: green.

- [ ] **Step 2: Push + PR + merge + deploy**

```bash
git push -u origin feature/swarm-v3-m2
gh pr create --title "feat(swarm-v3): M2a — Team-Templates Library" --body "..."
gh pr merge --squash --delete-branch
gh workflow run deploy.yml -f environment=production --ref main
```

(PR-Body: M2a-Scope, "Library replaces hardcoded Free-Form-only picker, no migration, no inputs yet — that's M2b". Link spec + this plan.)

- [ ] **Step 3: Smoke-test on Prod after deploy completes**

Acceptance: User opens `/de/swarm`, sees Library with System-Tab + 1 Card (Free-Form), clicks card, drawer opens with read-only Lead-Coord-only graph + "Mit diesem Team starten"-Button, click → dashboard läuft → swarm endet → bell + result-panel.

- [ ] **Step 4: Update Obsidian status doc**

In `Swarm V3 — Status & Continuation Prompt.md`: move "Template-Library-UI" entry from M2-todo into M1-Polish-done section. Add PR# of M2a. Mention M2b is the next slice (inputs + 4 templates).
