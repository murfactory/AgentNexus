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
    const raw = data.state;
    if (raw !== "open" && raw !== "closed") {
      // Defensive: GHE may add states in the future. Don't silently skip — bump and retry.
      await bumpNotifyAttempts(report.id);
      stats.failed++;
      return;
    }
    issueState = raw;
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
    // Send mail FIRST. If it fails, we retry on the next tick without leaving
    // an orphaned in-app notification for a mail that never arrived.
    const mail = buildFeedbackResolvedMail({
      reporterName: report.reporter_name,
      reportType: report.report_type,
      issueTitle: report.title,
      issueNumber: report.issue_number,
      issueUrl: report.issue_url,
      appUrl: appUrl(),
    });
    await sendMail({ to: report.reporter_email, subject: mail.subject, htmlBody: mail.html });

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
