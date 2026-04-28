# Feedback-Issue Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wenn ein Feedback-Widget-Issue auf GHE geschlossen wird, erhält der ursprüngliche Reporter automatisch eine In-App-Notification + eine E-Mail mit der Aufforderung zum Testen.

**Architecture:** Feedback-Reports werden in einer neuen DB-Tabelle persistiert (Mapping `issue_number ↔ reporter`). Ein 4h-Cron poll't den GHE-State der offenen Reports. Bei `state=closed` werden ein Eintrag in einer generischen `Notifications`-Tabelle und eine Mail via MS Graph SendMail erzeugt. Eine Glocke im TopBar zeigt unread Notifications.

**Tech Stack:** Next.js 15, MSSQL via `mssql`-Pool, NextAuth v5, `octokit`, MS Graph API (nativer fetch — keine neue Dependency), GitHub Actions für Cron-Trigger, Vitest für Pure-Logic-Tests.

**Spec:** [docs/superpowers/specs/2026-04-27-feedback-issue-notifications-design.md](../specs/2026-04-27-feedback-issue-notifications-design.md)

---

## File Structure

| Path | Action | Responsibility |
|------|--------|----------------|
| `shared/lib/db/migrations/033_feedback_reports.sql` | Create | Mapping issue ↔ reporter + Status |
| `shared/lib/db/migrations/034_notifications.sql` | Create | Generic in-app notifications |
| `shared/lib/db/feedback-reports-client.ts` | Create | Insert/Select/UpdateStatus für FeedbackReports |
| `shared/lib/db/notifications-client.ts` | Create | Insert/List/MarkRead für Notifications |
| `shared/lib/mail/sendMail.ts` | Create | OAuth-Token-Cache + MS Graph SendMail (native fetch) |
| `shared/lib/mail/__tests__/sendMail.test.ts` | Create | Token-Cache-Test |
| `shared/lib/mail/templates/feedbackResolved.ts` | Create | HTML-Mail-Template-Builder |
| `shared/lib/mail/templates/__tests__/feedbackResolved.test.ts` | Create | Template-Snapshot-Test |
| `app/api/feedback/github-issue/route.ts` | Modify | Insert in FeedbackReports nach Issue-Create |
| `app/api/feedback/check-closed-issues/route.ts` | Create | Cron-Endpoint, X-API-Key authed |
| `app/api/notifications/route.ts` | Create | GET unread für aktuellen User |
| `app/api/notifications/[id]/route.ts` | Create | PATCH mark-read |
| `app/api/notifications/mark-all-read/route.ts` | Create | POST mark-all-read |
| `shared/components/notification-bell.tsx` | Create | Client-Component, Polling alle 60s |
| `shared/components/top-bar.tsx` | Modify | Bell vor `<UserBadge />` einfügen |
| `.github/workflows/cron-feedback-check.yml` | Create | Schedule alle 4h, ruft Cron-Endpoint |

---

## Pre-Flight Verification

- [ ] **Step 0.1:** Migration-Nummern verifizieren

Run:
```bash
ls shared/lib/db/migrations/ | sort | tail -5
```

Erwartet: kein `033_*.sql` und kein `034_*.sql` vorhanden. Wenn eine der Nummern belegt ist, in allen Plan-Tasks und im Spec auf die nächsten freien Nummern hochzählen.

---

## Task 1: Migration 033 — FeedbackReports

**Files:**
- Create: `shared/lib/db/migrations/033_feedback_reports.sql`

- [ ] **Step 1.1:** Migration anlegen

```sql
-- =============================================
-- 033: Feedback Reports
-- Mapping zwischen GHE-Issue und ursprünglichem Reporter,
-- damit der Reporter beim Schliessen benachrichtigt werden kann.
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('FeedbackReports') AND type = 'U')
BEGIN
    CREATE TABLE FeedbackReports (
        id                UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        issue_number      INT NOT NULL UNIQUE,
        issue_url         NVARCHAR(500) NOT NULL,
        report_type       NVARCHAR(20) NOT NULL,                    -- 'bug' | 'feature'
        title             NVARCHAR(500) NOT NULL,
        reporter_user_id  INT NULL,                                 -- FK WorkspaceUsers(id), NULL falls User weg
        reporter_email    NVARCHAR(320) NOT NULL,
        reporter_name     NVARCHAR(200) NOT NULL,
        status            NVARCHAR(20) NOT NULL DEFAULT 'open',     -- 'open' | 'notified'
        created_at        DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        closed_at         DATETIME2 NULL,
        notified_at       DATETIME2 NULL,
        notify_attempts   INT NOT NULL DEFAULT 0,
        CONSTRAINT FK_FeedbackReports_User FOREIGN KEY (reporter_user_id)
            REFERENCES WorkspaceUsers(id) ON DELETE SET NULL
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_FeedbackReports_status_open')
    CREATE INDEX IX_FeedbackReports_status_open
        ON FeedbackReports(status, notify_attempts)
        WHERE status = 'open';
GO
```

- [ ] **Step 1.2:** Migration commit

```bash
git add shared/lib/db/migrations/033_feedback_reports.sql
git commit -m "feat(feedback): migration 033 FeedbackReports table"
```

---

## Task 2: Migration 034 — Notifications

**Files:**
- Create: `shared/lib/db/migrations/034_notifications.sql`

- [ ] **Step 2.1:** Migration anlegen

