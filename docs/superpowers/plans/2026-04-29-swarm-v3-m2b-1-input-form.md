# Swarm V3 M2b-1 — Input-Schema Form-Renderer + BC-Market-Watch

**Goal:** Replace the hardcoded Mission-Textarea with a generic JSON-schema-driven Form-Renderer for templates that have an `input_schema`. Persist `input_values` on the workspace. Seed one new template (BC-Market-Watch) that exercises the form path.

**Architecture:** Drawer reads `template.input_schema` (already on `FlowTemplate` since the M2a mapper patch). If schema is non-empty, render `<InputForm schema={...} values={...} onChange={...} />`. The Submit-Button is enabled when all `required` fields are non-empty. POST `/api/swarm/v2` gets `input_values: Record<string, unknown>` payload — backend persists in `SwarmWorkspaces.input_values` (column added by Migration 032). Lead-Coordinator gets `input_values` injected into its system prompt (concrete wiring deferred to M2b-2 / M2c — for M2b-1 the values are stored but not yet auto-merged into the mission).

**Tech:** Next.js 15, Tailwind v4 (no `prose-*`), Azure SQL (mssql).

**Out of scope (later):**
- Customer/Repo/Project/Knowledge-Hub Pickers (need tile-access-bypass routes) → M2b-2
- 3 weitere System-Templates (Marketing/Dev-Audit/Customer-PDF) → M2b-2
- Mission-Templating-Resolver (`{{topic}}` → string) → M2b-3
- `input_binding` Tool-Param-Injection → M2c

---

## Field types in M2b-1

