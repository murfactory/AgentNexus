# Feedback-Issue Notifications — Design

**Datum:** 2026-04-27
**Status:** Spec
**Branch:** `feature/feedback-issue-notifications`

## Problem

Wenn jemand über das Feedback-Widget einen Bug oder Feature-Wunsch meldet, entsteht ein GHE-Issue. Aktuell wird das Issue mit dem PAT von Jonas Merfeld angelegt, deshalb erscheint Jonas als Autor — egal wer eingeloggt ist. Wichtiger: Wenn das Issue später geschlossen wird, erfährt der ursprüngliche Reporter davon nichts und wird nicht zum Testen aufgefordert.

## Nicht-Ziele

- Den eingeloggten Nexus-User als echten GHE-Issue-Autor setzen — die Nexus-User sind Entra-Konten, keine GHE-Accounts. Status quo (`GITHUB_TOKEN` = User-PAT von Jonas) bleibt bestehen.
- Push-Benachrichtigungen via Service Worker
- Notification-Settings pro User (Source-Filter, Mute etc.)
- Mail-Digest (gebündelte Mail 1×/Tag) — pro-Event-Mail reicht

## Lösung — High-Level

Drei Bausteine:

1. **Persistenz**: Feedback-Reports werden in einer neuen Tabelle gespeichert (Mapping `issue_number ↔ reporter`), damit wir wissen, wem wir später schreiben müssen.
2. **Polling**: Ein Cron-Job alle 4 Stunden prüft offene Reports per GH-API. Bei `state=closed` wird sofort eine In-App-Notification + eine E-Mail an den Reporter ausgelöst.
3. **Notification-Plattform**: Generische `Notifications`-Tabelle + UI (Glocke im Header), wiederverwendbar für künftige Quellen (DevBoard-Mentions, Resource-Planner-Allocations etc.).

```
[Feedback-Widget] → POST /api/feedback/github-issue
                          │
                          ├──> GHE-Issue (octokit, GITHUB_TOKEN)
                          └──> INSERT INTO FeedbackReports

[Cron alle 4h] → POST /api/feedback/check-closed-issues
                   │
                   └─> für jeden open Report: GH-Issue-State holen
                          │
                          └─ wenn closed:
                               ├─ INSERT INTO Notifications (source='feedback')
                               ├─ sendMail(reporter_email, ...)
                               └─ UPDATE FeedbackReports SET status='notified'

[User] → Header-Glocke → /api/notifications → Sheet mit Liste
```

## Datenmodell

Migration-Nummern: **033** (`feedback_reports`) + **034** (`notifications`).
Vor Merge nochmal verifizieren, dass diese Nummern noch frei sind — bei parallelen PRs konnten sie inzwischen vergeben sein.

### `033_feedback_reports.sql`

```sql
CREATE TABLE FeedbackReports (
  id              UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
  issue_number    INT NOT NULL UNIQUE,
  issue_url       NVARCHAR(500) NOT NULL,
  report_type     NVARCHAR(20) NOT NULL,            -- 'bug' | 'feature'
  title           NVARCHAR(500) NOT NULL,
  reporter_user_id UNIQUEIDENTIFIER NULL,           -- FK Users (NULL falls Account weg)
  reporter_email  NVARCHAR(320) NOT NULL,
  reporter_name   NVARCHAR(200) NOT NULL,
  status          NVARCHAR(20) NOT NULL DEFAULT 'open', -- 'open' | 'notified'
  created_at      DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  closed_at       DATETIME2 NULL,
  notified_at     DATETIME2 NULL,
  notify_attempts INT NOT NULL DEFAULT 0            -- Retry-Counter bei Mail-Fehler
);

CREATE INDEX IX_FeedbackReports_status_open
  ON FeedbackReports(status) WHERE status = 'open';
```

`reporter_user_id` ist NULL-able als Fallback (User wurde deaktiviert oder Feedback wurde nach Logout abgesendet) — die E-Mail bleibt als Kontakt-Anker erhalten.

### `034_notifications.sql`

```sql
CREATE TABLE Notifications (
  id          UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
  user_id     UNIQUEIDENTIFIER NOT NULL,            -- FK Users
  source      NVARCHAR(50) NOT NULL,                -- 'feedback' | 'devboard' | ...
  source_id   NVARCHAR(100) NULL,                   -- z.B. issue_number als String
  title       NVARCHAR(200) NOT NULL,
  body        NVARCHAR(1000) NULL,
  link_url    NVARCHAR(500) NULL,
  read_at     DATETIME2 NULL,
  created_at  DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE INDEX IX_Notifications_user_unread
  ON Notifications(user_id, created_at DESC)
  WHERE read_at IS NULL;
```

`source` macht die Tabelle generisch — neue Quellen können einfach mit eigenem String dazukommen, ohne Schema-Change.

## Mail-Infrastruktur (MS Graph SendMail)

### Setup-Schritte (einmalig, durch IT/Admin)