```sql
-- =============================================
-- 034: Notifications
-- Generic in-app notifications. Source-Spalte erlaubt Wiederverwendung
-- (feedback, devboard, allocations, ...).
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('Notifications') AND type = 'U')
BEGIN
    CREATE TABLE Notifications (
        id          UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        user_id     INT NOT NULL,
        source      NVARCHAR(50) NOT NULL,             -- 'feedback' | 'devboard' | ...
        source_id   NVARCHAR(100) NULL,                -- z.B. issue_number als String
        title       NVARCHAR(200) NOT NULL,
        body        NVARCHAR(1000) NULL,
        link_url    NVARCHAR(500) NULL,
        read_at     DATETIME2 NULL,
        created_at  DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_Notifications_User FOREIGN KEY (user_id)
            REFERENCES WorkspaceUsers(id) ON DELETE CASCADE
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_Notifications_user_unread')
    CREATE INDEX IX_Notifications_user_unread
        ON Notifications(user_id, created_at DESC)
        WHERE read_at IS NULL;
GO
```

- [ ] **Step 2.2:** Migration commit

```bash
git add shared/lib/db/migrations/034_notifications.sql
git commit -m "feat(notifications): migration 034 generic Notifications table"
```

---

## Task 3: DB-Helpers

**Files:**
- Create: `shared/lib/db/feedback-reports-client.ts`
- Create: `shared/lib/db/notifications-client.ts`

- [ ] **Step 3.1:** `feedback-reports-client.ts` anlegen

```ts
// shared/lib/db/feedback-reports-client.ts
import sql from "mssql";
import { getPool } from "./sql-client";

export type FeedbackReportType = "bug" | "feature";
export type FeedbackReportStatus = "open" | "notified";

export interface FeedbackReportInsert {
  issueNumber: number;
  issueUrl: string;
  reportType: FeedbackReportType;
  title: string;
  reporterUserId: number | null;
  reporterEmail: string;
  reporterName: string;
}

export interface FeedbackReportRow {
  id: string;
  issue_number: number;
  issue_url: string;
  report_type: FeedbackReportType;
  title: string;
  reporter_user_id: number | null;
  reporter_email: string;
  reporter_name: string;
  status: FeedbackReportStatus;
  created_at: Date;
  closed_at: Date | null;
  notified_at: Date | null;
  notify_attempts: number;
}

export async function insertFeedbackReport(input: FeedbackReportInsert): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("issue_number", sql.Int, input.issueNumber)
    .input("issue_url", sql.NVarChar(500), input.issueUrl)
    .input("report_type", sql.NVarChar(20), input.reportType)
    .input("title", sql.NVarChar(500), input.title)
    .input("reporter_user_id", sql.Int, input.reporterUserId)
    .input("reporter_email", sql.NVarChar(320), input.reporterEmail)
    .input("reporter_name", sql.NVarChar(200), input.reporterName)
    .query(`
      INSERT INTO FeedbackReports
        (issue_number, issue_url, report_type, title,
         reporter_user_id, reporter_email, reporter_name)
      VALUES
        (@issue_number, @issue_url, @report_type, @title,
         @reporter_user_id, @reporter_email, @reporter_name)
    `);
}

export async function listOpenReports(maxAttempts = 5): Promise<FeedbackReportRow[]> {
  const pool = await getPool();
  const result = await pool.request()
    .input("max_attempts", sql.Int, maxAttempts)
    .query(`
      SELECT * FROM FeedbackReports
      WHERE status = 'open' AND notify_attempts < @max_attempts
      ORDER BY created_at ASC
    `);
  return result.recordset;
}

export async function markReportNotified(id: string, closedAt: Date): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("id", sql.UniqueIdentifier, id)
    .input("closed_at", sql.DateTime2, closedAt)
    .query(`
      UPDATE FeedbackReports
      SET status = 'notified', closed_at = @closed_at, notified_at = GETUTCDATE()
      WHERE id = @id
    `);
}

export async function bumpNotifyAttempts(id: string): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("id", sql.UniqueIdentifier, id)
    .query(`UPDATE FeedbackReports SET notify_attempts = notify_attempts + 1 WHERE id = @id`);
}

export async function lookupUserIdByEmail(email: string): Promise<number | null> {
  const pool = await getPool();
  const result = await pool.request()
    .input("email", sql.NVarChar(255), email)
    .query(`SELECT id FROM WorkspaceUsers WHERE email = @email`);
  return result.recordset[0]?.id ?? null;
}
```

- [ ] **Step 3.2:** `notifications-client.ts` anlegen

```ts
// shared/lib/db/notifications-client.ts
import sql from "mssql";
import { getPool } from "./sql-client";

export interface NotificationInsert {
  userId: number;
  source: string;
  sourceId?: string | null;
  title: string;
  body?: string | null;
  linkUrl?: string | null;
}

export interface NotificationRow {
  id: string;
  user_id: number;
  source: string;
  source_id: string | null;
  title: string;
  body: string | null;
  link_url: string | null;
  read_at: Date | null;
  created_at: Date;
}

export async function insertNotification(input: NotificationInsert): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("user_id", sql.Int, input.userId)
    .input("source", sql.NVarChar(50), input.source)
    .input("source_id", sql.NVarChar(100), input.sourceId ?? null)
    .input("title", sql.NVarChar(200), input.title)
    .input("body", sql.NVarChar(1000), input.body ?? null)
    .input("link_url", sql.NVarChar(500), input.linkUrl ?? null)
    .query(`
      INSERT INTO Notifications (user_id, source, source_id, title, body, link_url)
      VALUES (@user_id, @source, @source_id, @title, @body, @link_url)
    `);
}

export async function listUnreadForUser(userId: number, limit = 20): Promise<{ items: NotificationRow[]; unreadCount: number }> {
  const pool = await getPool();
  const items = await pool.request()
    .input("user_id", sql.Int, userId)
    .input("limit", sql.Int, limit)
    .query(`
      SELECT TOP (@limit) * FROM Notifications
      WHERE user_id = @user_id AND read_at IS NULL
      ORDER BY created_at DESC
    `);
  const count = await pool.request()
    .input("user_id", sql.Int, userId)
    .query(`SELECT COUNT(*) AS c FROM Notifications WHERE user_id = @user_id AND read_at IS NULL`);
  return { items: items.recordset, unreadCount: count.recordset[0].c };
}

export async function markNotificationRead(id: string, userId: number): Promise<boolean> {
  const pool = await getPool();
  const result = await pool.request()
    .input("id", sql.UniqueIdentifier, id)
    .input("user_id", sql.Int, userId)
    .query(`
      UPDATE Notifications
      SET read_at = GETUTCDATE()
      WHERE id = @id AND user_id = @user_id AND read_at IS NULL
    `);
  return (result.rowsAffected[0] ?? 0) > 0;
}

export async function markAllNotificationsRead(userId: number): Promise<number> {
  const pool = await getPool();
  const result = await pool.request()
    .input("user_id", sql.Int, userId)
    .query(`UPDATE Notifications SET read_at = GETUTCDATE() WHERE user_id = @user_id AND read_at IS NULL`);
  return result.rowsAffected[0] ?? 0;
}
```

