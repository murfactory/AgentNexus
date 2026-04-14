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
 * 3. Applies fixes via PR (not direct main commit)
 * 4. Triggers new build
 */
export async function POST(req: NextRequest) {
    const denied = await requireTileAccess("al-app-factory");
    if (denied) return denied;

    try {
        const { owner, repo } = await req.json();
        
        if (!owner || !repo) {
            return NextResponse.json({ error: "Owner and Repo required" }, { status: 400 });
        }

        // 1. Check Build
        const buildStatus = await buildMonitor.checkBuild(owner, repo);
        
        if (buildStatus.conclusion !== 'failure') {
             return NextResponse.json({ 
                status: "healthy", 
                message: "Build is passing or in progress", 
                buildUrl: buildStatus.runUrl 
            });
        }

        // 2. Troubleshoot
        const analysis = await debugAgent.troubleshootBuild(owner, repo);
        
        if (!analysis.fixes || analysis.fixes.length === 0) {
             return NextResponse.json({ 
                status: "failed_no_fix", 
                message: "Build failed but agent could not generate fixes", 
                analysis 
            });
        }

        // 3. Apply Fixes via PR
        const branchName = `fix/auto-${Date.now()}`;
        await githubService.createBranch(owner, repo, branchName);

        const filesToPush: Array<{ path: string; content: string }> = [];
        for (const fix of analysis.fixes) {
            const codeBlockMatch = fix.suggestion.match(/```(?:al)?\n([\s\S]*?)\n```/);
            const content = codeBlockMatch ? codeBlockMatch[1] : fix.suggestion;
            filesToPush.push({ path: fix.error.file, content });
        }

        await githubService.pushFilesToBranch(owner, repo, branchName, filesToPush, "Auto-fix by Debug Agent");

        const pr = await githubService.createPullRequest(
            owner, repo,
            `fix: auto-fix build errors (${analysis.fixes.length} files)`,
            `## Auto-Fix by Debug Agent\n\nFixed ${analysis.fixes.length} compiler error(s).\n\n${analysis.fixes.map((f: any) => `- \`${f.error.code}\` in \`${f.error.file}\``).join('\n')}`,
            branchName
        );

        return NextResponse.json({
            status: "fix_proposed",
            prUrl: pr.html_url,
            prNumber: pr.number,
            files_patched: filesToPush.length,
            analysis
        });

    } catch (e: any) {
        console.error('Automator error:', e);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
