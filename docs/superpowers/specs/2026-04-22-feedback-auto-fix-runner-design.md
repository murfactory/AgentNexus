# Feedback Auto-Fix Runner — Design (Phase 2)

**Datum:** 2026-04-22
**Status:** Spec
**Scope:** Autonomer Worker auf bestehender Azure VM, der GHE-Feedback-Issues in `RSM-Digital-Solutions/RSM-Solution-Nexus` selbstständig analysiert, bei geeigneten Fällen fixt (Commit → PR → Auto-Merge → Staging + Prod Deploy) und bei zu großer Tragweite an einen Admin eskaliert. Zusätzlich Admin-Subpage zur Live-Beobachtung des Workers.
**Voraussetzung:** Phase 1 (Feedback Widget, live seit 2026-04-22) erzeugt Issues mit Labels `user-feedback` + `bug`/`feature-request`.

## Ziel

User-Feedback, das keine infrastrukturellen oder architektonischen Entscheidungen braucht, soll ohne menschliches Zutun in Prod landen. Admin muss nur noch hinschauen, wenn Kosten entstehen oder die App strukturell verändert wird. Ergebnisse sind für den Admin jederzeit live einsehbar — "was macht die VM gerade?".

## Nicht-Ziele

- Fixen von Issues in anderen Repos als `RSM-Digital-Solutions/RSM-Solution-Nexus` (Kunden-Repos, externe Projekte).
- Tests schreiben (Projekt hat keine Test-Suite — siehe CLAUDE.md).
- Neue Kachel in der `tile-registry.ts` (Worker-Dashboard liegt nur unter Admin-Subpage).
- Parallele Verarbeitung mehrerer Issues (seriell, ein Issue zur Zeit).
- Obsidian-/User-Memory-Updates vom VM aus (bleibt Mensch-Schritt).
- Automatisches Rollback bei fehlgeschlagenem Deploy (nur Incident-Kommentar).

## Architektur

```
GHE RSM-Solution-Nexus Issues
       │ (Label: user-feedback, ohne State-Label)
       ▼
┌──────────────────────────────────────────────────────┐
│ Azure VM dev-board-worker (bestehend, B4ms)          │
│ ┌──────────────────────────┐ ┌────────────────────┐  │
│ │ dev-board-worker.service │ │ feedback-worker    │  │
│ │ (bestehend, unberührt)   │ │ .service (NEU)     │  │
│ └──────────────────────────┘ └────────────────────┘  │
│                                       │              │
│        Poll(60s) → Claim(Label) → Claude Code CLI    │
│           │        │                                 │
│           │        ├─ proceed → Commit → PR → Merge  │
│           │        │             → Staging+Prod      │
│           │        └─ escalate → Kommentar + Label   │
│           │                                          │
│           └──── Events ────────────┐                 │
└───────────────────────────────────┬┴─────────────────┘
                                    │
                                    ▼
             Nexus App (rsm-nxs-prd-8r2 / rsm-nxs-stg-4q7)
             ├─ /api/feedback-worker/events (ingest)
             ├─ /api/feedback-worker/jobs + /:id/events (read)
             ├─ /api/feedback-worker/heartbeat
             ├─ DB: FeedbackWorkerJobs, FeedbackWorkerEvents, FeedbackWorkers
             └─ /admin/feedback-worker (Admin-only Subpage, Live-View)
```

## State-Machine (Labels als Single-Source-of-Truth)

Das GHE-Issue ist der kanonische State-Träger. Worker verlässt sich ausschließlich auf Labels (nicht auf DB-Status), damit manuelle Eingriffe via GHE-UI (Label setzen/entfernen) den Worker-Flow sofort beeinflussen.

```
user-feedback                         (von Phase 1 gesetzt, bleibt dauerhaft)
    │
    ▼
auto-fix-running                       (Worker claimt, während der Run läuft)
    │
    ├──► auto-fix-done                 (Fix erfolgreich gemergt + Prod-Deploy triggered)
    ├──► needs-human                   (Eskalation — Plan steht als Kommentar im Issue)
    └──► auto-fix-failed               (harter Fehler — 3× Retry oder unrecoverable)

approved-by-admin                     (manuell vom Admin gesetzt — Worker picked up einmal erneut,
                                       entfernt dabei needs-human, setzt wieder auto-fix-running)
```