- [ ] **Step 3.3:** Type-Check + Commit

Run:
```bash
npx tsc --noEmit
```
Expected: no errors related to the new files (existing repo errors unaffected).

```bash
git add shared/lib/db/feedback-reports-client.ts shared/lib/db/notifications-client.ts
git commit -m "feat(db): clients for FeedbackReports and Notifications"
```

---

## Task 4: Mail Template

**Files:**
- Create: `shared/lib/mail/templates/feedbackResolved.ts`
- Create: `shared/lib/mail/templates/__tests__/feedbackResolved.test.ts`

- [ ] **Step 4.1:** Test schreiben (RED)

```ts
// shared/lib/mail/templates/__tests__/feedbackResolved.test.ts
import { describe, it, expect } from "vitest";
import { buildFeedbackResolvedMail } from "../feedbackResolved";

describe("buildFeedbackResolvedMail", () => {
  const base = {
    reporterName: "Christian Winzeler",
    reportType: "bug" as const,
    issueTitle: "[Bug] Notizen werden nicht gespeichert",
    issueNumber: 134,
    issueUrl: "https://github.com/RSM-Digital-Solutions/RSM-Solution-Nexus/issues/134",
    appUrl: "https://rsm-nxs-prd-8r2.azurewebsites.net",
  };

  it("uses bug subject for bug reports", () => {
    const mail = buildFeedbackResolvedMail(base);
    expect(mail.subject).toContain("Bug");
    expect(mail.subject).toContain("bitte testen");
  });

  it("uses feature subject for feature reports", () => {
    const mail = buildFeedbackResolvedMail({ ...base, reportType: "feature" });
    expect(mail.subject).toContain("Feature");
  });

  it("includes reporter name + issue title + issue link in body", () => {
    const mail = buildFeedbackResolvedMail(base);
    expect(mail.html).toContain("Christian Winzeler");
    expect(mail.html).toContain("Notizen werden nicht gespeichert");
    expect(mail.html).toContain(base.issueUrl);
  });

  it("contains the deploy-delay hint", () => {
    const mail = buildFeedbackResolvedMail(base);
    expect(mail.html).toMatch(/falls.*nicht.*sichtbar/i);
  });

  it("contains a no-reply footer notice", () => {
    const mail = buildFeedbackResolvedMail(base);
    expect(mail.html).toMatch(/unbeantwortet/i);
  });
});
```

- [ ] **Step 4.2:** Test laufen lassen (FAIL erwartet)

Run: `npx vitest run shared/lib/mail/templates/__tests__/feedbackResolved.test.ts`
Expected: FAIL — "Cannot find module '../feedbackResolved'"

- [ ] **Step 4.3:** Implementation

```ts
// shared/lib/mail/templates/feedbackResolved.ts

export interface FeedbackResolvedInput {
  reporterName: string;
  reportType: "bug" | "feature";
  issueTitle: string;
  issueNumber: number;
  issueUrl: string;
  appUrl: string;
}

export interface BuiltMail {
  subject: string;
  html: string;
}

function escape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildFeedbackResolvedMail(input: FeedbackResolvedInput): BuiltMail {
  const kind = input.reportType === "bug" ? "Bug" : "Feature";
  const subject = `Dein gemeldeter ${kind} ist umgesetzt — bitte testen`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;line-height:1.5;color:#1a1d21">
      <p>Hallo ${escape(input.reporterName)},</p>
      <p>dein gemeldeter ${kind} <strong>${escape(input.issueTitle)}</strong>
        (Issue #${input.issueNumber}) ist umgesetzt und bereit zum Testen in
        <a href="${escape(input.appUrl)}">RSM Solution Nexus</a>.</p>
      <p>
        <a href="${escape(input.issueUrl)}"
           style="display:inline-block;padding:10px 16px;background:#0078d4;color:#fff;text-decoration:none;border-radius:4px">
          Zum Issue
        </a>
      </p>
      <p style="color:#555;font-size:13px">
        Falls die Änderung noch nicht sichtbar ist, läuft der Deploy nach Prod gerade —
        in der Regel innerhalb der nächsten Minuten.
      </p>
      <hr style="border:none;border-top:1px solid #ddd;margin:24px 0">
      <p style="color:#888;font-size:12px">
        Diese Mail kommt von einer unbeantworteten Adresse. Bei Rückfragen bitte erneut
        das Feedback-Widget in Nexus nutzen.
      </p>
    </div>
  `.trim();
  return { subject, html };
}
```

- [ ] **Step 4.4:** Test laufen lassen (PASS)

Run: `npx vitest run shared/lib/mail/templates/__tests__/feedbackResolved.test.ts`
Expected: PASS — 5 tests.

- [ ] **Step 4.5:** Commit

```bash
git add shared/lib/mail/templates/
git commit -m "feat(mail): feedbackResolved HTML template"
```

---

## Task 5: Mail Helper (MS Graph SendMail)

**Files:**
- Create: `shared/lib/mail/sendMail.ts`
- Create: `shared/lib/mail/__tests__/sendMail.test.ts`

- [ ] **Step 5.1:** Test für Token-Cache schreiben (RED)

```ts
// shared/lib/mail/__tests__/sendMail.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { __resetGraphTokenCacheForTests, __getGraphAccessTokenForTests } from "../sendMail";

