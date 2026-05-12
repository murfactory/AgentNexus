# RSM Solution Nexus — Projekt-Instruktionen

## Git-Workflow

**IMMER auf einem Feature-Branch arbeiten, NIE direkt auf main committen.**

1. Zu Beginn jeder Aufgabe: `git checkout -b <branch-name>` von aktuellem `main`
2. Branch-Namenskonvention:
   - Features: `feature/<feature-name>`
   - Fixes: `fix/<beschreibung>`
   - Verbesserungen: `improve/<feature-name>`
3. Alle Commits auf dem Feature-Branch
4. Am Ende: PR erstellen, mergen, zurück auf main

### Deployment nach Merge

**Push auf main deployt NUR nach Staging automatisch. Für Prod muss nach jedem Merge in main manuell getriggert werden:**

```bash
gh workflow run deploy.yml -f environment=production
```

Alternativ via GitHub-Web: Actions → "Deploy to Azure" → "Run workflow" → Branch `main`, Environment `production`.

Gilt auch für kleine Fixes — prod bleibt sonst zurück. Vor dem Prod-Deploy ggf. DB-Migrationen durchführen (siehe `scripts/combined-migrations.sql` oder einzeln aus `shared/lib/db/migrations/`).

## Projekt-Struktur

- **App Router**: `app/[locale]/` — Next.js 15 mit i18n (next-intl, Locales: de/en)
- **Features**: `features/<name>/` — Jedes Feature hat eigene `components/`, `lib/`, ggf. `types/`
- **Shared**: `shared/` — Geteilte Libs (`db/`, `ai/`, `tools/`, `hooks/`, `services/`), UI-Komponenten (`components/ui/`)
- **API Routes**: `app/api/` — REST-Endpoints
- **DB**: Azure SQL (MSSQL), Migrationen in `shared/lib/db/migrations/` (nummeriert)

## Features

| Feature | Pfad | Route | Beschreibung |
|---|---|---|---|
| Swarm Command Center | `features/swarm/` | `/swarm` | Multi-Agent Orchestrierung (V1 + V2) |
| AL-App Factory | `features/al-app-factory/` | `/al-app-factory` | BC AL-App Generator |
| DevOps | `features/devops/` | `/devops` | Azure DevOps Integration |
| Dev Board | `features/dev-board/` | `/dev-board` | Kanban Board |
| Knowledge Base | `features/knowledge/` | `/knowledge` | RAG-basierte Wissensdatenbank |
| Doc Generator | `features/doc-generator/` | `/doc-generator` | BRD/SVD Dokument-Generator |
| Agents | `features/agents/` | `/agents` | LangGraph Agent Sessions |
| Workspace | `features/workspace/` | `/workspace` | Persönliches Dashboard: Todos & Notes (per-User, visibility `personal`/`shared`), geteilte Kundenprojekte (Tabelle `Projects` — UUID-PK, seit Migration 029 vereinheitlicht mit Projektplaner/Resource-Planner), Work Packages, Time-Tracking, Team & Capacity. Kein Multi-Tenant-Boundary. |
| Resource Planner | `features/resource-planner/` | `/resource-planner` | Wöchentliche Ressourcen-Allokation (Gantt) für Manager und PMs |
| Projektplaner | `features/projektplaner/` | `/projektplaner` | ERP-Projektplan mit 5 Phasen + PPT-Weekly-Status-Export |

## Tech Stack

- **Framework**: Next.js 15 (App Router, TypeScript, Tailwind CSS v4)
- **Auth**: NextAuth v5 mit Microsoft Entra ID
- **DB**: Azure SQL via `mssql` npm package, Singleton Pool (`shared/lib/db/sql-client.ts`)
- **AI**: Vercel AI SDK (`ai` package), Azure AI Foundry deployments only — Endpoint/Key resolve via `AZURE_OPENAI_ENDPOINT` / `AZURE_OPENAI_API_KEY`. Modelle pro Feature über `MODEL_*` Env-Vars steuerbar; im Code immer `getModelFor(feature)` aus [shared/config/defaults.ts](shared/config/defaults.ts) statt hartcodierter Deployment-Namen. Direct OpenAI/Anthropic/Z.ai sind verboten (DSGVO/Datenresidency).
- **UI**: Tailwind CSS, Radix UI Primitives (`shared/components/ui/`), Lucide Icons
- **Hosting**: Azure App Service
- **i18n**: next-intl (de/en)