- [ ] Shared Mailbox `nexus-noreply@rsmmicrosoft.com` anlegen
- [ ] Azure App Registration "Nexus Mail Sender" erstellen
- [ ] **Application-Permission** (nicht Delegated!) `Mail.Send` granten — Admin-Consent erforderlich
- [ ] **Application Access Policy** in Exchange Online:
  ```powershell
  New-ApplicationAccessPolicy -AppId <client-id> `
    -PolicyScopeGroupId nexus-noreply@rsmmicrosoft.com `
    -AccessRight RestrictAccess
  ```
  Pflicht — sonst kann die App technisch im Namen jeder Mailbox im Tenant senden.
- [ ] Client-Secret erzeugen, Ablauf 24 Monate
- [ ] Reminder im Repo: Secret-Rotation nach ~22 Monaten (separater `schedule`-Agent)

### Neue Env-Vars

In Staging + Prod App Service Config:

```
GRAPH_TENANT_ID=<tenant-uuid>
GRAPH_CLIENT_ID=<app-uuid>
GRAPH_CLIENT_SECRET=<secret>
GRAPH_SENDER_MAIL=nexus-noreply@rsmmicrosoft.com
```

### Code-Helper

`shared/lib/mail/sendMail.ts`:

- Holt OAuth-Token via `client_credentials`-Grant gegen `login.microsoftonline.com/{tenant}/oauth2/v2.0/token`, Scope `https://graph.microsoft.com/.default`
- Token wird in-memory bis kurz vor Ablauf gecached (1 Instance-Lifetime reicht)
- POST an `https://graph.microsoft.com/v1.0/users/{GRAPH_SENDER_MAIL}/sendMail`
- Public-API: `sendMail({ to, subject, htmlBody })`
- Bei Failure: Exception werfen, Caller entscheidet über Retry

`shared/lib/mail/templates/feedbackResolved.ts`:

- Subject: `Dein gemeldeter Bug ist umgesetzt — bitte testen` bzw. `Dein gemeldetes Feature ist umgesetzt — bitte testen`
- Body: HTML-String mit Anrede an `reporter_name`, Issue-Titel, Direktlink zum Issue auf GHE, Hinweis "Falls noch nicht sichtbar, ist der Deploy gleich durch", Footer "Diese Mail kommt von einer unbeantworteten Adresse"

## Issue-Erstellung anpassen

In `app/api/feedback/github-issue/route.ts` nach erfolgreicher Issue-Anlage:

```ts
try {
  await db.query(`
    INSERT INTO FeedbackReports
      (issue_number, issue_url, report_type, title,
       reporter_user_id, reporter_email, reporter_name)
    VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7)
  `, [issue.data.number, issue.data.html_url, body.type, body.title,
      session.user.id, session.user.email, session.user.name]);
} catch (err) {
  // Issue ist auf GHE — DB-Insert nur loggen, User sieht success
  await logAudit('feedback.report.persist_failed', { issue_number: issue.data.number, error: String(err) });
  // kein throw
}
```

**Failure-Mode**: GHE-Issue erstellt, DB-Insert schlägt fehl → Reporter wird beim Schließen nicht benachrichtigt. Bewusst gewählt: User-Confusion vermeiden ("Feedback fehlgeschlagen" trotz angelegtem Issue), Audit-Log macht den Fall sichtbar für Operations.

## Cron + Issue-Polling

### Endpoint

`app/api/feedback/check-closed-issues/route.ts` (POST, durch Cron-Header / shared secret authentifiziert):

```
1. SELECT * FROM FeedbackReports WHERE status = 'open'
   (zusätzlich filtern: notify_attempts < 5)

2. Pro Report: octokit.issues.get({ owner, repo, issue_number })
   - 200 + state='closed' → notify-Path
   - 200 + state='open'   → skip
   - 404                  → markiere als status='notified', closed_at=NOW(),
                            keine Mail (Issue manuell gelöscht)
   - Rate-Limit / 5xx     → notify_attempts++, beim nächsten Tick erneut

3. Notify-Path:
   a. Wenn reporter_user_id NOT NULL:
        INSERT INTO Notifications (user_id=reporter_user_id, source='feedback',
          source_id=issue_number, title, body, link_url=issue_url)
   b. await sendMail(reporter_email, feedbackResolvedTemplate(report))
   c. UPDATE FeedbackReports SET status='notified', closed_at=issue.closed_at,
      notified_at=NOW() WHERE id=...

4. Wenn sendMail wirft → notify_attempts++, kein Status-Update.
   Endlos-Loop verhindert durch attempts < 5 Filter in (1).

5. Run-Statistik loggen: { checked, closed, notified, failed }
```

### Cron-Trigger

In Plan-Phase finalisieren — drei Optionen je nach was Nexus aktuell schon hat:

- **A)** Bestehende Cron-Infrastruktur (DevBoardWorker hat einen Tick — falls das ein generischer Mechanismus ist) — **bevorzugt**
- **B)** Azure App Service Webjob mit Schedule
- **C)** Azure Logic App mit Timer-Trigger, die alle 4h den Endpoint POSTet

