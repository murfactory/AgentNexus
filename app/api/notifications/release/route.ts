// app/api/notifications/release/route.ts
import { NextRequest, NextResponse } from "next/server";
import { Octokit } from "octokit";
import { getLastDeployedSha, recordProdRelease } from "@/shared/lib/db/prod-releases-client";
import { insertReleaseNotificationsForAllUsers } from "@/shared/lib/db/notifications-client";
import { summarizeRelease } from "@/shared/lib/release/summarize-release";

export const runtime = "nodejs";
// LLM summary + GitHub round-trips per PR; cron-style endpoint, no streaming.
export const maxDuration = 300;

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
  // Reuse FEEDBACK_GITHUB_REPO so we don't duplicate the env var; both features
  // talk to the same repo on the same GHE instance.
  const [owner, repo] = (process.env.FEEDBACK_GITHUB_REPO || DEFAULT_REPO).trim().split("/");
  if (!owner || !repo) throw new Error("Invalid FEEDBACK_GITHUB_REPO");
  return { owner, repo };
}

// Squash merges produce subjects like "fix(swarm): bottom-up layout (#130)".
// Anything without a trailing PR-number — direct commits to main, merge
// commits without squash — is silently skipped, which is fine: those don't
// represent something a user would call "PR #X went live".
function extractPrNumbers(commitMessages: string[]): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const msg of commitMessages) {
    const firstLine = msg.split("\n")[0];
    const m = firstLine.match(/\(#(\d+)\)\s*$/);
    if (!m) continue;
    const n = Number(m[1]);
    if (!Number.isFinite(n) || seen.has(n)) continue;
    seen.add(n);
    out.push(n);
  }
  return out;
}

interface RunStats {
  bootstrap: boolean;
  prsConsidered: number;
  prsNotified: number;
  rowsInserted: number;
  prsFailed: number;
}

export async function POST(req: NextRequest) {
  const expected = process.env.RELEASE_NOTIFY_API_KEY;
  if (!expected) {
    return NextResponse.json({ error: "RELEASE_NOTIFY_API_KEY not configured" }, { status: 500 });
  }
  const apiKey = req.headers.get("x-api-key");
  if (apiKey !== expected) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { deployedSha?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const deployedSha = body.deployedSha?.trim();
  if (!deployedSha || !/^[0-9a-f]{7,40}$/i.test(deployedSha)) {
    return NextResponse.json({ error: "deployedSha must be a git SHA" }, { status: 400 });
  }

  const stats: RunStats = { bootstrap: false, prsConsidered: 0, prsNotified: 0, rowsInserted: 0, prsFailed: 0 };

  const lastSha = await getLastDeployedSha();
  if (lastSha == null) {
    // First-ever call — only baseline, do not flood users with N old PRs.
    await recordProdRelease(deployedSha);
    stats.bootstrap = true;
    return NextResponse.json({ ok: true, stats });
  }
  if (lastSha === deployedSha) {
    // Same commit deployed twice — nothing new.
    return NextResponse.json({ ok: true, stats });
  }

  const octokit = getOctokit();
  const { owner, repo } = getRepo();

  let prNumbers: number[] = [];
  try {
    const compare = await octokit.rest.repos.compareCommits({ owner, repo, base: lastSha, head: deployedSha });
    const messages = (compare.data.commits ?? []).map((c) => c.commit?.message ?? "");
    prNumbers = extractPrNumbers(messages);
  } catch (err) {
    console.error("[release-notify] compareCommits failed:", err);
    return NextResponse.json({ error: "compareCommits failed", detail: String(err) }, { status: 502 });
  }

  stats.prsConsidered = prNumbers.length;

  for (const prNumber of prNumbers) {
    try {
      const [{ data: pr }, { data: filesData }] = await Promise.all([
        octokit.rest.pulls.get({ owner, repo, pull_number: prNumber }),
        octokit.rest.pulls.listFiles({ owner, repo, pull_number: prNumber, per_page: 30 }),
      ]);

      const summary = await summarizeRelease({
        prNumber,
        prTitle: pr.title,
        prBody: pr.body ?? null,
        changedFiles: filesData.map((f) => f.filename),
      });

      const inserted = await insertReleaseNotificationsForAllUsers({
        prNumber,
        title: summary.headline,
        body: summary.body,
        linkUrl: pr.html_url,
      });
      stats.prsNotified++;
      stats.rowsInserted += inserted;
    } catch (err) {
      console.error("[release-notify] failed for PR", prNumber, err);
      stats.prsFailed++;
      // Continue with other PRs — one bad PR shouldn't block the rest.
    }
  }

  // Record the new prod baseline last, so a partial failure can be retried by
  // re-invoking with the same deployedSha (UNIQUE index on Notifications
  // de-dupes the rows that already landed).
  await recordProdRelease(deployedSha);

  return NextResponse.json({ ok: true, stats });
}
