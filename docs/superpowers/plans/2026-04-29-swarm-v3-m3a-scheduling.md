# Swarm V3 M3a — Scheduling (Cron-driven recurring runs)

**Goal:** User kann statt einem One-Off-Run einen wiederkehrenden Schedule anlegen ("BC-Watch jeden Montag 8 Uhr"). GitHub-Actions tickt alle 5min einen Endpoint, der fällige Schedules in echte Workspace-Runs umwandelt. Tabelle `SwarmSchedules` existiert seit Migration 032.

**Architecture:**
- Drawer bekommt einen Run-Mode-Selector: **Einmalig** (default — bisheriger Pfad) | **Täglich 8 Uhr** | **Wöchentlich Montag 8 Uhr** | **Custom Cron** (Power-User-Feld). Submit mit Schedule-Mode → `POST /api/swarm/schedules` statt `POST /api/swarm/v2`.
- API ist scope-isoliert auf `/api/swarm/schedules/*` (CRUD) plus `/api/swarm/schedules/tick` (mit `x-cron-secret`-Header).
- GitHub-Workflow `.github/workflows/swarm-scheduler.yml` (cron `*/5 * * * *`) callt den Tick-Endpoint mit dem Secret aus den GHE-Secrets.
- Tick-Endpoint: liest `enabled=1 AND next_run_at <= NOW()`, pro Match: erzeugt einen Workspace via existing `createSwarmWorkspaceV2` mit `schedule_id` + `input_values` (resolved für `{{last_run_at}}`/`{{now}}`/`{{now-7d}}`-Tokens) + `parent_run_id=null`, fired `runSwarmV3` async, updated `last_run_at` + `next_run_at`.
- Concurrency-Guard: skip wenn der vorherige Run dieses Schedules noch in `running`/`paused` ist.
- Token-Resolver: `mission-resolver.ts` schon erweitert auf Date-Tokens. Zusätzlich: `{{last_run_at}}` muss Schedule-aware sein → resolver bekommt einen optionalen `extras: { last_run_at?: string }` Parameter.

**Tech:** `cron-parser` (npm) — wahrscheinlich schon installiert (Resource-Planner / Projektplaner nutzen ggf. cron). Falls nicht: `npm install cron-parser`.

**Out of scope:**
- Schedules-List-UI (`/swarm/schedules`) → M3a-2 (own PR)
- Output-Sinks (Auto-GitHub-Issue, Teams-Message) → V4-Backlog
- Pinned-Template-Version pro Schedule → V4-Backlog

---

## File Structure