**Worker-Pickup-Query (pseudocode):**
```
issues WHERE user-feedback
       AND NOT (auto-fix-running OR auto-fix-done OR auto-fix-failed)
       AND (NOT needs-human OR approved-by-admin)
       AND created_at < now() - 30s        # Grace period für Label-Race
ORDER BY created_at ASC
LIMIT 1
```

## Claude-Entscheidungsmatrix

Claude Code entscheidet in einem strukturierten ersten Output-Block, ob er fortfährt oder eskaliert.

**`escalate`** wenn irgendeines davon zutrifft:
- Neue `npm`-Dependency mit relevantem Lizenz- oder Kosten-Impact
- Neue Azure-Ressource nötig (Container App, DB-Tabelle, Blob, Function, Foundry-Modell, Search-Index, etc.)
- Neues Top-Level-Feature (neue Route unter `app/[locale]/<neu>/`, neue Kachel in `tile-registry.ts`)
- Grundlegende Architektur-Änderung an bestehendem Feature (Breaking API, Auth-Modell-Change, DB-Schema-Refactor)
- Neue DB-Migration mit Datenmodell-Änderung (reine Index/Kommentar-Migration ist OK zum proceed)
- Claude hält sich selbst für unsicher oder kann das Problem ohne mehr Kontext nicht beurteilen

**`proceed`** sonst. Fix muss minimal und scope-treu sein; keine ungefragten Refactorings.

## Worker-Flow (ein Durchgang)

```
1. heartbeat()                                          → Nexus-API
2. pending = listIssues(labels=[user-feedback], exclude=[auto-fix-*, needs-human])
3. for issue in pending (seriell):
     a. if selfLoopGuard(issue): label += needs-human; continue
     b. addLabel(issue, "auto-fix-running")
     c. emit("job-claimed", issue)
     d. prompt = buildPrompt(issue)                      (siehe Prompt-Template)
     e. out = runClaudeCode(prompt)                      (mit Timeout + Event-Stream)
     f. decision = parseFirstJson(out)
     g. if decision == "escalate":
          comment(issue, renderEscalation(decision, finalPlanJson))
          setLabels(issue, -auto-fix-running, +needs-human)
          emit("escalated")
          continue
     h. if decision == "proceed":
          if no changes staged in worktree:
              setLabels(issue, -auto-fix-running, +auto-fix-failed)
              emit("failed", reason="no changes produced")
              continue
          branch = "auto-fix/issue-<n>-<slug>"
          pushBranch(branch)
          pr = createPR(branch, title="🤖 auto-fix #<n>: <title>", body=...)
          emit("pr-created", pr)
          waitForCI(pr)                                  (timeout: 15 min)
          if CI failed: comment, setLabels(-running, +auto-fix-failed); continue
          mergePR(pr, method=squash)
          triggerDeploy(environment=production)
          comment(issue, "Gefixt in <commit>. Deploy-Run: <url>. PR: <url>.")
          setLabels(issue, -auto-fix-running, +auto-fix-done)
          emit("done")
```

### Self-Loop-Guard

Verhindert, dass ein kaputter Auto-Fix sich selbst durch neu einkommendes Feedback endlos nachbastelt.

- Vor dem Claimen: Prüfe letzte 10 `auto-fix-done`-Issues der letzten 24 h.
- Extrahiere deren veränderte Dateien aus dem Merge-Commit.
- Falls das aktuelle Issue-Body auf dieselben Dateien (Pfad-Substring-Match oder URL der Seite, die ein vorheriger Fix verändert hat) hinweist → direkt `needs-human` mit Kommentar "Möglicher Self-Loop — bitte manuell prüfen."

### Circuit-Breaker