## Konventionen

- Alle UI-Texte auf Deutsch (User-facing), Code/Kommentare auf Englisch
- Dark Theme: `bg-[#0B1120]` (Hintergrund), `bg-[#1a1d21]` (Cards), `border-[#2d3136]` (Borders)
- API Routes: Auth-Check via `auth()` aus `@/auth`, Tile-Access via `requireTileAccess()`
- DB JSON-Spalten: `NVARCHAR(MAX)`, immer mit `parseJson()` Helper parsen
- Keine Test-Suite vorhanden — Verifikation via Dev Server und manuelle Tests

## Page-Layout Contract

Diese Regeln gelten verbindlich für **jede neue Page und Subpage**. Sie sichern ein einheitliches Erscheinungsbild ohne pro Feature neu erfunden werden zu müssen. Wer sie bricht, schafft Inkonsistenz mit dem Rest der App. Spec: [docs/superpowers/specs/2026-04-22-consistent-top-bar-design.md](docs/superpowers/specs/2026-04-22-consistent-top-bar-design.md)

1. **Keine eigenen Header-Aktionen.** Back-Button, Settings-Button und User-Anzeige werden global von [shared/components/top-bar.tsx](shared/components/top-bar.tsx) gerendert. Pages dürfen keine eigenen `Link href="/settings"`, `ArrowLeft`-Back-Buttons o.ä. im Page-Header rendern.
2. **Page-Titel via Hook.** Den Titel im TopBar-Center setzen über `usePageTitle("Knowledge Base")` (Client-Components) oder `<PageTitle title={t("Foo.title")} />` (Server-Components). Beide aus [shared/components/page-title.tsx](shared/components/page-title.tsx).
3. **Volle Seitenbreite.** Pages dürfen keinen Outer-Wrapper mit `max-w-4xl mx-auto` o.ä. haben. Padding (`p-6`) ist OK. Interne Sub-Blocks (z.B. ein Lese-Text, ein schmales Formular) dürfen sich selbst begrenzen.
4. **Kein eigenes `min-h-screen` + `bg-[#0B1120]`.** Beides liefert das Locale-Layout. Pages, die eine Mindesthöhe brauchen, nutzen `min-h-[calc(100vh-3.5rem-2.5rem)]` (TopBar = 3.5rem, FeedbackFooter = 2.5rem).
5. **Full-Screen-Shells subtrahieren TopBar UND Footer.** Dashboards, die den sichtbaren Bereich komplett einnehmen (Diagram Generator, Agents, AL-App Factory, Doc Generator, Swarm, Flow Editor, Settings), nutzen `h-[calc(100vh-3.5rem-2.5rem)]` — nie nur `-3.5rem`, sonst liegen sie unter dem fixen FeedbackFooter. Der Footer selbst wird global von [features/feedback/components/feedback-footer.tsx](features/feedback/components/feedback-footer.tsx) gerendert; Pages dürfen ihn nicht duplizieren oder überdecken.
6. **URL-Konvention: Plural für Listen UND Details.** `/feature/items` (Liste) + `/feature/items/[id]` (Detail). Niemals `/feature/item/[id]`. Damit funktioniert Parent-Route-Ableitung (`/feature/items/[id]` → `/feature/items`) automatisch.
7. **Admin-only Pages**: Server-seitiger Schutz im API-Endpoint UND im Page-Component (`accessDenied`-Screen). Der Settings-Button im TopBar ist nur defense-in-depth (wird bei `role !== admin` ausgeblendet), nie der einzige Schutz.

## Testing im Browser