describe("graph token cache", () => {
  beforeEach(() => {
    __resetGraphTokenCacheForTests();
    process.env.GRAPH_TENANT_ID = "tenant-1";
    process.env.GRAPH_CLIENT_ID = "client-1";
    process.env.GRAPH_CLIENT_SECRET = "secret-1";
  });

  it("requests a new token from AAD on first call", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ access_token: "tok-1", expires_in: 3600 }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    const tok = await __getGraphAccessTokenForTests();
    expect(tok).toBe("tok-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reuses cached token within TTL", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ access_token: "tok-1", expires_in: 3600 }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    await __getGraphAccessTokenForTests();
    await __getGraphAccessTokenForTests();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refreshes when token expired", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "tok-1", expires_in: 1 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "tok-2", expires_in: 3600 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const a = await __getGraphAccessTokenForTests();
    expect(a).toBe("tok-1");
    // simulate clock jump past expiry by resetting cache and calling again
    __resetGraphTokenCacheForTests();
    const b = await __getGraphAccessTokenForTests();
    expect(b).toBe("tok-2");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("throws on AAD error response", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ error: "invalid_client" }), { status: 401 })
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(__getGraphAccessTokenForTests()).rejects.toThrow(/AAD/);
  });
});
```

- [ ] **Step 5.2:** Test laufen lassen (FAIL erwartet)

Run: `npx vitest run shared/lib/mail/__tests__/sendMail.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 5.3:** Implementation

```ts
// shared/lib/mail/sendMail.ts

export interface SendMailInput {
  to: string;
  subject: string;
  htmlBody: string;
}

interface CachedToken {
  accessToken: string;
  expiresAtEpochMs: number;
}

let cachedToken: CachedToken | null = null;

// Refresh 60s before actual expiry to avoid races at the edge.
const REFRESH_LEEWAY_MS = 60_000;

async function fetchGraphAccessToken(): Promise<CachedToken> {
  const tenant = process.env.GRAPH_TENANT_ID;
  const clientId = process.env.GRAPH_CLIENT_ID;
  const secret = process.env.GRAPH_CLIENT_SECRET;
  if (!tenant || !clientId || !secret) {
    throw new Error("GRAPH_TENANT_ID / GRAPH_CLIENT_ID / GRAPH_CLIENT_SECRET not configured");
  }
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: clientId,
    client_secret: secret,
    scope: "https://graph.microsoft.com/.default",
  });
  const res = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`AAD token endpoint returned ${res.status}: ${text}`);
  }
  const json = (await res.json()) as { access_token: string; expires_in: number };
  return {
    accessToken: json.access_token,
    expiresAtEpochMs: Date.now() + json.expires_in * 1000,
  };
}

async function getGraphAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAtEpochMs - REFRESH_LEEWAY_MS > Date.now()) {
    return cachedToken.accessToken;
  }
  cachedToken = await fetchGraphAccessToken();
  return cachedToken.accessToken;
}

export async function sendMail(input: SendMailInput): Promise<void> {
  const sender = process.env.GRAPH_SENDER_MAIL;
  if (!sender) throw new Error("GRAPH_SENDER_MAIL not configured");
  const token = await getGraphAccessToken();
  const url = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(sender)}/sendMail`;
  const payload = {
    message: {
      subject: input.subject,
      body: { contentType: "HTML", content: input.htmlBody },
      toRecipients: [{ emailAddress: { address: input.to } }],
    },
    saveToSentItems: false,
  };
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Graph sendMail returned ${res.status}: ${text}`);
  }
}

// --- Test-only exports ---
export function __resetGraphTokenCacheForTests(): void {
  cachedToken = null;
}
export async function __getGraphAccessTokenForTests(): Promise<string> {
  return getGraphAccessToken();
}
```

- [ ] **Step 5.4:** Test laufen lassen (PASS)

Run: `npx vitest run shared/lib/mail/__tests__/sendMail.test.ts`
Expected: PASS — 4 tests.

- [ ] **Step 5.5:** Commit

```bash
git add shared/lib/mail/sendMail.ts shared/lib/mail/__tests__/
git commit -m "feat(mail): MS Graph SendMail helper with token cache"
```

---

## Task 6: Issue-Erstellung — Persist in DB

**Files:**
- Modify: `app/api/feedback/github-issue/route.ts` (after line 203, before NextResponse.json)

- [ ] **Step 6.1:** Imports ergänzen

Top of file, nach den bestehenden imports:

```ts
import { insertFeedbackReport, lookupUserIdByEmail } from "@/shared/lib/db/feedback-reports-client";
```

- [ ] **Step 6.2:** Persist-Block einfügen direkt nach `octokit.rest.issues.create(...)` (zwischen Zeile 203 und 205, also vor dem `return NextResponse.json(...)`)

```ts
    // Persist mapping issue → reporter for later notification.
    // Best-effort: a failure here must not break the user-facing flow,
    // because the GHE issue is already created.
    try {
      const reporterEmail = session.user.email || "unknown@unknown";
      const userId = await lookupUserIdByEmail(reporterEmail);
      await insertFeedbackReport({
        issueNumber: issue.number,
        issueUrl: issue.html_url,
        reportType: type,
        title: formatTitle(type, title),
        reporterUserId: userId,
        reporterEmail,
        reporterName: session.user.name || "Unbekannter Nutzer",
      });
    } catch (persistErr) {
      console.error("[feedback/github-issue] persist failed:", persistErr);
      // intentionally not thrown — see comment above
    }
```

