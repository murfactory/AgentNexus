import { NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { listKnownRepos } from "@/shared/lib/db/chat-client";

export const runtime = "nodejs";

export async function GET() {
    const denied = await requireTileAccess("chat");
    if (denied) return denied;
    const repos = await listKnownRepos(false);
    return NextResponse.json({
        repos: repos.map((r) => ({
            id: r.id,
            key: r.key,
            name: r.name,
            source: r.source,
            owner: r.owner,
            repo_name: r.repo_name,
            default_branch: r.default_branch,
            kind: r.kind,
        })),
    });
}
