# Release Notifications — Setup

Bei jedem Prod-Deploy (`workflow_dispatch` mit `environment=production`) bekommt jeder aktive Nutzer eine In-App-Bell-Notification pro PR, der seit dem letzten Prod-Deploy auf `main` gemerged wurde. Headline + Body werden via Azure Foundry aus PR-Titel/-Body/Dateien generiert (User-Sprache, kein Tech-Jargon). Klick öffnet den GHE-PR im neuen Tab.

## Komponenten

- **DB-Migration** [`shared/lib/db/migrations/037_release_notifications.sql`](../shared/lib/db/migrations/037_release_notifications.sql) — `ProdReleases`-Tabelle + Filtered-Unique-Index `UQ_Notifications_release_user_pr`.
- **API** `POST /api/notifications/release` — diffed `lastSha` ↔ aktueller SHA, fan-outed pro PR an alle aktiven `WorkspaceUsers`.
- **Workflow-Step** „Send release notifications" in `.github/workflows/deploy.yml`, nur im `deploy-production`-Job.
- **Source** `'release'` in der `Notifications`-Tabelle, `source_id = PR-Nummer`.

## Erstinbetriebnahme

### 1. Migration auf Prod fahren

```bash
# Cron-key bzw. Migration-Aufruf wie üblich gegen rsm-nxs-prd-8r2:
curl -X POST "https://rsm-nxs-prd-8r2.azurewebsites.net/api/migrate" \
  -H "x-auth-secret: <AUTH_SECRET aus Nexus-App/.env.local>"
```

Alternativ Migration 037 direkt via Azure SQL Management Studio ausführen.

### 2. App-Service-Env-Vars setzen (App `rsm-nxs-prd-8r2`)

| Name | Wert |
|---|---|
| `RELEASE_NOTIFY_API_KEY` | neu generierter Random-Key (z.B. `openssl rand -hex 32`) |
| `MODEL_RELEASE_SUMMARY` | optional — pinnt das Foundry-Modell. Leer lassen → fällt auf `BASE_CHAT_MODEL` zurück (gpt-5.4-1). |

`GITHUB_TOKEN` (oder `AUTH_GITHUB_TOKEN`) und `FEEDBACK_GITHUB_REPO` werden bereits vom Feedback-Cron genutzt — kein separater Eintrag nötig.

### 3. GitHub-Repo-Secret setzen

`Settings → Secrets → Actions → New repository secret`:

- Name: `RELEASE_NOTIFY_API_KEY`
- Wert: identisch mit dem App-Service-Env-Var aus Schritt 2

### 4. Smoke-Test

1. `gh workflow run deploy.yml -f environment=production` triggern.
2. Run abwarten — Step „Send release notifications" muss `HTTP 200` und im Body `"bootstrap":true` zeigen (erster Lauf, baseliniert nur den SHA).
3. Auf Prod via Test-Account einloggen → Bell zeigt 0.
4. Einen Test-PR mergen, erneut prod-deploy triggern.
5. Bell sollte 1 Notification pro aktivem User zeigen.

## Bootstrap-Verhalten

Beim allerersten Aufruf gibt es keinen `lastSha` in `ProdReleases` → der Endpoint speichert nur den aktuellen SHA als Baseline und sendet **keine** Notifications. Sonst würden alle User auf einmal eine Flut von Notifications für die letzten Wochen kriegen.

## Idempotenz

- `recordProdRelease` ist `IF NOT EXISTS … INSERT` — Re-Run mit demselben SHA tut nichts.
- Filtered-Unique-Index `UQ_Notifications_release_user_pr` plus `NOT EXISTS`-Subquery im Insert — Re-Run mit demselben SHA produziert keine Duplikat-Bell-Rows.
- Schlägt eine PR-Verarbeitung fehl, läuft die Schleife weiter; der neue Baseline-SHA wird trotzdem gespeichert. Bewusst, sonst hängt 1 kaputter PR jede zukünftige Notification auf. Den fehlgeschlagenen PR sieht man im Workflow-Log und kann ihn manuell nachschießen, indem man einmalig `recordProdRelease` rückgängig macht und neu triggert.

## Rate-Limit / Kosten

Pro Prod-Deploy ≈ 1-5 PRs × 1 Foundry-Call (gpt-5.4-1, ~1k Input-Tokens, ~50 Output) — kostenseitig vernachlässigbar gegenüber Chat/Knowledge-Workloads. GHE-API: 2 Calls pro PR (`get` + `listFiles`) — weit unter Rate-Limit selbst bei 50 PRs/Deploy.

## Targeting künftig einschränken

Heute fan-out an **alle** aktiven Workspace-User. Wenn das später zu laut wird:

- Pro Tile filtern: PR-Files mit `features/<tile>/…` matchen → nur User mit `WorkspaceTilePermissions(tile_key)` benachrichtigen.
- Pro User opt-out: Spalte `notify_releases BIT DEFAULT 1` auf `WorkspaceUsers` + `WHERE u.notify_releases = 1` im Fan-out.

Beides ist additiv, schlägt durch den Filtered-Unique-Index nicht in Bestandsdaten zurück.

## Troubleshooting

- **Workflow-Step zeigt `HTTP 500: RELEASE_NOTIFY_API_KEY not configured`** → Env-Var auf der Prod-App fehlt. Schritt 2.
- **`HTTP 401`** → GHE-Secret ≠ App-Service-Env-Var. Beide neu setzen, gleicher Wert.
- **`compareCommits failed`** → Wenn der `lastSha` in `ProdReleases` nicht mehr im Repo existiert (z.B. Force-Push auf main): einmalig `DELETE FROM ProdReleases WHERE deployed_sha = '<alterSha>'` — beim nächsten Deploy bootstrappt das Feature neu.
- **Headline-Qualität schlecht** → Foundry-Modell tauschen via `MODEL_RELEASE_SUMMARY` (z.B. ein größeres Modell), oder System-Prompt in [`shared/lib/release/summarize-release.ts`](../shared/lib/release/summarize-release.ts) nachschärfen.