- Worker führt rollendes Fenster der letzten 3 Runs.
- Sind alle 3 im Status `auto-fix-failed` → Worker pausiert für 1 h, setzt einen Kommentar auf das pinned Health-Issue "Worker pausiert nach 3 Fehlern — Start um <ts>", emittet `worker-paused` Event.

## Claude-Prompt-Template

Einzelner CLI-Call; Claude erzeugt sowohl Analyse als auch Fix in derselben Session.

```markdown
Du bist der Feedback-Auto-Fix-Runner für das interne RSM-Tool "Solution Nexus".

## Issue
- Nummer: #<n>
- Titel: <title>
- Labels: user-feedback, <bug|feature-request>

## Issue-Body
<full body including User, Timestamp, Beschreibung, Screenshot-URL, Kontext-Block, Console-Logs>

## Repo-Kontext
Du arbeitest im aktuellen Verzeichnis `<repo-path>`. Lies `CLAUDE.md` im Root — dort stehen verbindliche Projekt-Konventionen (Page-Layout-Contract, i18n-Regeln, Git-Workflow, Konventionen für Features/Shared/API).

Falls zu dem betroffenen Feature eine Doku unter `docs/features/<name>.md` existiert, lies sie vor dem Fix.

## Ablauf

### Schritt 1 — ANALYSE (PFLICHT, erster Output)

Gib als ALLERERSTES einen einzeiligen JSON-Block aus zwischen diesen Markern:
<<<DECISION>>>
{"decision":"proceed"|"escalate","reason":"<max 200 chars>","plan":"<max 500 chars>"}
<<<END>>>

Eskaliere ("escalate"), wenn irgendeines zutrifft:
- Neue npm-Dependency mit relevantem Lizenz- oder Kosten-Impact
- Neue Azure-Ressource nötig (Container App, DB-Tabelle, Blob, Function, AI Foundry Modell, Search-Index …)
- Neues Top-Level-Feature (neue Route unter `app/[locale]/<neu>/`, neue Kachel in `tile-registry.ts`)
- Grundlegende Architektur-Änderung (Breaking API, Auth-Modell-Change, DB-Schema-Refactor)
- Neue DB-Migration mit Datenmodell-Änderung
- Du bist dir unsicher über Korrektheit oder Scope

### Schritt 2 — wenn "proceed"

Implementiere den Fix minimal und scope-treu:
- Nur Code ändern, der zum Issue gehört
- Keine ungefragten Refactorings
- Keine neuen Tests (Projekt hat keine Test-Suite)
- Falls `docs/features/<feature>.md` existiert und betroffen: im gleichen Schritt aktualisieren
- Am Ende genau einen `git commit` mit Message: `fix(auto-feedback): <issue-title-trimmed-100> (#<n>)` oder `feat(auto-feedback): …` bei Feature-Wunsch
- Pushe den Branch NICHT — das erledigt der Worker

### Schritt 3 — wenn "escalate"

Verändere KEINEN Code. Schreibe stattdessen als LETZTEN Output einen zweiten JSON-Block:
<<<PLAN>>>
{"plan":"<detaillierter Plan, was du tun würdest, markdown-ok>","risk":"<worauf Admin achten sollte>","estimated_scope":"S|M|L","requires":["list","of","new","things"]}
<<<END>>>

## Harte Regeln
- Niemals `CLAUDE.md`, `package.json`-Dependencies, `shared/lib/db/migrations/*` oder `.github/workflows/*` ohne Eskalation ändern.
- Niemals `console.log` im Prod-Code hinterlassen.
- i18n: User-facing Strings müssen DE + EN in `messages/{de,en}.json` haben.
```

## PR-Konvention

- **Branch:** `auto-fix/issue-<n>-<slug>` — slug aus `<issue-title>` lowercased, umlaut-replaced (`ä→ae`), non-alphanumeric→`-`, trimmed, max 40 chars
- **PR-Titel:** `🤖 auto-fix #<n>: <original-issue-title>` (gekürzt auf 90 chars)
- **PR-Body-Template:**
  ```markdown
  Closes #<n>
  
  ## Plan
  <Claude's Plan-String aus dem DECISION-JSON>
  
  ## Änderungen
  <Liste der veränderten Dateien + LoC-Diff-Summe>
  
  ## Commit
  <commit-sha> — <commit-message>
  
  ---
  🤖 Auto-merged by [feedback-worker](/admin/feedback-worker). Deploy: Staging automatisch, Prod manuell-getriggert.
  ```
- **PR-Labels:** `auto-fix` + `user-feedback` + originales `bug`/`feature-request`
- **Merge-Methode:** Squash, Auto-Delete-Branch nach Merge
- **Author-Identity:** `Feedback Worker <feedback-worker@rsm>` via `git config user.name/email` im Service

## Sicherheit & Grenzen

| Schutz | Umsetzung |
|---|---|
| Duplikat-Verarbeitung | State-Labels auf dem Issue (kein Lock in DB) |
| Gleichzeitige Runs | Service ist single-threaded, eine Issue zur Zeit |
| Self-Loop | Worker prüft vor Claim, ob dieses Feedback auf Files zielt, die ein Auto-Fix der letzten 24 h angefasst hat |
| Claude-Timeout | Soft 30 min (Kill nur wenn kein neuer Output in 5 min), Hard 60 min |
| Claude-Abbruch | `--max-turns 50` |
| Dauerhafte Fehler | Circuit-Breaker: 3× `auto-fix-failed` in Folge → Worker pausiert 1 h |
| Kill-Switch | Env `FEEDBACK_WORKER_ENABLED=false` → Worker pollt weiter, verarbeitet aber nichts |
| Claude-Autonomie | `--permission-mode bypassPermissions` + `.claude/settings.json` Allowlist im Repo (`Read`, `Edit`, `Write`, `Glob`, `Grep`, `Bash(git:*\|npm:*\|gh:*)`, `WebFetch`) |
| Scope-Beschränkung | Nur `RSM-Digital-Solutions/RSM-Solution-Nexus`, via Env fest |
| Harte Blocklist im Prompt | `CLAUDE.md`, `package.json`-Deps, `shared/lib/db/migrations/*`, `.github/workflows/*` nicht ohne Eskalation |

## API (Nexus App)

### `POST /api/feedback-worker/events`

- Auth: Bearer-Token `FEEDBACK_WORKER_API_KEY` (shared secret, auf Azure App Service gesetzt)
- Body (JSON):
  ```json
  {
    "workerId": "feedback-vm-01",
    "issueNumber": 42,
    "issueTitle": "…",
    "event": "job-claimed|analysis-started|decision|claude-output|commit|pushed|pr-created|ci-passed|merged|deploy-triggered|done|failed|escalated|worker-paused",
    "message": "short human-readable",
    "payload": { "decision": "proceed", "prUrl": "…" … },
    "timestamp": "ISO-8601"
  }
  ```
- Verhalten: Legt Job-Row an (INSERT IF NOT EXISTS by issueNumber + workerId, open job) oder aktualisiert sie. Event-Row immer eingefügt.
- Response: `{ "ok": true, "jobId": "<uuid>" }`

### `POST /api/feedback-worker/heartbeat`

- Auth: gleicher Key
- Body: `{ "workerId": "…", "status": "idle|running|paused", "metadata": { … } }`
- Upsert in `FeedbackWorkers`-Tabelle.

### `GET /api/feedback-worker/jobs`

- Auth: `auth()` + `session.user.role === "admin"` (gleiches Muster wie bestehende Admin-Routes)
- Query: `?limit=50&status=running|done|escalated|failed&from=<iso>`
- Response: Array von Jobs mit grundlegenden Feldern + `lastEventType` + `lastEventAt`.

### `GET /api/feedback-worker/jobs/:id/events`

- Auth: admin
- Response: chronologische Events zum Job, inkl. `payload`.

### `GET /api/feedback-worker/workers`

- Auth: admin
- Response: Liste aller Worker inkl. `lastHeartbeat` und abgeleitetem `online` (true wenn Heartbeat jünger als 2 min).

## DB-Schema (Migration `025_feedback_worker.sql`)

```sql
-- FeedbackWorkers
CREATE TABLE FeedbackWorkers (
    worker_id NVARCHAR(100) PRIMARY KEY,
    hostname NVARCHAR(255),
    last_heartbeat DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    status NVARCHAR(20) NOT NULL DEFAULT 'idle',          -- idle|running|paused
    registered_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    metadata NVARCHAR(MAX)
);

-- FeedbackWorkerJobs (one row per issue-run)
CREATE TABLE FeedbackWorkerJobs (
    id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    issue_number INT NOT NULL,
    issue_title NVARCHAR(500) NOT NULL,
    issue_url NVARCHAR(500),
    worker_id NVARCHAR(100) NOT NULL,
    status NVARCHAR(20) NOT NULL DEFAULT 'running',       -- running|done|escalated|failed
    decision NVARCHAR(20),                                 -- proceed|escalate|null
    started_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    finished_at DATETIME2,
    pr_url NVARCHAR(500),
    merge_commit NVARCHAR(100),
    deploy_run_url NVARCHAR(500),
    error NVARCHAR(MAX),
    INDEX ix_jobs_issue (issue_number),
    INDEX ix_jobs_started (started_at DESC)
);

-- FeedbackWorkerEvents (append-only timeline)
CREATE TABLE FeedbackWorkerEvents (
    id BIGINT IDENTITY PRIMARY KEY,
    job_id UNIQUEIDENTIFIER NOT NULL REFERENCES FeedbackWorkerJobs(id),
    event_type NVARCHAR(50) NOT NULL,
    message NVARCHAR(MAX),
    payload NVARCHAR(MAX),                                 -- JSON
    created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    INDEX ix_events_job (job_id, created_at)
);
```

Keine Fremdschlüssel zu `user-feedback`-Issues (die leben auf GHE, nicht in der DB).

## Admin-Dashboard (M2)

**Route:** `/admin/feedback-worker` — via bestehendem Admin-Link in der TopBar (Task aus 2026-04-22 "TopBar Page-Layout Contract", `top-bar-settings-button.tsx` rendert Admin-Zugang). Innerhalb von `/admin/` neben bestehenden Admin-Subpages.

**Layout (admin-only, TopBar mit `usePageTitle("Feedback Worker")`):**

- **Header-Strip** (links): Worker-Online-Status (grüner/roter Punkt + `last heartbeat 12s ago`), Kill-Switch-Zustand (env-gelesen über API), Pause-Status (Circuit-Breaker active?).
- **Zweispaltig:**
  - **Links (Jobs-Liste):** Paginierte Liste, neueste zuerst. Pro Zeile: Status-Badge (`running`/`done`/`escalated`/`failed`), Issue-`#<n>`, Titel, Laufzeit, Duration. Klick selektiert Job.
  - **Rechts (Job-Detail):** 
    - Kopf: Issue-Titel + Link → GHE, Status, PR-Link (falls vorhanden), Deploy-Link (falls vorhanden)
    - Timeline-View der Events: vertikale Liste, pro Event ein Eintrag (Zeit + Typ-Badge + Message), Claude-Output-Events (`claude-output`) als zusammenklappbares Code-Block-Preview (letzte 20 Zeilen)
    - Footer: Dauer, Token-Usage falls Claude das rausreicht

**Refresh-Verhalten:**
- Running-Job ausgewählt → Polling `/jobs/:id/events?since=<lastId>` alle 3 s (incremental)
- Sonst alle 10 s Jobs-Liste
- Worker-Online-Status Polling alle 10 s

**UI-Komponenten:**

- `features/feedback-worker/components/worker-status-strip.tsx` — Online + Kill-Switch + Pause
- `features/feedback-worker/components/job-list.tsx` — Liste mit Auto-Refresh
- `features/feedback-worker/components/job-detail.tsx` — Detail + Timeline
- `features/feedback-worker/components/event-timeline.tsx` — scrollbare Event-Liste
- `features/feedback-worker/lib/db-client.ts` — Server-seitige DB-Access-Funktionen
- `features/feedback-worker/lib/types.ts` — Shared Types

## Worker-Dateien (auf dem VM + im Repo)

**Im Repo (`scripts/feedback-worker/`):**

- `worker.mjs` — Haupt-Entrypoint mit Poll-Loop, Claude-Invocation, Git/Gh-Integration, Event-Emitter
- `lib/github-issues.mjs` — Thin Wrapper um `gh issue list|view|label|comment` (bzw. direkter Octokit-Aufruf) für Pickup/State-Änderungen
- `lib/claude-runner.mjs` — Spawn mit Timeout + Heartbeat + Output-Parsing (DECISION / PLAN Marker)
- `lib/git-ops.mjs` — Branch anlegen, commit, push via `gh`
- `lib/event-emitter.mjs` — POST an `/api/feedback-worker/events`, queued + retry bei Netzwerk-Fehler
- `lib/slugify.mjs` — Branch-Slug-Erzeugung
- `lib/self-loop-guard.mjs` — Analyse vergangener Fixes
- `feedback-worker.service.template` — systemd-Unit
- `.env.example` — alle Env-Vars mit Kommentaren
- `README.md` — Install-Steps analog zu `dev-board-worker/README.md`

**Im Repo (Runtime-Konfig für Claude im Worker-Kontext):**

- `.claude/settings.json` — Allowlist / bypassPermissions nur wenn vom Worker über Env gesetzt (existiert evtl. schon für dev-board; Konflikt vermeiden)

**Nicht im Repo (auf der VM):**

- `/etc/feedback-worker.env` — mit Secrets
- `/etc/systemd/system/feedback-worker.service` — von Template instanziert
- `/var/log/feedback-worker.log` — journald-Logs

## Konfiguration (Env)

| Var | Ort | Zweck |
|---|---|---|
| `FEEDBACK_WORKER_ENABLED` | VM | Kill-Switch (true/false) |
| `FEEDBACK_WORKER_POLL_INTERVAL_MS` | VM | Default 60000 |
| `FEEDBACK_WORKER_CLAUDE_SOFT_TIMEOUT_MS` | VM | Default 1800000 (30 min) |
| `FEEDBACK_WORKER_CLAUDE_HARD_TIMEOUT_MS` | VM | Default 3600000 (60 min) |
| `FEEDBACK_WORKER_CLAUDE_STALL_MS` | VM | Default 300000 (5 min ohne Output → Soft-Kill) |
| `FEEDBACK_WORKER_MAX_TURNS` | VM | Default 50 |
| `FEEDBACK_WORKER_API_URL` | VM | z.B. https://rsm-nxs-prd-8r2.azurewebsites.net |
| `FEEDBACK_WORKER_API_KEY` | VM + App Service | Shared Secret |
| `FEEDBACK_GITHUB_REPO` | VM | `RSM-Digital-Solutions/RSM-Solution-Nexus` |
| `WORKER_ID` | VM | Default `feedback-vm-01` |
| `ANTHROPIC_AUTH_TOKEN` | VM | bestehend aus dev-board-worker-Setup |
| `GH_TOKEN` | VM | PAT mit `repo`-Scope |
| `LOCAL_REPO_PATH` | VM | z.B. `/home/azureuser/repos/RSM-Solution-Nexus` |

Keine neuen Env-Vars in der Next.js-App außer `FEEDBACK_WORKER_API_KEY`.

## Milestones

### M1 — Worker Core (eigener PR)

**Scope:** End-to-end Auto-Fix ohne Admin-Dashboard. Minimal sichtbare Observability nur über:
- Event-POST schon implementiert (damit M2 später nur UI ergänzt)
- DB-Migration 025 schon eingespielt (damit Event-Ingest funktioniert)
- Events landen in DB, aber keine UI zum Anschauen (nur `SELECT` in Azure Data Studio / via `/api/feedback-worker/jobs` mit Postman)

**Liefer-Umfang:**
- DB-Migration `025_feedback_worker.sql`
- API-Routes: `POST /events`, `POST /heartbeat`
- Worker-Code in `scripts/feedback-worker/`
- systemd-Unit + README mit Install-Schritten auf bestehender VM
- Manueller Deploy auf die VM durch Admin (nicht automatisiert — gleich wie dev-board-worker)
- Smoke-Test: ein Test-Issue erzeugen, beobachten, Issue wird gefixt oder eskaliert, Labels korrekt gesetzt

**Nicht in M1:**
- Admin-UI zum Draufschauen
- `GET /jobs` und `GET /jobs/:id/events` können bereits implementiert sein (sind einfach), UI-Page kommt erst in M2

### M2 — Admin-Dashboard (eigener PR)

**Scope:** Die Live-View.

**Liefer-Umfang:**
- `GET`-Routes (falls nicht schon in M1 enthalten)
- Admin-Subpage unter `/admin/feedback-worker` mit Status-Strip + Jobs-Liste + Job-Detail/Timeline
- Polling-basiert (3 s / 10 s), kein SSE in V1
- i18n-Strings DE + EN für UI
- Linking vom TopBar-Settings-Dropdown oder bestehender Admin-Nav (wird in der Impl konkret festgelegt)

## Testing

Keine Unit-Tests (Projekt-Konvention). Verifikation:

**M1 Smoke-Test:**

1. Deploy Worker-Code + Migration + API auf Prod
2. Feedback-Widget auf Prod öffnen, einfachen Bug melden (z.B. Typo in einer i18n-String-Datei) — Issue wird von Phase 1 angelegt
3. Innerhalb ≤2 min: Issue bekommt Label `auto-fix-running`, dann `auto-fix-done` mit Kommentar + PR + Deploy-Link
4. Auf Prod verifizieren dass Fix deployt ist
5. Zweites Issue mit Eskalations-Trigger (z.B. "Bitte füg eine neue Azure-Datenbank hinzu") → `needs-human` + Kommentar mit Plan, kein Code-Change

**M2 Verifikation:**

- Admin-Subpage aufrufen, Worker-Online-Status sichtbar, die beiden M1-Jobs in der Liste, Klick → Timeline mit Events lückenlos, letzte Claude-Output-Zeilen sichtbar
- Kill-Switch-Env umschalten, innerhalb 10 s in der UI reflektiert
- Laufendes Issue → Detail-Polling zeigt neue Events ohne manuellen Reload

## Offene Punkte (bewusst offen gelassen)

- **Token-Budget-Alarm:** Claude Code CLI reportet Token-Usage. Wir loggen sie im Event, aber kein hartes Tages-Limit — das Memory-Feedback sagt "Nur Azure Foundry Modelle", d. h. Kosten fallen über Foundry-Quota an und werden dort getracked, nicht hier.
- **Obsidian-Integration:** Der Worker schreibt nicht in den Vault. Bei Bedarf später via Push-Service nachrüsten.
- **Health-Issue als Stats-Sammler:** Nicht in M1 — statt dessen kann der Admin im Dashboard jederzeit über die letzten N Runs scrollen. Falls gewünscht, kann der Worker nachträglich einen täglichen Summary-Comment auf einem pinned Issue hinterlassen.
- **Rollback bei kaputtem Prod-Deploy:** Nicht automatisiert. Admin muss manuell rückrollen. Der Fix-Commit ist durch PR-Label + Commit-Prefix leicht identifizierbar.

## Referenzen

- Phase 1 Spec: `docs/superpowers/specs/2026-04-21-feedback-widget-design.md`
- Bestehende VM-Worker-Referenz: `scripts/dev-board-worker/README.md`, `scripts/dev-board-worker/worker.mjs`
- Deploy-Workflow: `gh workflow run deploy.yml -f environment=production`
- Projekt-Konventionen: `CLAUDE.md` im Repo-Root
