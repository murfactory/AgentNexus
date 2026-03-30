import { NextRequest, NextResponse } from "next/server";
import { githubService } from "@/shared/lib/services/github-service";

export async function POST(req: NextRequest) {
    try {
        const { name, description, organization, files } = await req.json();

        if (!name) {
            return NextResponse.json({ error: "Repository name is required" }, { status: 400 });
        }

        // 1. Create Repository
        // Note: Uses GITHUB_TOKEN from env (Service Account) for consistent Agent permissions
        const repo = await githubService.createRepository(name, description || "Created by AgentNexus", organization);

        // 2. Push Initial Files (if provided)
        if (files && Array.isArray(files) && files.length > 0) {
            await githubService.pushFiles(repo.owner.login, repo.name, files, "Scaffolded by AgentNexus 🤖");
        }

        return NextResponse.json({ 
            success: true, 
            repoUrl: repo.html_url,
            cloneUrl: repo.clone_url,
            owner: repo.owner.login,
            name: repo.name
        });

    } catch (e: any) {
        console.error("GitHub API Error", e);
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}
