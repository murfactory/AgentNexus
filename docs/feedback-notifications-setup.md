# Feedback-Notifications — Setup Guide

Operations-Anleitung zur Inbetriebnahme. Code-Stand: PR `feature/feedback-issue-notifications`.

## 1. IT/Admin Microsoft 365

- Shared Mailbox `nexus-noreply@rsmmicrosoft.com` anlegen
- Azure App Registration "Nexus Mail Sender":
  - Application Permission `Mail.Send` (NICHT delegated)
  - Admin-Consent erteilen
  - Client-Secret erzeugen, Ablauf 24 Monate, Wert sicher übergeben
- Application Access Policy in Exchange Online (Exchange-Admin-PowerShell):
  ```powershell
  New-ApplicationAccessPolicy -AppId <client-id> `
    -PolicyScopeGroupId nexus-noreply@rsmmicrosoft.com `
    -AccessRight RestrictAccess `
    -Description "Nexus mail sender restricted to nexus-noreply mailbox"
  ```
  Ohne diese Policy könnte die App im Namen jeder Mailbox im Tenant senden — Pflicht-Schritt.
- (Empfohlen) SPF/DKIM-Setup für `rsmmicrosoft.com` inklusive nexus-noreply prüfen

## 2. App Service Konfiguration (Staging + Prod)

Neue Env-Vars setzen:

```
GRAPH_TENANT_ID=<tenant-uuid>
GRAPH_CLIENT_ID=<app-uuid>
GRAPH_CLIENT_SECRET=<secret>
GRAPH_SENDER_MAIL=nexus-noreply@rsmmicrosoft.com
FEEDBACK_CRON_API_KEY=<random-32-byte-hex, je Umgebung anders>
```

Generierung des Cron-Keys:
```bash
openssl rand -hex 32
```

## 3. GitHub Repo Secrets

In `RSM-Digital-Solutions/RSM-Solution-Nexus`:

- `FEEDBACK_CRON_API_KEY_PROD` ← derselbe Wert wie auf Prod-AppService
- `FEEDBACK_CRON_API_KEY_STG`  ← derselbe Wert wie auf Staging-AppService

## 4. DB-Migrationen

Nach Deploy:

```bash
# Staging
curl -X POST https://rsm-nxs-stg-4q7.azurewebsites.net/api/migrate \
  -H "x-auth: $AUTH_SECRET" \
  -d '{"migrations":["033_feedback_reports.sql","034_notifications.sql"]}'

# Prod
curl -X POST https://rsm-nxs-prd-8r2.azurewebsites.net/api/migrate \
  -H "x-auth: $AUTH_SECRET" \
  -d '{"migrations":["033_feedback_reports.sql","034_notifications.sql"]}'
```

## 5. Smoke Test (Prod)

1. In Nexus auf Prod einloggen mit beliebigem Account
2. Feedback-Widget öffnen, Test-Bug "Plan-Test E2E" einreichen
3. SQL gegen `nexus-prod`:
   ```sql
   SELECT TOP 1 issue_number, status FROM FeedbackReports ORDER BY created_at DESC;
   ```
4. Issue auf GHE manuell schließen
5. ```bash
   curl -X POST https://rsm-nxs-prd-8r2.azurewebsites.net/api/feedback/check-closed-issues \
     -H "x-api-key: $FEEDBACK_CRON_API_KEY"
   ```
   Erwartet: `{"ok":true,"stats":{"checked":>=1,"closed":1,"notified":1,"failed":0,"deletedOnGhe":0}}`
6. Test-Postfach prüfen — Mail kam an, nicht im Junk.
7. In Nexus: Glocke zeigt Badge `1`, Dropdown enthält Eintrag, Klick öffnet das Issue.

## 6. Rotation & Wartung

- Client-Secret rotieren ~22 Monate nach Anlage. Eintrag im persönlichen Erinnerungs-Tool / `schedule`-Agent.
- Bei Mail-Bounces: `notify_attempts` einsehen via SQL, betroffene Einträge ggf. zurücksetzen:
  ```sql
  UPDATE FeedbackReports SET notify_attempts = 0 WHERE id = '<uuid>';
  ```
- Bell-Polling: alle 60s pro eingeloggten User. Bei Last-Problemen Polling-Intervall in `shared/components/notification-bell.tsx` (`POLL_INTERVAL_MS`) hochsetzen.

## 7. Bekannte Einschränkungen (Phase 1)

- **Re-Open eines Issues nach Notification**: Kein erneutes Trigger — der Reporter wird einmal benachrichtigt. Falls eine erneute Test-Aufforderung gewünscht ist, manuell aus der DB einen neuen Report-Eintrag anlegen oder das Re-Open-Verhalten in einer Phase 2 implementieren.
- **Notifications-Inbox (Vollansicht)**: Aktuell nur das Dropdown mit unread (max 20). Eine eigene Inbox-Seite mit History/Read-Items kommt später wenn der Bedarf da ist.
- **Mail-Bounces**: Werden von MS Graph nicht aktiv ans Nexus zurückgemeldet. Bei systematischen Bounces im Postfach `nexus-noreply@rsmmicrosoft.com` prüfen.
