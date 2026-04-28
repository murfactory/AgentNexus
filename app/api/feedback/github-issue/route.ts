// app/api/feedback/github-issue/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { Octokit } from "octokit";
import { randomUUID } from "crypto";
import type {
  FeedbackContext,
  FeedbackType,
  ConsoleEntry,
} from "@/features/feedback/lib/types";
import {
  FEEDBACK_ACCEPTED_MIME,
  FEEDBACK_DESC_MIN,
  FEEDBACK_MAX_SCREENSHOT_BYTES,
  FEEDBACK_TITLE_MAX,
  FEEDBACK_TITLE_MIN,
} from "@/features/feedback/lib/types";
import { insertFeedbackReport, lookupUserIdByEmail } from "@/shared/lib/db/feedback-reports-client";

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

function getRepo(): { owner: string; repo: string; rawBase: string } {
  const fullName = (process.env.FEEDBACK_GITHUB_REPO || DEFAULT_REPO).trim();
  const [owner, repo] = fullName.split("/");
  if (!owner || !repo) {
    throw new Error(`Invalid FEEDBACK_GITHUB_REPO: ${fullName}`);
  }
  const base = process.env.AUTH_GITHUB_ENTERPRISE_URL?.replace(/\/$/, "") || "https://github.com";
  return { owner, repo, rawBase: `${base}/${owner}/${repo}/raw/main` };
}

function extFromMime(mime: string): string {
  if (mime === "image/png") return "png";
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/webp") return "webp";
  throw new Error(`Unsupported mime: ${mime}`);
}

function monthSegment(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatConsoleLogs(entries: ConsoleEntry[]): string {
  if (!entries.length) return "_Keine Console-Einträge erfasst._";
  const lines = entries.map((e) => {
    const ts = new Date(e.ts).toISOString();
    return `[${ts}] ${e.level}: ${e.args.join(" ")}`;
  });
  return ["```", ...lines, "```"].join("\n");
}

function buildIssueBody(params: {
  type: FeedbackType;
  whatBroke?: string;
  expected?: string;
  description?: string;
  userName: string;
  userEmail: string;
  context: FeedbackContext;
  screenshotRawUrl: string | null;
}): string {
  const { type, whatBroke, expected, description, userName, userEmail, context, screenshotRawUrl } = params;
  const parts: string[] = [];
  parts.push(`> Gemeldet von **${userName}** (<${userEmail}>) am ${context.timestamp}`);
  parts.push("");
  if (type === "bug") {
    parts.push("## Was funktioniert nicht?");
    parts.push(whatBroke ?? "");
    parts.push("");
    parts.push("## Was hast du erwartet?");
    parts.push(expected ?? "");
    parts.push("");
  } else {
    parts.push("## Beschreibung");
    parts.push(description ?? "");
    parts.push("");
  }
  if (screenshotRawUrl) {
    parts.push("## Screenshot");
    parts.push(`![Screenshot](${screenshotRawUrl})`);
    parts.push("");
  }
  parts.push("<details>");
  parts.push("<summary>Technischer Kontext</summary>");
  parts.push("");
  parts.push(`- **URL:** ${context.url}`);
  parts.push(`- **Locale:** ${context.locale}`);
  parts.push(`- **Viewport:** ${context.viewport.w}×${context.viewport.h}`);
  parts.push(`- **User-Agent:** ${context.userAgent}`);
  parts.push(`- **Timestamp:** ${context.timestamp}`);
  parts.push("");
  parts.push("### Letzte Console-Logs");
  parts.push(formatConsoleLogs(context.consoleLogs));
  parts.push("");
  parts.push("</details>");
  parts.push("");
  parts.push("---");
  parts.push("_Automatisch erstellt via Feedback-Widget._");
  return parts.join("\n");
}

function formatTitle(type: FeedbackType, title: string): string {
  const prefix = type === "bug" ? "[Bug]" : "[Feature]";
  return `${prefix} ${title}`.slice(0, 200);
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const form = await req.formData();
    const type = String(form.get("type") || "") as FeedbackType;
    const title = String(form.get("title") || "").trim();
    const whatBroke = form.get("whatBroke") ? String(form.get("whatBroke")).trim() : undefined;
    const expected = form.get("expected") ? String(form.get("expected")).trim() : undefined;
    const description = form.get("description") ? String(form.get("description")).trim() : undefined;
    const contextRaw = String(form.get("context") || "");
    const screenshot = form.get("screenshot");

    if (type !== "bug" && type !== "feature") {
      return NextResponse.json({ error: "Invalid type" }, { status: 400 });
    }
    if (title.length < FEEDBACK_TITLE_MIN || title.length > FEEDBACK_TITLE_MAX) {
      return NextResponse.json({ error: "Invalid title length" }, { status: 400 });
    }
    if (type === "bug") {
      if (!whatBroke || whatBroke.length < FEEDBACK_DESC_MIN) {
        return NextResponse.json({ error: "whatBroke too short" }, { status: 400 });
      }
      if (!expected || expected.length < FEEDBACK_DESC_MIN) {
        return NextResponse.json({ error: "expected too short" }, { status: 400 });
      }
    } else {
      if (!description || description.length < FEEDBACK_DESC_MIN) {
        return NextResponse.json({ error: "description too short" }, { status: 400 });
      }
    }

    let context: FeedbackContext;
    try {
      context = JSON.parse(contextRaw);
    } catch {
      return NextResponse.json({ error: "Invalid context JSON" }, { status: 400 });
    }

    const octokit = getOctokit();
    const { owner, repo, rawBase } = getRepo();

    let screenshotRawUrl: string | null = null;
    if (screenshot && screenshot instanceof File && screenshot.size > 0) {
      if (screenshot.size > FEEDBACK_MAX_SCREENSHOT_BYTES) {
        return NextResponse.json({ error: "Screenshot too large" }, { status: 400 });
      }
      if (!FEEDBACK_ACCEPTED_MIME.includes(screenshot.type as (typeof FEEDBACK_ACCEPTED_MIME)[number])) {
        return NextResponse.json({ error: "Unsupported screenshot type" }, { status: 400 });
      }
      const ext = extFromMime(screenshot.type);
      const path = `.feedback-attachments/${monthSegment()}/${randomUUID()}.${ext}`;
      const buf = Buffer.from(await screenshot.arrayBuffer());
      await octokit.rest.repos.createOrUpdateFileContents({
        owner,
        repo,
        path,
        message: `feedback: attach screenshot for upcoming issue`,
        content: buf.toString("base64"),
        branch: "main",
      });
      screenshotRawUrl = `${rawBase}/${path}`;
    }

    const body = buildIssueBody({
      type,
      whatBroke,
      expected,
      description,
      userName: session.user.name || "Unbekannter Nutzer",
      userEmail: session.user.email || "unknown@unknown",
      context,
      screenshotRawUrl,
    });

    const { data: issue } = await octokit.rest.issues.create({
      owner,
      repo,
      title: formatTitle(type, title),
      body,
      labels: ["user-feedback", type === "bug" ? "bug" : "feature-request"],
    });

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

    return NextResponse.json({ issueUrl: issue.html_url, issueNumber: issue.number });
  } catch (err: unknown) {
    console.error("[feedback/github-issue] failed:", err);
    return NextResponse.json(
      { error: "Feedback konnte nicht erstellt werden. Bitte erneut versuchen." },
      { status: 500 }
    );
  }
}