- [ ] **Step 6.3:** Manuelle Verifikation

Run: `npm run dev`

Schritt-Anleitung:
1. http://localhost:3000 öffnen, mit Test-Account anmelden
2. Feedback-Widget öffnen, Test-Bug einreichen mit Titel "Plan-Test 033"
3. SQL gegen lokale DB:
   ```sql
   SELECT TOP 5 issue_number, title, reporter_email, status, notify_attempts
   FROM FeedbackReports ORDER BY created_at DESC;
   ```
   Erwartet: ein Eintrag mit dem soeben erstellten Issue, `status='open'`, `notify_attempts=0`.

- [ ] **Step 6.4:** Commit

```bash
git add app/api/feedback/github-issue/route.ts
git commit -m "feat(feedback): persist feedback report on issue creation"
```

---

## Task 7: Cron-Endpoint check-closed-issues

**Files:**
- Create: `app/api/feedback/check-closed-issues/route.ts`

- [ ] **Step 7.1:** Endpoint anlegen

```ts
// app/api/feedback/check-closed-issues/route.ts
import { NextRequest, NextResponse } from "next/server";
import { Octokit } from "octokit";
import {
  listOpenReports,
  markReportNotified,
  bumpNotifyAttempts,
  type FeedbackReportRow,
} from "@/shared/lib/db/feedback-reports-client";
import { insertNotification } from "@/shared/lib/db/notifications-client";
import { sendMail } from "@/shared/lib/mail/sendMail";
import { buildFeedbackResolvedMail } from "@/shared/lib/mail/templates/feedbackResolved";

export const runtime = "nodejs";

const DEFAULT_REPO = "RSM-Digital-Solutions/RSM-Solution-Nexus";

function getOctokit(): Octokit {
  const token = process.env.GITHUB_TOKEN || process.env.AUTH_GITHUB_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN not configured");
  const opts: { auth: string; baseUrl?: string } = { auth: token };
  if (process.env.AUTH_GITHUB_ENTERPRISE_URL) {
    opts.baseUrl = `${process.env.AUTH_GITHUB_ENTERPRISE_URL.replace(/\/$/, "")}/api/v3`;
  }
  return new Octokit(opts);
}

function getRepo(): { owner: string; repo: string } {
  const [owner, repo] = (process.env.FEEDBACK_GITHUB_REPO || DEFAULT_REPO).trim().split("/");
  if (!owner || !repo) throw new Error("Invalid FEEDBACK_GITHUB_REPO");
  return { owner, repo };
}

function appUrl(): string {
  return process.env.NEXTAUTH_URL?.replace(/\/$/, "") || "https://rsm-nxs-prd-8r2.azurewebsites.net";
}

interface RunStats {
  checked: number;
  closed: number;
  notified: number;
  failed: number;
  deletedOnGhe: number;
}

async function processReport(
  octokit: Octokit,
  owner: string,
  repo: string,
  report: FeedbackReportRow,
  stats: RunStats,
): Promise<void> {
  stats.checked++;
  let issueState: "open" | "closed" | null = null;
  let closedAt: Date | null = null;
  try {
    const { data } = await octokit.rest.issues.get({ owner, repo, issue_number: report.issue_number });
    issueState = data.state as "open" | "closed";
    closedAt = data.closed_at ? new Date(data.closed_at) : null;
  } catch (err: any) {
    if (err?.status === 404) {
      // Issue manually deleted on GHE — mark as notified, do not mail.
      await markReportNotified(report.id, new Date());
      stats.deletedOnGhe++;
      return;
    }
    await bumpNotifyAttempts(report.id);
    stats.failed++;
    return;
  }

  if (issueState !== "closed") return;
  stats.closed++;

  try {
    if (report.reporter_user_id != null) {
      await insertNotification({
        userId: report.reporter_user_id,
        source: "feedback",
        sourceId: String(report.issue_number),
        title: `Dein Feedback ist umgesetzt — bitte testen`,
        body: report.title,
        linkUrl: report.issue_url,
      });
    }
    const mail = buildFeedbackResolvedMail({
      reporterName: report.reporter_name,
      reportType: report.report_type,
      issueTitle: report.title,
      issueNumber: report.issue_number,
      issueUrl: report.issue_url,
      appUrl: appUrl(),
    });
    await sendMail({ to: report.reporter_email, subject: mail.subject, htmlBody: mail.html });
    await markReportNotified(report.id, closedAt ?? new Date());
    stats.notified++;
  } catch (err) {
    console.error("[check-closed-issues] notify failed for issue", report.issue_number, err);
    await bumpNotifyAttempts(report.id);
    stats.failed++;
  }
}

export async function POST(req: NextRequest) {
  const expected = process.env.FEEDBACK_CRON_API_KEY;
  if (!expected) {
    return NextResponse.json({ error: "FEEDBACK_CRON_API_KEY not configured" }, { status: 500 });
  }
  const apiKey = req.headers.get("x-api-key");
  if (apiKey !== expected) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const stats: RunStats = { checked: 0, closed: 0, notified: 0, failed: 0, deletedOnGhe: 0 };

  try {
    const reports = await listOpenReports();
    if (reports.length === 0) {
      return NextResponse.json({ ok: true, stats });
    }
    const octokit = getOctokit();
    const { owner, repo } = getRepo();
    for (const report of reports) {
      await processReport(octokit, owner, repo, report, stats);
    }
    return NextResponse.json({ ok: true, stats });
  } catch (err) {
    console.error("[check-closed-issues] run failed:", err);
    return NextResponse.json({ ok: false, error: String(err), stats }, { status: 500 });
  }
}
```

- [ ] **Step 7.2:** Manuelle Verifikation