### Umgebungen

| Umgebung | URL | DB |
|---|---|---|
| Lokal | `http://localhost:3000` | nexus-prod (via .env.local) |
| Staging | `https://rsm-nxs-stg-4q7.azurewebsites.net` | nexus-staging |
| Production | `https://rsm-nxs-prd-8r2.azurewebsites.net` | nexus-prod |

### Auth-Modi

- **Lokal (`SKIP_AUTH=true`):** Kein Login nötig, Auth wird übersprungen
- **Test-Account:** Email `test@rsm-nexus.dev`, Passwort aus `TEST_ACCOUNT_PASSWORD` Env-Variable (Standard: `NexusTest2026!`). Login via `/api/auth/signin` → "Sign in with Test Account". Der Test-Account bekommt automatisch die Rolle `admin`.
- **Entra ID:** Produktiver Login über Microsoft Entra ID

### Automatisierte Screenshots (Playwright)

```bash
# Lokal (dev server muss laufen)
node test-login.mjs http://localhost:3000

# Gegen Staging
node test-login.mjs https://rsm-nxs-stg-4q7.azurewebsites.net

# Mit custom Passwort
node test-login.mjs http://localhost:3000 MeinPasswort123
```

Screenshots landen in `screenshots/`. Getestete Routen: Dashboard, Factory, Knowledge, Dev Board, Agents, DevOps, AL-App Factory.

### DB-Migrationen

Migrationen in `shared/lib/db/migrations/` müssen manuell auf der Ziel-DB ausgeführt werden (kein Auto-Runner). Verbindung via Azure SQL Management Studio, Azure Data Studio oder `sqlcmd`.

## Arbeitsweise

- Vor dem Coden: Feature-Verzeichnis lesen und den aktuellen Stand verstehen
- Scope einhalten: Nur das angefragte Feature bearbeiten, keine ungefragten Refactorings
- Bei umfangreichen Aufgaben: Erst einen Plan erstellen und bestätigen lassen

## graphify

This project has a graphify knowledge graph at `graphify-out/`. It maps every code symbol and design-spec concept into one navigable graph and gives architecture answers in ~23k tokens instead of ~600k (26x reduction). `.graphifyignore` controls scope; `manifest.json` is committed so `--update` works across machines.

Rules for Claude (auto-applied via this section):
- Before answering architecture or codebase questions, read `graphify-out/GRAPH_REPORT.md` for god nodes, communities, and hyperedges
- **Auto-refresh runs after every Claude Code session** via the `Stop` hook in [.claude/settings.json](.claude/settings.json) → [scripts/claude-stop-hook-graphify.sh](scripts/claude-stop-hook-graphify.sh). The hook runs `graphify update .` (AST-only, free), and if `graphify-out/` changed it auto-commits as `chore(graphify): auto-refresh after Claude session`. **You do not need to run anything yourself for code-only changes** — just code, push, the hook handles the rest.
- **Doc-side edges still need a manual LLM pass.** If you changed `*.md` files (specs/plans/docs) in the branch, run `/graphify --update .` in Claude Code before opening the PR. The Stop hook prints a hint to stderr when *.md files are dirty.
- `npm run pr` is still the recommended PR opener (it does the same AST refresh + opens the PR via `gh`), but the auto-Stop-hook makes a forgotten refresh harmless. Use `gh pr create` directly only if `npm run pr` fails.

Onboarding (each developer, once per machine):
1. `pip install graphifyy` (Python 3.10+). On Windows, the bash PATH may not pick up the install — that's fine, our scripts fall back to `python -m graphify` and common Windows install paths (`C:\Python314\python.exe` etc.).
2. From repo root: `npm run graph:hooks` — installs the local `pre-push` git hook that blocks pushes when `graphify-out/` is uncommitted. Belt-and-braces with the Claude Stop hook above.
3. Optional: `graphify claude install` — registers a PreToolUse hook so this CLAUDE.md section auto-applies in your Claude Code sessions even when this file is not loaded.
