import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { getKnownRepo } from "@/shared/lib/db/chat-client";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { id } = await ctx.params;
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = await getUserByEmail(session.user.email);
    if (!user || user.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const repo = await getKnownRepo(id);
    if (!repo) return NextResponse.json({ error: "not_found" }, { status: 404 });

    if (repo.source === "github") {
        try {
            const url = `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo_name)}`;
            const r = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
            if (r.ok) {
                const data = await r.json();
                return NextResponse.json({ ok: true, public: true, default_branch: data.default_branch ?? null });
            }
            if (r.status === 404) {
                // Could be private — without an auth token we can't tell for sure.
                return NextResponse.json({
                    ok: false,
                    public: false,
                    message: "Not reachable without a GitHub token (private repo or 404). Verify by attaching the repo in a chat thread.",
                });
            }
            return NextResponse.json({ ok: false, status: r.status });
        } catch (err: any) {
            return NextResponse.json({ ok: false, error: err?.message ?? "fetch_failed" });
        }
    }

    // Azure DevOps: we don't keep a service principal in env for arbitrary repos.
    return NextResponse.json({
        ok: false,
        message: "Automatic verify for Azure DevOps repos is not implemented. Attach the repo in a chat thread to confirm access via the existing DevOps integration.",
    });
}