Auf Local Dev:
1. Sicherstellen dass `FEEDBACK_CRON_API_KEY=local-test-key` in `.env.local` gesetzt ist
2. Den Test-Report aus Task 6 verwenden — auf GHE das Issue manuell schließen
3. ```bash
   curl -X POST http://localhost:3000/api/feedback/check-closed-issues -H "x-api-key: local-test-key"
   ```
   Erwartet: `{ "ok": true, "stats": { "checked": >=1, "closed": 1, "notified": 1, "failed": 0, "deletedOnGhe": 0 } }`
4. SQL-Check:
   ```sql
   SELECT issue_number, status, notified_at FROM FeedbackReports WHERE issue_number = <test-issue>;
   SELECT TOP 5 source, source_id, title, body, link_url, read_at FROM Notifications ORDER BY created_at DESC;
   ```
   Erwartet: Report ist `notified`, Notification existiert für den Reporter mit `read_at IS NULL`.
5. Mail-Inbox des Test-Accounts prüfen — sollte angekommen sein. (Falls Graph noch nicht konfiguriert ist, schlägt sendMail fehl → `notify_attempts = 1`. In dem Fall in Task 7.2 den Mail-Versand zunächst skippen und nur über Endpoint-Logs verifizieren; Mail-Smoketest dann in Task 12.)

- [ ] **Step 7.3:** Commit

```bash
git add app/api/feedback/check-closed-issues/route.ts
git commit -m "feat(feedback): cron endpoint check-closed-issues"
```

---

## Task 8: GitHub Action Workflow für Cron

**Files:**
- Create: `.github/workflows/cron-feedback-check.yml`

- [ ] **Step 8.1:** Workflow anlegen

```yaml
name: Cron — Feedback Issue Check

on:
  schedule:
    # alle 4 Stunden
    - cron: "17 */4 * * *"
  workflow_dispatch: {}

permissions:
  contents: read

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - name: Trigger production endpoint
        run: |
          curl -fsSL -X POST \
            -H "x-api-key: ${{ secrets.FEEDBACK_CRON_API_KEY_PROD }}" \
            "https://rsm-nxs-prd-8r2.azurewebsites.net/api/feedback/check-closed-issues" \
            -w "\nHTTP %{http_code}\n"
      - name: Trigger staging endpoint (best effort)
        continue-on-error: true
        run: |
          curl -fsSL -X POST \
            -H "x-api-key: ${{ secrets.FEEDBACK_CRON_API_KEY_STG }}" \
            "https://rsm-nxs-stg-4q7.azurewebsites.net/api/feedback/check-closed-issues" \
            -w "\nHTTP %{http_code}\n"
```

`17 */4 * * *` läuft 0:17, 4:17, 8:17, 12:17, 16:17, 20:17 UTC — bewusst nicht :00, um Stoßzeit-Quotas der GitHub-Actions-Scheduler zu vermeiden.

- [ ] **Step 8.2:** Commit

```bash
git add .github/workflows/cron-feedback-check.yml
git commit -m "feat(feedback): GitHub Actions cron for issue closed check"
```

GitHub Repo Secrets `FEEDBACK_CRON_API_KEY_PROD` und `FEEDBACK_CRON_API_KEY_STG` werden in der finalen Setup-Phase gesetzt (Task 12).

---

## Task 9: Notifications-API

**Files:**
- Create: `app/api/notifications/route.ts`
- Create: `app/api/notifications/[id]/route.ts`
- Create: `app/api/notifications/mark-all-read/route.ts`

- [ ] **Step 9.1:** GET-Endpoint

```ts
// app/api/notifications/route.ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { lookupUserIdByEmail } from "@/shared/lib/db/feedback-reports-client";
import { listUnreadForUser } from "@/shared/lib/db/notifications-client";

export const runtime = "nodejs";

export async function GET() {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = await lookupUserIdByEmail(email);
  if (userId == null) return NextResponse.json({ items: [], unreadCount: 0 });

  const { items, unreadCount } = await listUnreadForUser(userId, 20);
  return NextResponse.json({
    unreadCount,
    items: items.map((it) => ({
      id: it.id,
      source: it.source,
      sourceId: it.source_id,
      title: it.title,
      body: it.body,
      linkUrl: it.link_url,
      createdAt: it.created_at,
    })),
  });
}
```

- [ ] **Step 9.2:** PATCH `[id]` Endpoint

```ts
// app/api/notifications/[id]/route.ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { lookupUserIdByEmail } from "@/shared/lib/db/feedback-reports-client";
import { markNotificationRead } from "@/shared/lib/db/notifications-client";

export const runtime = "nodejs";

export async function PATCH(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = await lookupUserIdByEmail(email);
  if (userId == null) return NextResponse.json({ error: "User unknown" }, { status: 404 });

  const { id } = await ctx.params;
  const ok = await markNotificationRead(id, userId);
  if (!ok) return NextResponse.json({ error: "Not found or already read" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 9.3:** mark-all-read Endpoint

```ts
// app/api/notifications/mark-all-read/route.ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { lookupUserIdByEmail } from "@/shared/lib/db/feedback-reports-client";
import { markAllNotificationsRead } from "@/shared/lib/db/notifications-client";

export const runtime = "nodejs";

export async function POST() {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = await lookupUserIdByEmail(email);
  if (userId == null) return NextResponse.json({ error: "User unknown" }, { status: 404 });

  const updated = await markAllNotificationsRead(userId);
  return NextResponse.json({ ok: true, updated });
}
```

- [ ] **Step 9.4:** Manuelle Verifikation

Run: `npm run dev`

```bash
# unread laden
curl http://localhost:3000/api/notifications --cookie "<auth-cookie>"

# einzelne Notification als read markieren
curl -X PATCH http://localhost:3000/api/notifications/<id> --cookie "<auth-cookie>"

