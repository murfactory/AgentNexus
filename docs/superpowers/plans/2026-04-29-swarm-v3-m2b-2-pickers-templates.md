# Swarm V3 M2b-2 — Data-Pickers + Mission-Templating + 3 weitere System-Templates

**Goal:** Add typed Pickers (Customer/GitHub-Repo/Project/Knowledge-Hub) to the InputForm, build a Mission-Templating-Resolver that turns `{{topic}}`/`{{customer.name}}`/etc. into the runtime mission string, and seed three more system templates (Marketing/Dev-Audit/Customer-PDF) that exercise the full path.

**Architecture:**
- Existing data-source APIs (`/api/knowledge-base/customers`, `/api/al-app-factory/list-repos`, `/api/projektplaner/projekte`) require **non-Swarm** tile access, so a swarm user without those tiles can't reach them. Solution: thin **bypass routes** under `/api/swarm/inputs/*` that only require the Swarm tile + return minimal-shape lists. They wrap the same DB-helpers used by the source-of-truth routes.
- `<InputForm>` gets four new field types via a discriminated union extension. Each picker is an async-combobox (search-as-you-type, click to select). The selected value stored in `input_values[key]` is an **object** (not a plain string anymore) for picker-types — `{id, name, ...}` — so templating like `{{customer.name}}` works.
- `mission-resolver.ts` evaluates `{{key}}` / `{{key.path}}` / `{{key | default:'foo'}}` / date-tokens `{{now}}`, `{{now-7d}}`, `{{now-30d}}` against the `input_values` payload. Used in two places: (a) drawer preview line above the submit button, (b) backend right before workspace insert — the resolved string becomes the `mission` field. Templates declare a `mission_template` string in `default_settings` JSON (no schema change needed).
- Three new templates seeded via Migration 038. All three use a **single Lead-Coordinator node** (no extra worker roles needed — Lead spawns dynamically) but with a tailored `mission_template` and tailored `input_schema`. This keeps the migration small.

**Out of scope (later):**
- Custom user-template editor UI for input_schema → M2b-3 (or later)
- `input_binding` Tool-Param-Injection (Lead reads input_values verbatim from prompt for now) → M2c
- V1+V2 type cleanup → M2d

---

## Field types added in M2b-2

```typescript
// Add to types-v3.ts InputField union:
export type InputFieldType =
    | 'text' | 'long_string' | 'date' | 'enum'
    | 'customer_picker' | 'github_repo_picker' | 'project_picker' | 'knowledge_hub_picker';

// Picker variant — value stored is the full object with id+name+display fields
export interface InputFieldPicker extends InputFieldBase {
    type: 'customer_picker' | 'github_repo_picker' | 'project_picker' | 'knowledge_hub_picker';
}

// Update InputValues to allow object values
export type InputValues = Record<string, string | PickerValue | undefined>;
export interface PickerValue {
    id: string;
    name: string;
    [extra: string]: unknown;  // e.g. customer.color, repo.full_name, project.customer_name
}
```

`isInputFormValid`: a picker field is valid if `values[key]?.id` is non-empty. Required text/date/long_string still need non-empty strings.

---

## File Structure