Only the simple, no-API field types — everything else waits for M2b-2:
- `text` — single-line `<input type="text">`
- `long_string` — multi-line `<textarea>` (this is what Migration 032's Free-Form-Template uses for `mission_text`)
- `date` — native `<input type="date">` (YYYY-MM-DD)
- `enum` — `<select>` with `options: { value: string; label: string }[]`

`InputField` discriminated union (in types-v3.ts):
```typescript
export type InputFieldType = 'text' | 'long_string' | 'date' | 'enum';

export interface InputFieldBase {
    key: string;            // referenced in input_values + mission_template
    label: string;          // German UI label
    description?: string;   // optional helper text under the label
    required?: boolean;     // default false
    placeholder?: string;
}

export type InputField =
    | (InputFieldBase & { type: 'text' | 'long_string' | 'date' })
    | (InputFieldBase & {
          type: 'enum';
          options: { value: string; label: string }[];
          default?: string;
      });

export type InputSchema = InputField[];
export type InputValues = Record<string, string>;
```

(All values are strings in M2b-1. Picker-types like `customer_picker` returning objects come in M2b-2 with their own union variants.)

---

## File Structure

**Modified:**
- `features/swarm/lib/types-v3.ts` — add `InputField`/`InputFieldType`/`InputSchema`/`InputValues` types.
- `features/swarm/lib/types-v2.ts` — extend `FlowTemplate` mapper passthrough is already in place (M2a). Re-export `InputSchema` for callers that still import from v2 module.
- `features/swarm/components/team-library/team-library-detail-drawer.tsx` — branch on `input_schema`: if non-empty, render `<InputForm>` instead of the hardcoded Mission-Textarea. The form replaces the entire Footer area's `<textarea>` block.
- `app/api/swarm/v2/route.ts` POST — read `input_values` from body, persist on workspace.
- `shared/lib/db/swarm-v2-client.ts` — extend the `SwarmWorkspaceV2` mapper if it doesn't already pass `input_values` through. Look for `mapWorkspaceV2`.

**Created:**
- `features/swarm/components/team-library/input-form.tsx` — generic schema-driven form. Props: `{ schema: InputSchema; values: InputValues; onChange: (next: InputValues) => void; }`. Reads required-validity, exposes nothing else (parent drives submit).
- `shared/lib/db/migrations/035_swarm_bc_market_watch_template.sql` — idempotent seed for the BC-Market-Watch template (single Lead-Coord node, `input_schema` with `topic`/`time_window`/`mission_text`).

---

## Task 1: Input-schema types

- [ ] Add `InputField`/`InputFieldType`/`InputSchema`/`InputValues` types to `features/swarm/lib/types-v3.ts`. Place them after the `McpAuthType` literal types block (before the `RolePermissions` interface).
- [ ] Re-export `InputField`/`InputSchema`/`InputValues` from `features/swarm/lib/types-v2.ts` so legacy importers stay clean during the M2d type-cleanup. Just add `export type { InputField, InputSchema, InputValues } from './types-v3';` near the top.
- [ ] Extend `FlowTemplate` (in types-v2.ts) so `input_schema?: InputSchema | null` (currently typed as `string | null` if at all — verify with `grep -n input_schema features/swarm/lib/types-v2.ts`).
- [ ] Verify `mapFlowTemplate` in `shared/lib/db/swarm-v2-client.ts` parses `row.input_schema` JSON. If it currently returns the raw string, parse it with `parseJson<InputSchema>(row.input_schema, [])`.
- [ ] Commit: `feat(swarm-v3): InputSchema/InputField/InputValues types`

## Task 2: `<InputForm>` component

- [ ] Create `features/swarm/components/team-library/input-form.tsx`. Client component, dark-theme inputs (mirror existing `text-slate-100 bg-[#0B1120] border-[#2d3136] focus:border-cyan-500/50` pattern from the Mission-Textarea).
- [ ] For each field, render label + (optional) description + the right input. `required` fields get a red dot before the label.
- [ ] All values are strings; `<input type="date">` returns YYYY-MM-DD strings, fine.
- [ ] No internal state — fully controlled via `values` + `onChange`.
- [ ] Export a helper `isInputFormValid(schema, values): boolean` from the same file (returns true if every required field has a non-empty value after `.trim()` for strings, any value for date/enum). The drawer uses this to enable/disable the submit button.
- [ ] Commit: `feat(swarm-v3): generic <InputForm> renderer (text|long_string|date|enum)`

## Task 3: Drawer integration

- [ ] In `team-library-detail-drawer.tsx`:
  - State: `const [values, setValues] = useState<InputValues>({});`
  - Reset on `template?.id` change (mirror the existing mission-reset effect).
  - Determine `const schema = (template?.input_schema as InputSchema | null) ?? [];`
  - If `schema.length > 0`: render `<InputForm schema={schema} values={values} onChange={setValues} />` in the footer area, with the launch button below.
  - The launch button is enabled when `isInputFormValid(schema, values)`. Label: same "Mit diesem Team starten".
  - On click: `onUseTemplate(template.id, values)` — note signature change.
  - If `schema.length === 0`: keep the existing Mission-Textarea path **unchanged** for backwards-compat (templates without schema). The textarea writes to `values.mission_text` so the parent can use `values` as the canonical payload either way. (Free-Form's schema has `mission_text:long_string` and will hit the form path — Mission-Textarea fallback only triggers for hypothetical schema-less templates.)
- [ ] Update `TeamLibraryDetailDrawerProps.onUseTemplate` signature: `(templateId: string, inputValues: InputValues) => void`. Drop the separate `mission` arg.
- [ ] In `team-library.tsx`: forward `(templateId, values) => onPickTemplate(templateId, values)`.
- [ ] In `template-picker-modal.tsx`: forward `(id, values) => onPickPreset(id, values)` and update prop signature.
- [ ] In `workspace-list.tsx`: same propagation.
- [ ] In `app/[locale]/swarm/page.tsx`: `handlePickTemplate(templateId, inputValues)` — POST body becomes `{ template_id, input_values: inputValues, mission: inputValues.mission_text ?? '' }`. (The `mission` field stays as the human-readable mission for backwards-compat with the engine; if `mission_text` isn't in the schema it'll be empty and the API can fall back to `Mission für ${tpl.name}` like today.)
- [ ] Commit: `feat(swarm-v3): drawer rendert InputForm wenn template.input_schema gesetzt`

## Task 4: Backend persists `input_values`

- [ ] In `app/api/swarm/v2/route.ts` POST handler: read `input_values` from body (default `{}`).
- [ ] Pass it to whatever insert helper writes the workspace row. Likely `createSwarmWorkspaceV2(...)` in `shared/lib/db/swarm-v2-client.ts`. If that helper doesn't yet accept `input_values`, extend its signature to `{ ..., input_values?: Record<string, unknown> }` and inline-`JSON.stringify` it into the INSERT (column already exists from Migration 032).
- [ ] If the helper already does this, leave it.
- [ ] Mapper `mapWorkspaceV2` should parse `input_values` JSON via `parseJson` so reads round-trip.
- [ ] Commit: `feat(swarm-v3): persist input_values on workspace creation`

## Task 5: Migration 035 — BC-Market-Watch seed

- [ ] Create `shared/lib/db/migrations/035_swarm_bc_market_watch_template.sql`. Idempotent: `IF NOT EXISTS (SELECT 1 FROM SwarmTeamTemplates WHERE name = 'BC-Market-Watch' AND created_by = 'system')` guard.
- [ ] Requires `Lead-Coordinator` system role (seeded in Migration 032 — re-use).
- [ ] flow_graph: single Lead-Coord node (mirror the Free-Form structure from Migration 032 lines 262-283 — same `__LEAD_ROLE_ID__` substitution pattern).
- [ ] input_schema:
  ```json
  [
    {"key":"topic","type":"text","label":"Thema","required":true,"placeholder":"z.B. Microsoft Dynamics 365 Business Central"},
    {"key":"time_window","type":"enum","label":"Zeitraum","required":true,
     "options":[
       {"value":"7d","label":"Letzte 7 Tage"},
       {"value":"30d","label":"Letzte 30 Tage"},
       {"value":"90d","label":"Letzte 90 Tage"}
     ],"default":"30d"},
    {"key":"mission_text","type":"long_string","label":"Zusätzliche Mission-Hinweise","required":false,
     "placeholder":"Was soll besonders beachtet werden?"}
  ]
  ```
- [ ] icon_emoji `📈`, category `Research`.
- [ ] After commit, manually fire `curl -X POST -H "x-migrate-secret: $AUTH_SECRET" https://rsm-nxs-prd-8r2.azurewebsites.net/api/migrate` (Memory: "Migrationen autonom gegen Prod").
- [ ] Commit: `feat(swarm-v3): seed BC-Market-Watch system template (Migration 035)`

## Task 6: Build, push, PR, deploy, migrate, smoketest

- [ ] `npm run build` (TypeScript phase must pass; pre-render env-errors irrelevant)
- [ ] Push, PR, squash-merge, prod deploy via `gh workflow run deploy.yml -f environment=production --ref main`
- [ ] After deploy success: `curl -X POST -H "x-migrate-secret: <AUTH_SECRET>" https://rsm-nxs-prd-8r2.azurewebsites.net/api/migrate`
- [ ] Smoketest: open `/de/swarm`, see "BC-Market-Watch" card in System tab, click → drawer with the 3-field form, fill `topic`+`time_window`, submit, run completes with markdown output that references the topic.