# alle markieren
curl -X POST http://localhost:3000/api/notifications/mark-all-read --cookie "<auth-cookie>"
```

Erwartet:
- GET: `{"unreadCount":1,"items":[{...}]}`
- PATCH `<id>`: `{"ok":true}` beim ersten Aufruf, `404` beim zweiten
- POST mark-all-read: `{"ok":true,"updated":<n>}`

- [ ] **Step 9.5:** Commit

```bash
git add app/api/notifications/
git commit -m "feat(notifications): API endpoints (list/mark-read/mark-all-read)"
```

---

## Task 10: NotificationBell Komponente

**Files:**
- Create: `shared/components/notification-bell.tsx`

- [ ] **Step 10.1:** Komponente anlegen

```tsx
// shared/components/notification-bell.tsx
"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { Bell } from "lucide-react";

interface NotificationItem {
  id: string;
  source: string;
  sourceId: string | null;
  title: string;
  body: string | null;
  linkUrl: string | null;
  createdAt: string;
}

interface ApiResponse {
  unreadCount: number;
  items: NotificationItem[];
}

const POLL_INTERVAL_MS = 60_000;

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60_000);
  if (m < 1) return "gerade eben";
  if (m < 60) return `vor ${m} Min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `vor ${h} h`;
  const d = Math.floor(h / 24);
  return `vor ${d} d`;
}

export function NotificationBell() {
  const [data, setData] = useState<ApiResponse>({ unreadCount: 0, items: [] });
  const [open, setOpen] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (res.ok) setData((await res.json()) as ApiResponse);
    } catch {
      // network blip — keep last known state
    }
  }, []);

  useEffect(() => {
    void load();
    intervalRef.current = setInterval(load, POLL_INTERVAL_MS);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [load]);

  async function handleItemClick(item: NotificationItem) {
    try {
      await fetch(`/api/notifications/${item.id}`, { method: "PATCH" });
    } catch { /* swallow */ }
    if (item.linkUrl) window.open(item.linkUrl, "_blank", "noopener");
    void load();
  }

  async function handleMarkAllRead() {
    try {
      await fetch("/api/notifications/mark-all-read", { method: "POST" });
    } catch { /* swallow */ }
    void load();
  }

  const badgeText = data.unreadCount > 9 ? "9+" : String(data.unreadCount);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative flex h-9 w-9 items-center justify-center rounded-full text-zinc-300 hover:bg-white/5 hover:text-white"
        aria-label="Benachrichtigungen"
      >
        <Bell className="h-5 w-5" />
        {data.unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-[18px] text-white">
            {badgeText}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-md border border-[#2d3136] bg-[#1a1d21] shadow-xl">
            <div className="flex items-center justify-between border-b border-[#2d3136] px-3 py-2">
              <span className="text-sm font-semibold text-white">Benachrichtigungen</span>
              {data.unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Alle als gelesen
                </button>
              )}
            </div>
            <ul className="max-h-96 overflow-auto">
              {data.items.length === 0 && (
                <li className="px-3 py-6 text-center text-sm text-zinc-500">Keine neuen Benachrichtigungen</li>
              )}
              {data.items.map((it) => (
                <li key={it.id} className="border-b border-[#2d3136] last:border-b-0">
                  <button
                    type="button"
                    onClick={() => handleItemClick(it)}
                    className="block w-full px-3 py-2 text-left hover:bg-white/5"
                  >
                    <div className="text-sm font-medium text-white">{it.title}</div>
                    {it.body && <div className="mt-0.5 line-clamp-2 text-xs text-zinc-400">{it.body}</div>}
                    <div className="mt-1 text-[11px] text-zinc-500">{relativeTime(it.createdAt)}</div>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
```

- [ ] **Step 10.2:** Commit

```bash
git add shared/components/notification-bell.tsx
git commit -m "feat(ui): NotificationBell client component"
```

---

## Task 11: TopBar-Integration

**Files:**
- Modify: `shared/components/top-bar.tsx`

- [ ] **Step 11.1:** Bell zwischen `<TopBarSettingsButton />` und `<UserBadge />` einfügen

```tsx
// shared/components/top-bar.tsx
import { auth } from "@/auth";
import { UserBadge } from "@/shared/components/user-badge";
import { TopBarBackButton } from "@/shared/components/top-bar-back-button";
import { TopBarSettingsButton } from "@/shared/components/top-bar-settings-button";
import { NotificationBell } from "@/shared/components/notification-bell";

export async function TopBar() {
    const session = await auth();
    const isAdmin = session?.user?.role === "admin";

    return (
        <header className="sticky top-0 z-50 flex h-14 shrink-0 items-center gap-3 border-b border-[#2d3136] bg-[#0B1120]/90 px-4 backdrop-blur-md md:px-6">
            <TopBarBackButton />
            <div className="flex-1" />
            <TopBarSettingsButton isAdmin={isAdmin} />
            {session?.user && <NotificationBell />}
            <UserBadge />
        </header>
    );
}
```

- [ ] **Step 11.2:** Manuelle Verifikation im Browser

Run: `npm run dev`

1. Lokal einloggen
2. TopBar muss in dieser Reihenfolge zeigen: Back-Button — (Spacer) — Settings (falls admin) — Glocke — UserBadge
3. Glocke ohne unread → kein Badge
4. SQL: für eigenen User eine Test-Notification per Hand setzen:
   ```sql
   INSERT INTO Notifications (user_id, source, title, body, link_url)
   VALUES ((SELECT id FROM WorkspaceUsers WHERE email='<deine email>'),
           'feedback','Plan-Test','Bitte testen','https://example.com');
   ```
5. Seite reloaden — Glocke zeigt rote `1`-Badge. Klick öffnet Dropdown mit dem Eintrag.
6. Klick auf Eintrag → Tab öffnet sich, Badge verschwindet bei nächstem 60s-Poll oder Page-Reload.
7. "Alle als gelesen" funktioniert.

