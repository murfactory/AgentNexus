import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { debugAgent } from "@/features/agents/lib/specialized/debug-agent";
import { buildMonitor } from "@/shared/lib/github/build-monitor";
import { githubService } from "@/shared/lib/services/github-service";

/**
 * POST /api/factory/automator
 * 
 * Orchestrates the "Self-Healing Pipeline":
 * 1. Checks build status
 * 2. If failed, invokes Debug Agent
 * 3. Applies fixes
 * 4. Triggers new build (via push)
 */
export async function POST(req: NextRequest) {
    const denied = await requireTileAccess("factory");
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

        // 3. Apply Fixes
        // Note: This commits directly to main! In production, should create a PR.
        const result = await debugAgent.applyFixes(owner, repo, analysis.fixes);
        
        return NextResponse.json({
            status: "attempting_fix",
            files_patched: result.files,
            analysis
        });

    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}
