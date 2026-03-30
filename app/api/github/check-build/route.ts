import { NextRequest, NextResponse } from 'next/server';
import { checkBuildStatus } from '@/shared/lib/github/github-workflow';
import { auth } from '@/auth';

export async function POST(request: NextRequest) {
    try {
        const { repoUrl } = await request.json();

        if (!repoUrl) {
            return NextResponse.json({ success: false, error: 'Repo URL is required' }, { status: 400 });
        }

        // Extract owner and repo from URL
        // Format: https://github.com/owner/repo
        const urlParts = repoUrl.split('/');
        if (urlParts.length < 5) {
            return NextResponse.json({ success: false, error: 'Invalid Repo URL' }, { status: 400 });
        }

        const owner = urlParts[3];
        const repo = urlParts[4];

        // Security Hardening: Refuse to check builds outside the allowed organization
        if (process.env.GITHUB_ALLOWED_ORG && owner.toLowerCase() !== process.env.GITHUB_ALLOWED_ORG.toLowerCase()) {
            return NextResponse.json({
                success: false,
                error: `Security Violation: This app is restricted to the '${process.env.GITHUB_ALLOWED_ORG}' organization.`
            }, { status: 403 });
        }

        const session = await auth();
        const token = session?.accessToken;

        // We can fall back to env token only if strictly necessary, but better to enforce user token for private orgs
        if (!token && !process.env.GITHUB_TOKEN) {
            return NextResponse.json({ success: false, error: "No GitHub token available" }, { status: 401 });
        }

        const status = await checkBuildStatus(owner, repo, { token });

        return NextResponse.json({
            success: true,
            status: status.status,
            conclusion: status.conclusion,
            runUrl: status.runUrl,
            artifactUrl: status.artifactUrl
        });

    } catch (error) {
        return NextResponse.json(
            { success: false, error: error instanceof Error ? error.message : 'Failed to check build' },
            { status: 500 }
        );
    }
}