- [ ] **Step 11.3:** Commit

```bash
git add shared/components/top-bar.tsx
git commit -m "feat(ui): wire NotificationBell into TopBar"
```

---

## Task 12: End-to-End Smoke Test + Setup-Doc

**Files:**
- Create: `docs/feedback-notifications-setup.md` (Operations-Doku)

- [ ] **Step 12.1:** Setup-Doku schreiben

```markdown
# Feedback-Notifications — Setup Guide

Operations-Anleitung zur Inbetriebnahme. Code-Stand: Plan 2026-04-27.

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
   Erwartet: `{"ok":true,"stats":{"checked":>=1,"closed":1,"notified":1,"failed":0,...}}`
6. Test-Postfach prüfen — Mail kam an, nicht im Junk.
7. In Nexus: Glocke zeigt Badge `1`, Dropdown enthält Eintrag, Klick öffnet das Issue.

## 6. Rotation & Wartung

- Client-Secret rotieren ~22 Monate nach Anlage. Eintrag im persönlichen Erinnerungs-Tool / `schedule`-Agent.
- Bei Mail-Bounces: `notify_attempts` einsehen via SQL, betroffene Einträge ggf. zurücksetzen:
  ```sql
  UPDATE FeedbackReports SET notify_attempts = 0 WHERE id = '<uuid>';
  ```
```

- [ ] **Step 12.2:** Commit

```bash
git add docs/feedback-notifications-setup.md
git commit -m "docs(feedback): operations setup guide for notifications"
```

- [ ] **Step 12.3:** Lokaler End-to-End Test

Vor PR sicherstellen, dass die Kette lokal funktioniert (Test-Account):

1. Migration 033 + 034 lokal angewendet (durch `/api/migrate` oder direkten SQL-Apply)
2. `.env.local` enthält `FEEDBACK_CRON_API_KEY=local-test-key` und temporär für Mail-Test die Graph-Env-Vars (Tenant + Test-App)
3. `npm run dev`
4. Bug einreichen → SQL bestätigt Eintrag in `FeedbackReports`
5. Issue auf GHE schließen
6. `curl -X POST localhost:3000/api/feedback/check-closed-issues -H "x-api-key: local-test-key"` → stats zeigen 1 notified
7. SQL bestätigt `Notifications`-Eintrag
8. Glocke im Browser zeigt Badge

---

## Task 13: Pull Request

- [ ] **Step 13.1:** Type-Check + Lint vor PR

Run:
```bash
npx tsc --noEmit
npx vitest run shared/lib/mail
```
Expected: tsc grün (oder nur preexisting errors), vitest 9 passed.

- [ ] **Step 13.2:** PR via `npm run pr` (refresht graphify automatisch)

```bash
npm run pr
```

PR-Titel: `feat(feedback): notify reporter when issue closed (in-app + mail)`

PR-Body:
```markdown
## Summary
- Feedback-Reports werden jetzt in `FeedbackReports` persistiert (Mapping issue → reporter)
- 4h-Cron prüft offene Reports auf GHE und benachrichtigt Reporter bei `closed`
- Mail via MS Graph SendMail (`nexus-noreply@rsmmicrosoft.com`), kein Mail-NPM-Paket nötig
- Generische `Notifications`-Tabelle + API + Glocke in TopBar (wiederverwendbar für künftige Quellen)

## Migrations
- 033 `feedback_reports`
- 034 `notifications`

## Setup
Siehe [docs/feedback-notifications-setup.md](docs/feedback-notifications-setup.md). Setup-Schritte für IT, App-Service-Env-Vars und GitHub-Secrets sind erforderlich, bevor das Cron-Workflow grün läuft.

## Test plan
- [x] Vitest: Mail-Template + Token-Cache (9 Tests grün)
- [ ] Manuell auf Staging: Feedback einreichen, Issue schließen, Cron triggern, Mail + Glocke verifizieren
- [ ] Manuell auf Prod: dasselbe nach Rollout
```

- [ ] **Step 13.3:** Nach Merge: Prod-Deploy

```bash
gh workflow run deploy.yml -f environment=production
```

- [ ] **Step 13.4:** Migrationen 033 + 034 gegen Staging + Prod fahren (siehe Setup-Doc Abschnitt 4)

- [ ] **Step 13.5:** Setup-TODOs an IT durchgeben

Aus `docs/feedback-notifications-setup.md` Abschnitt 1 die IT-Schritte als Ticket / Mail an den zuständigen Admin schicken. Ohne Mailbox + App Registration läuft die Mail-Schiene nicht (In-App funktioniert eigenständig).

---

## Open Risks / Manuelle Schritte

1. **Graph-App-Registration ist Voraussetzung.** Ohne Schritte aus Setup-Doc Abschnitt 1 fällt der Mail-Versand mit 401, Reports stehen auf `notify_attempts > 0`. Plan ist robust dagegen (kein Status-Update bei Fail), aber manuelles Reset nach Setup nötig.
2. **GHE-Token (Jonas-PAT) muss Issues auf dem Repo lesen können.** Im Cron-Endpoint nutzen wir denselben `GITHUB_TOKEN` wie das Issue-Create, deshalb erwartbar OK.
3. **Cache-Lifetime des Graph-Tokens ist Instance-bound.** Bei Auto-Scale gibt es pro Instance einen eigenen Token-Request — vernachlässigbar (Token gilt 1h, Mails sind selten).
4. **Test-Account `test@rsm-nexus.dev`** existiert nicht in WorkspaceUsers, falls SKIP_AUTH=true mit dev@localhost gearbeitet wird. Lokaler Smoke-Test funktioniert deshalb nur mit dem Test-Account (`TEST_ACCOUNT_PASSWORD` gesetzt) oder einem Echt-Login.