**Created:**
- `app/api/swarm/inputs/customers/route.ts` — GET, swarm-tile-access, returns `{customers: [{id, slug, name, color}]}`
- `app/api/swarm/inputs/github-repos/route.ts` — GET, swarm-tile-access, returns `{repos: [{owner, name, fullName, defaultBranch}]}` (delegate to AL-App-Factory's repo-source fetch)
- `app/api/swarm/inputs/projects/route.ts` — GET, swarm-tile-access, returns `{projects: [{id, name, customer_name}]}`
- `app/api/swarm/inputs/knowledge-hubs/route.ts` — GET, swarm-tile-access, returns `{hubs: [{id, slug, name}]}` (filtered to `is_shared=1`)
- `features/swarm/lib/mission-resolver.ts` — `resolveMissionTemplate(template, values, now): string`
- `features/swarm/components/team-library/picker-combobox.tsx` — generic async-combobox; props `{ url, valueKey, displayLabel, value, onChange }`
- `shared/lib/db/migrations/038_swarm_v3_templates_marketing_devaudit_customerpdf.sql` — three idempotent INSERTs

**Modified:**
- `features/swarm/lib/types-v3.ts` — extend InputFieldType union, add InputFieldPicker, PickerValue, update InputValues
- `features/swarm/components/team-library/input-form.tsx` — render picker fields via `<PickerCombobox>`. Update `isInputFormValid` to handle picker validity.
- `features/swarm/components/team-library/team-library-detail-drawer.tsx` — add a small mission-preview line above the submit button when `default_settings.mission_template` is set.
- `app/api/swarm/v2/route.ts` POST — when template has `mission_template` + non-empty `input_values`, call resolver and use that as the `mission` field instead of placeholder.
- `shared/lib/db/swarm-v2-client.ts` — `mapFlowTemplate` already passes default_settings through; verify mission_template optionally lives there. (No DB-schema change.)

---

## Task 1: Add field types + picker types

- [ ] Extend `InputFieldType` union and add `InputFieldPicker` + `PickerValue` types in `features/swarm/lib/types-v3.ts`. Update `InputValues` to allow `string | PickerValue | undefined`.
- [ ] Re-exports in `types-v2.ts` already cover this (single source of truth).
- [ ] Commit: `feat(swarm-v3): InputField picker variants + PickerValue type`

## Task 2: Bypass routes for picker data sources

For each of the four routes:
- [ ] Auth via `auth()`, then call `requireTileAccess(ctx, 'swarm')` (existing helper used by `/api/swarm/v2/route.ts`).
- [ ] Delegate to the canonical DB helper (re-use existing imports — don't re-implement queries).
- [ ] Return minimal shape (id + name + display fields). Do NOT leak admin-only fields.

Specifically:
- [ ] `customers/route.ts` — call `listCustomers('all')` from `shared/lib/db/customers-client.ts`. Map to `{id, slug, name, color}`. (User without knowledge-tile-access can still fetch this list — that's intentional, customer-name is not sensitive in our context.)
- [ ] `github-repos/route.ts` — call the same helper that `/api/al-app-factory/list-repos` uses. Read `features/al-app-factory/lib/repo-source.ts` to find it. Map to `{owner, name, fullName, defaultBranch}`.
- [ ] `projects/route.ts` — call `listProjects()` from `features/projektplaner/lib/db/projects-repo.ts`. Map to `{id, name, customer_name, color}`.
- [ ] `knowledge-hubs/route.ts` — call `listCustomers('shared')` (shared hubs are stored in the same Customers table per memory `Kunden-Hub V1 live`). Map to `{id, slug, name}`.
- [ ] All four: optional `?q=<search>` param for client-side search (server-side filter not strictly needed for M2b-2 list sizes).
- [ ] Commit: `feat(swarm-v3): /api/swarm/inputs/{customers,github-repos,projects,knowledge-hubs} bypass routes`

## Task 3: PickerCombobox component

- [ ] `features/swarm/components/team-library/picker-combobox.tsx` — client component.
- [ ] Props: `{ url: string; valueKey: 'id'|'fullName'; labelKey: string; value: PickerValue | undefined; onChange: (v: PickerValue|undefined) => void; placeholder?: string }`
- [ ] On focus: lazy-fetch `url`, cache results per-component instance. Map response to `PickerValue[]` — picks the right top-level array (`customers`/`repos`/`projects`/`hubs`).
- [ ] Inline search-input filters cached list client-side via `name.toLowerCase().includes(query.toLowerCase())`.
- [ ] Selected pill shows `value.name` (or labelKey-derived) with X-button to clear.
- [ ] Loading + error state mirroring the existing TeamLibrary loading-skeletons.
- [ ] Commit: `feat(swarm-v3): generic <PickerCombobox> for input-form fields`

## Task 4: Wire pickers into InputForm

- [ ] In `input-form.tsx`: add a render branch per picker type:
  - `customer_picker` → `<PickerCombobox url="/api/swarm/inputs/customers" responseKey="customers" labelKey="name" value={values[f.key]} onChange={(v)=>setField(f.key, v)} />`
  - `github_repo_picker` → url=`/api/swarm/inputs/github-repos`, responseKey=`repos`, labelKey=`fullName`
  - `project_picker` → url=`/api/swarm/inputs/projects`, responseKey=`projects`, labelKey=`name`
  - `knowledge_hub_picker` → url=`/api/swarm/inputs/knowledge-hubs`, responseKey=`hubs`, labelKey=`name`
- [ ] Update `isInputFormValid` so picker fields validate via `(values[f.key] as PickerValue | undefined)?.id`.
- [ ] Commit: `feat(swarm-v3): InputForm rendert customer/repo/project/knowledge-hub Pickers`

## Task 5: Mission-Templating-Resolver

- [ ] `features/swarm/lib/mission-resolver.ts`:

```typescript
export function resolveMissionTemplate(
    template: string,
    values: Record<string, unknown>,
    now: Date = new Date(),
): string {
    return template.replace(/\{\{([^}]+)\}\}/g, (_, expr) => {
        const [pathPart, ...filterParts] = expr.split('|').map((s: string) => s.trim());
        const filter = filterParts.join('|');

        // Date tokens
        if (pathPart === 'now') return now.toISOString().slice(0, 10);
        const dateMatch = pathPart.match(/^now([+-])(\d+)d$/);
        if (dateMatch) {
            const sign = dateMatch[1] === '-' ? -1 : 1;
            const days = parseInt(dateMatch[2], 10);
            const d = new Date(now);
            d.setDate(d.getDate() + sign * days);
            return d.toISOString().slice(0, 10);
        }

        // Path lookup: "customer.name" → values.customer.name
        const parts = pathPart.split('.');
        let v: unknown = values;
        for (const p of parts) {
            if (v && typeof v === 'object' && p in (v as Record<string, unknown>)) {
                v = (v as Record<string, unknown>)[p];
            } else {
                v = undefined;
                break;
            }
        }

        if (v !== undefined && v !== null && v !== '') return String(v);

        // default filter: default:'foo' or default:foo
        const defMatch = filter.match(/^default\s*:\s*['"]?([^'"]*)['"]?$/);
        if (defMatch) return defMatch[1];

        return '';
    });
}
```

- [ ] Commit: `feat(swarm-v3): mission-resolver — {{path}} + {{key | default:'x'}} + {{now-7d}}`

## Task 6: Backend uses resolver on workspace creation

- [ ] In `app/api/swarm/v2/route.ts` POST:
  - After `getFlowTemplate(template_id)` resolves the template, check `tpl.default_settings?.mission_template` (typed as `string | undefined`).
  - If present AND `input_values` is non-empty: `mission = resolveMissionTemplate(tpl.default_settings.mission_template, input_values).trim() || mission;` (overrides only if resolver produced non-empty string).
  - Existing fallback (`Mission für ${tpl.name}`) stays as last resort.
- [ ] Add `mission_template?: string` to `FlowTemplateSettings` interface in `types-v2.ts` so TypeScript recognises it.
- [ ] Commit: `feat(swarm-v3): resolve mission_template via input_values on workspace creation`

## Task 7: Drawer preview of resolved mission

- [ ] In `team-library-detail-drawer.tsx`, when the template has `default_settings.mission_template`:
  - Compute resolved preview live: `const preview = resolveMissionTemplate(tpl.default_settings.mission_template, payload).trim();`
  - Render above the submit button as a small panel: `<div class="mt-3 px-3 py-2 rounded-lg bg-[#0B1120] border border-cyan-500/20 text-xs text-slate-300"><div class="text-[10px] uppercase tracking-widest text-cyan-400 mb-1">Mission-Vorschau</div>{preview || '— Inputs befüllen —'}</div>`
- [ ] Commit: `feat(swarm-v3): drawer zeigt mission-preview wenn template_template gesetzt`

## Task 8: Migration 038 — three new system templates

- [ ] Create `shared/lib/db/migrations/038_swarm_v3_templates_marketing_devaudit_customerpdf.sql`
- [ ] Idempotent: separate `IF NOT EXISTS` guard per template.
- [ ] All three templates use Lead-Coordinator-only flow_graph (mirror Migration 032 pattern).
- [ ] **Marketing-Team** (`📣 Marketing`):
  - mission_template: `"Erstelle einen {{format | default:'Blog-Artikel'}} zum Thema {{topic}} für die Zielgruppe {{audience | default:'Mittelstand-IT'}}."`
  - input_schema:
    ```json
    [
      {"key":"topic","type":"text","label":"Thema","required":true,"placeholder":"z.B. KI-Sicherheit für Mittelstand"},
      {"key":"audience","type":"text","label":"Zielgruppe","required":false,"placeholder":"Mittelstand-IT-Leiter"},
      {"key":"format","type":"enum","label":"Format","required":false,
       "options":[{"value":"Blog-Artikel","label":"Blog-Artikel"},{"value":"LinkedIn-Post","label":"LinkedIn-Post"},{"value":"Whitepaper","label":"Whitepaper"}],
       "default":"Blog-Artikel"}
    ]
    ```
- [ ] **Development-Audit-Team** (`🔍 Development`):
  - mission_template: `"Audite das Repository {{repo.fullName}} (Branch {{repo.defaultBranch}}) auf Code-Quality, Security und Dependency-Risiken seit {{since_date | default:'30 Tagen'}}."`
  - input_schema:
    ```json
    [
      {"key":"repo","type":"github_repo_picker","label":"GitHub-Repo","required":true},
      {"key":"since_date","type":"date","label":"Seit Datum","required":false}
    ]
    ```
- [ ] **Customer-PDF-Team** (`📄 Research`):
  - mission_template: `"Recherchiere und schreibe ein PDF-Dossier zu {{customer.name}}: Geschäftsmodell, IT-Landschaft, aktuelle Themen ({{topic}}). Berücksichtige Ereignisse seit {{since_date | default:'30 Tagen'}}."`
  - input_schema:
    ```json
    [
      {"key":"customer","type":"customer_picker","label":"Kunde","required":true},
      {"key":"topic","type":"text","label":"Schwerpunkt-Thema","required":true,"placeholder":"z.B. Cloud-Migration"},
      {"key":"since_date","type":"date","label":"Seit Datum","required":false}
    ]
    ```
- [ ] Commit: `feat(swarm-v3): seed Marketing/Dev-Audit/Customer-PDF system templates (Migration 038)`

## Task 9: Build, push, PR, merge, deploy, migrate, smoketest

- [ ] `export PATH="/c/Program Files/nodejs:$PATH" && npm run build` — TypeScript phase green
- [ ] Push, PR, squash-merge, prod deploy via `gh workflow run deploy.yml -f environment=production --ref main`
- [ ] After deploy: `curl -X POST -H "x-migrate-secret: <AUTH_SECRET>" https://rsm-nxs-prd-8r2.azurewebsites.net/api/migrate`
- [ ] Smoketest:
  - Open `/de/swarm`, see 5 system cards (Free-Form, BC-Market-Watch, Marketing, Dev-Audit, Customer-PDF)
  - Customer-PDF card → Drawer → CustomerPicker shows real customers (or empty if user has no customers)
  - Fill the inputs → Mission-Vorschau shows the resolved string with substituted values
  - Submit → workspace runs with that mission as `mission` (visible in dashboard header)