Kosten sind bei allen Optionen vernachlässigbar (1 Call/4h).

### Edge-Cases

- Issue auf GHE manuell **gelöscht** → 404 → markiere als notified ohne Mail (siehe oben)
- Reporter-User **deaktiviert** → `reporter_user_id` zeigt auf gelöschten User → nur Mail, keine In-App-Notification
- Mail-Versand **fehl** → `notify_attempts` hoch, beim nächsten Tick retry; nach 5 Fehlversuchen geben wir auf und alarmieren via Audit-Log
- Issue **re-opened** nach Notification → Status bleibt `notified`, kein erneuter Trigger (we don't re-notify)

## In-App-Notification UI

### API

`app/api/notifications/route.ts`:
- `GET` → unread Notifications des aktuellen Users (limit 20, neueste zuerst) + total `unread_count`

`app/api/notifications/[id]/route.ts`:
- `PATCH` → setzt `read_at = NOW()` für die ID, falls dem User gehört

`app/api/notifications/mark-all-read/route.ts`:
- `POST` → setzt alle eigenen unread auf read

### UI-Komponenten

Im bestehenden Header neben dem User-Avatar:

- **`NotificationBell`** — Glocken-Icon mit roter Badge (unread-count, max "9+"). Polling alle 60s via SWR auf `GET /api/notifications`.
- **`NotificationDropdown`** — bei Klick öffnet Sheet/Popover:
  - Liste der unread Items, neueste zuerst
  - Pro Item: Titel, Body-Snippet, Zeitstempel relativ ("vor 2h")
  - Click auf Item → `PATCH /api/notifications/{id}` markiert als read + Navigation zu `link_url`
  - Footer-Aktion "Alle als gelesen markieren"

### Bewusst nicht im Scope (YAGNI)

- Eigene Notifications-Seite mit History/Filter — kommt erst wenn jemand danach fragt
- Service-Worker-Push
- Per-Source Mute-Settings
- Mail-Digest

## Setup-TODOs für die Inbetriebnahme

### IT/Admin (Microsoft 365)

- [ ] Shared Mailbox `nexus-noreply@rsmmicrosoft.com` anlegen
- [ ] App Registration "Nexus Mail Sender" erstellen
- [ ] Application-Permission `Mail.Send` granten + Admin-Consent
- [ ] `New-ApplicationAccessPolicy` mit `RestrictAccess` auf nexus-noreply setzen
- [ ] Client-Secret erzeugen, an Jonas weitergeben
- [ ] (Empfohlen) SPF/DKIM für `rsmmicrosoft.com` inkl. nexus-noreply prüfen, damit Mails nicht als Spam landen

### Jonas (App-Konfig)

- [ ] 4 neue Env-Vars in Staging + Prod App Service Config setzen
- [ ] Migration 033 + 034 nach Deploy via `/api/migrate` gegen Staging + Prod fahren
- [ ] Cron-Trigger einrichten (Methode in Plan-Phase finalisiert)
- [ ] Smoke-Test: Test-Issue über Feedback-Widget anlegen, manuell auf GHE schließen, Cron triggern, prüfen dass In-App-Notification + Mail eintreffen
- [ ] Spam-Check: erste Test-Mail an mehrere Postfächer (Outlook + Gmail), prüfen ob im Junk landet

## Komponenten-Übersicht

| # | Komponente                          | Datei(en)                                                                                  | Aufwand |
|---|-------------------------------------|--------------------------------------------------------------------------------------------|---------|
| 1 | Migration FeedbackReports           | `shared/lib/db/migrations/033_feedback_reports.sql`                                         | XS      |
| 2 | Migration Notifications             | `shared/lib/db/migrations/034_notifications.sql`                                            | XS      |
| 3 | Mail-Helper + Token-Cache           | `shared/lib/mail/sendMail.ts`                                                              | S       |
| 4 | Mail-Template                       | `shared/lib/mail/templates/feedbackResolved.ts`                                            | XS      |
| 5 | Issue-Erstellung erweitern          | `app/api/feedback/github-issue/route.ts`                                                   | XS      |
| 6 | Cron-Endpoint Issue-Polling         | `app/api/feedback/check-closed-issues/route.ts`                                            | M       |
| 7 | Notifications-API                   | `app/api/notifications/route.ts` + `[id]/route.ts` + `mark-all-read/route.ts`              | S       |
| 8 | NotificationBell + Dropdown         | `components/NotificationBell.tsx`, `components/NotificationDropdown.tsx`, Header-Integration | M       |

## Open Questions / In Plan-Phase klären

- Welcher Cron-Mechanismus (DevBoardWorker-Tick vs. Webjob vs. Logic App) ist in Nexus etabliert?
- Gibt es im Repo bereits eine Helper-Lib für SQL-Inserts mit named params (`@p1`, `@p2`...) die wir wiederverwenden, oder müssen wir den Stil dem bestehenden DB-Layer anpassen?
- Welche genaue Header-Komponente integriert die Bell? (Datei mit User-Avatar suchen.)