**Created:**
- `features/swarm/lib/cron.ts` — `computeNextRun(cron, from?: Date): Date` thin wrapper around cron-parser, plus `validateCron(expr): {ok, error?}`.
- `app/api/swarm/schedules/route.ts` — GET (list user's schedules) + POST (create).
- `app/api/swarm/schedules/[id]/route.ts` — PATCH (toggle enabled, edit cron) + DELETE.
- `app/api/swarm/schedules/tick/route.ts` — POST with `x-cron-secret` header, no auth-cookie.
- `.github/workflows/swarm-scheduler.yml` — `*/5 * * * *` cron, calls the tick endpoint with `${{ secrets.SWARM_CRON_SECRET }}`.
- `features/swarm/components/team-library/run-mode-selector.tsx` — Radio-style selector (Einmalig / Täglich / Wöchentlich / Custom Cron) + cron-input field shown only for Custom mode.

**Modified:**
- `features/swarm/lib/types-v3.ts` — add `SwarmSchedule` interface.
- `shared/lib/db/swarm-v2-client.ts` — add helpers: `listSchedules(userId)`, `getSchedule(id)`, `createSchedule(opts)`, `updateSchedule(id, patch)`, `deleteSchedule(id)`, `getDueSchedules(now)`, `markScheduleRun(id, now, nextRunAt)`. Plus a mapper `mapSchedule(row)`.
- `features/swarm/lib/mission-resolver.ts` — accept optional `extras` param for `{{last_run_at}}`.
- `features/swarm/components/team-library/team-library-detail-drawer.tsx` — render `<RunModeSelector>` above the existing submit button. When mode=`schedule`, the submit-button label becomes "Schedule anlegen" and POSTs to `/api/swarm/schedules`. When mode=`once` keep current path.
- `features/swarm/components/team-library/team-library.tsx` + `template-picker-modal.tsx` + `workspace-list.tsx` + `app/[locale]/swarm/page.tsx` — propagate the new `runMode` + `cronExpression` upward (or hide everything in the drawer's local state and let the drawer call the API directly — see Task 6).

---

## Task 1: Type + DB-helpers

- [ ] `types-v3.ts`: add
  ```typescript
  export interface SwarmSchedule {
      id: string;
      user_id: string;
      template_id: string;
      name: string;
      cron_expression: string;
      input_values: InputValues | null;
      enabled: boolean;
      last_run_at: string | null;
      next_run_at: string | null;
      created_at: string;
  }
  ```
- [ ] `swarm-v2-client.ts`: add `mapSchedule` + 7 helpers listed in File-Structure. INSERT-helper computes `next_run_at` from cron via `computeNextRun()` (Task 2), stores as DATETIME2.
- [ ] `getDueSchedules(now)` returns `SELECT * FROM SwarmSchedules WHERE enabled = 1 AND next_run_at <= @now`.
- [ ] `markScheduleRun(id, lastRunAt, nextRunAt)` UPDATEs both timestamps atomically.
- [ ] Commit: `feat(swarm-v3): SwarmSchedule type + DB-helpers`

## Task 2: cron-parser wrapper

- [ ] Check `package.json` — is `cron-parser` already a dep? If not, `npm install cron-parser`.
- [ ] `features/swarm/lib/cron.ts`:
  ```typescript
  import cronParser from 'cron-parser';

  export function computeNextRun(cron: string, from: Date = new Date()): Date {
      const interval = cronParser.parseExpression(cron, { currentDate: from, utc: true });
      return interval.next().toDate();
  }

  export function validateCron(expr: string): { ok: true } | { ok: false; error: string } {
      try { cronParser.parseExpression(expr); return { ok: true }; }
      catch (err: any) { return { ok: false, error: err?.message ?? 'Invalid cron' }; }
  }
  ```
- [ ] Add three preset constants used by the selector:
  ```typescript
  export const CRON_DAILY_8 = '0 8 * * *';
  export const CRON_WEEKLY_MON_8 = '0 8 * * MON';
  ```
- [ ] Commit: `feat(swarm-v3): cron helper (computeNextRun + validateCron)`

## Task 3: Schedules CRUD API

- [ ] `app/api/swarm/schedules/route.ts`:
  - `GET`: `auth()` → `requireTileAccess('swarm')` → `listSchedules(session.user.email)`. Returns `{ schedules }`.
  - `POST`: body `{ template_id, name, cron_expression, input_values }`. Validate cron. Compute `next_run_at`. Insert via `createSchedule`. Return `{ schedule }`.
- [ ] `app/api/swarm/schedules/[id]/route.ts`:
  - `PATCH`: body `{ enabled?, cron_expression?, name? }`. Validate cron if changed. Recompute `next_run_at` if cron changed. Update via `updateSchedule`.
  - `DELETE`: hard-delete via `deleteSchedule`.
- [ ] All routes assert ownership: `WHERE id = @id AND user_id = @userEmail` to prevent cross-tenant edits.
- [ ] Commit: `feat(swarm-v3): /api/swarm/schedules CRUD`

## Task 4: Tick endpoint

- [ ] `app/api/swarm/schedules/tick/route.ts`:
  - POST only. NO `auth()`. Reads `x-cron-secret` header, compares to `process.env.SWARM_CRON_SECRET` (constant-time-equal via simple length check + `===`). 401 on mismatch.
  - Reads `getDueSchedules(now)`.
  - For each due schedule:
    - Concurrency-guard: `SELECT TOP 1 status FROM SwarmWorkspaces WHERE schedule_id = @id AND status IN ('running','paused') ORDER BY created_at DESC`. If exists → skip + log.
    - Resolve `input_values` with mission-resolver (extras: `{ last_run_at: schedule.last_run_at }`).
    - Fetch template, call `createSwarmWorkspaceV2` with `schedule_id`, the resolved values, the resolved mission (from template's `default_settings.mission_template`).
    - Fire `runSwarmV3(ctx)` async — do NOT await; update `last_run_at`+`next_run_at` first.
  - Return `{ processed: N, skipped: M, scheduledIds: [...] }`.
- [ ] Commit: `feat(swarm-v3): /api/swarm/schedules/tick endpoint`

## Task 5: GitHub-Actions Workflow

- [ ] `.github/workflows/swarm-scheduler.yml`:
  ```yaml
  name: Swarm Scheduler
  on:
    schedule:
      - cron: '*/5 * * * *'  # every 5 min
    workflow_dispatch:
  jobs:
    tick:
      runs-on: ubuntu-latest
      steps:
        - name: Tick prod
          run: |
            curl -sS -X POST \
              -H "x-cron-secret: ${{ secrets.SWARM_CRON_SECRET }}" \
              "https://rsm-nxs-prd-8r2.azurewebsites.net/api/swarm/schedules/tick" \
              | jq .
  ```
- [ ] Note in PR description that `SWARM_CRON_SECRET` must be added to **both** GHE Actions secrets AND the App-Service env vars (same value).
- [ ] Commit: `feat(swarm-v3): GitHub-Actions cron workflow (every 5min)`

## Task 6: RunModeSelector + Drawer integration

- [ ] `features/swarm/components/team-library/run-mode-selector.tsx`:
  - Props: `{ value: RunMode, onChange: (mode: RunMode, cron?: string) => void }` with `type RunMode = 'once' | 'daily' | 'weekly' | 'custom'`.
  - 4 radio-style pills (Einmalig / Täglich 8 Uhr / Wöchentlich Mo 8 Uhr / Eigener Cron).
  - When `custom`: show inline `<input>` for cron expression with live `validateCron()` feedback.
  - Map preset choices to cron strings using `CRON_DAILY_8` / `CRON_WEEKLY_MON_8`.
- [ ] In `team-library-detail-drawer.tsx`:
  - State: `const [runMode, setRunMode] = useState<RunMode>('once'); const [cron, setCron] = useState('');`
  - Render `<RunModeSelector>` above the submit-button block.
  - Submit-button label: `runMode === 'once' ? 'Mit diesem Team starten' : 'Schedule anlegen'`.
  - On submit: if `once` → existing flow (call `onUseTemplate(id, values)`). If schedule → POST `/api/swarm/schedules` directly from the drawer with `{ template_id, name: template.name + ' (Auto)', cron_expression, input_values }`. Show success toast: `Schedule angelegt. Erste Ausführung: <next_run_at>`. Close drawer + modal, return to workspace-list.
- [ ] Commit: `feat(swarm-v3): drawer schedule-mode + run-mode-selector`

## Task 7: Mission-Resolver erweitern

- [ ] `mission-resolver.ts`: accept optional `extras` param. Resolver looks up `extras` BEFORE date-tokens for keys like `last_run_at`.
- [ ] No new tokens needed beyond the existing `{{now}}`/`{{now-7d}}`/`{{now+30d}}` family — `{{last_run_at}}` is just a path-lookup once `extras` is mixed into the values context.
- [ ] Commit: `feat(swarm-v3): mission-resolver akzeptiert extras (last_run_at)`

## Task 8: Build, push, PR, deploy, smoketest

- [ ] `npm run build` — compile + TS green
- [ ] Push, PR, squash-merge, prod deploy
- [ ] Smoketest:
  - Open BC-Market-Watch → Drawer → set Run-Mode `Wöchentlich Mo 8 Uhr` → submit → toast confirms `Schedule angelegt`
  - Verify in DB: `SELECT TOP 1 * FROM SwarmSchedules ORDER BY created_at DESC` shows the row with `next_run_at` ~next Monday 8 UTC
  - GitHub-Actions next tick fires (manual run via `workflow_dispatch`) → log shows `processed: 1`
  - SwarmWorkspaces has new row with `schedule_id` set
  - Run completes, `last_run_at` + `next_run_at` updated on the schedule
- [ ] Backlog-Item für M3a-2: Schedules-List-UI `/swarm/schedules` mit Enable/Disable/Delete
