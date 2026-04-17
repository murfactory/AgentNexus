import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { debugAgent } from "@/features/agents/lib/specialized/debug-agent";
import { buildMonitor } from "@/shared/lib/github/build-monitor";
import { githubService } from "@/shared/lib/services/github-service";

/**
 * POST /api/al-app-factory/automator
 *
 * Orchestrates the "Self-Healing Pipeline":
 * 1. Checks build status
 * 2. If failed, invokes Debug Agent
 * 3. Applies fixes directly to the target branch (default: main, extend-mode: feature branch)
 * 4. Triggers new build
 *
 * Body:
 *   - owner, repo (required)
 *   - branch (optional, default "main"): target branch to commit fixes on
 *   - failingRunId (optional): hint from caller that identified the failed run
 */
export async function POST(req: NextRequest) {
    const denied = await requireTileAccess("al-app-factory");
    if (denied) return denied;

    try {
        const { owner, repo, branch = "main", failingRunId } = await req.json();

        if (!owner || !repo) {
            return NextResponse.json({ error: "Owner and Repo required" }, { status: 400 });
        }

        // 1. Check Build
        const buildStatus = await buildMonitor.checkBuild(owner, repo);

        if (buildStatus.conclusion !== 'failure') {
             return NextResponse.json({
                status: "healthy",
                message: "Build is passing or in progress",
                buildUrl: buildStatus.runUrl,
                failingRunId,
            });
        }

        // 2. Troubleshoot
        const analysis = await debugAgent.troubleshootBuild(owner, repo);

        if (!analysis.fixes || analysis.fixes.length === 0) {
             return NextResponse.json({
                status: "failed_no_fix",
                message: "Build failed but agent could not generate fixes",
                analysis,
                failingRunId,
            });
        }

        // 3. Apply Fixes directly on the target branch (branch-aware commit)
        const filesToPush: Array<{ path: string; content: string }> = [];
        for (const fix of analysis.fixes) {
            const codeBlockMatch = fix.suggestion.match(/```(?:al)?\n([\s\S]*?)\n```/);
            const content = codeBlockMatch ? codeBlockMatch[1] : fix.suggestion;
            filesToPush.push({ path: fix.error.file, content });
        }

        await githubService.pushFiles(owner, repo, filesToPush, "AI auto-fix by Debug Agent", branch);

        return NextResponse.json({
            status: "fix_applied",
            branch,
            files_patched: filesToPush.length,
            failingRunId,
            analysis,
        });

    } catch (e: any) {
        console.error('Automator error:', e);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
