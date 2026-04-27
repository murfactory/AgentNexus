import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { getLeadById } from "@/features/leads/lib/queries";
import {
    listResearchReports,
    createResearchReport,
    markResearchRunning,
    saveResearchReport,
    markResearchFailed,
} from "@/features/leads/lib/research-queries";
import { deepResearchLead } from "@/features/leads/lib/deep-research";
import type { UserContext } from "@/features/leads/lib/types";
import { getModelFor } from "@/shared/config/defaults";

export const maxDuration = 300; // 5 minutes for the in-process async generation

async function getUser(): Promise<{ user: UserContext } | { error: NextResponse }> {
    const session = await auth();
    if (!session?.user?.email) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    const denied = await requireTileAccess("leads");
    if (denied) return { error: denied };
    const dbUser = await getUserByEmail(session.user.email);
    if (!dbUser) return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    return { user: { id: dbUser.id, email: dbUser.email, role: (dbUser.role === "admin" ? "admin" : "employee") } };
}

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
    const r = await getUser();
    if ("error" in r) return r.error;
    const { id } = await params;
    try {
        const reports = await listResearchReports(id, r.user);
        return NextResponse.json({ reports });
    } catch (err: any) {
        if (err.message === "NOT_FOUND") return NextResponse.json({ error: "Not found" }, { status: 404 });
        console.error("[/api/leads/[id]/research GET]", err);
        return NextResponse.json({ error: "Failed", detail: err.message }, { status: 500 });
    }
}

export async function POST(_req: NextRequest, { params }: Params) {
    const r = await getUser();
    if ("error" in r) return r.error;
    const { id } = await params;
    try {
        const lead = await getLeadById(id, r.user);
        if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });

        const modelId = getModelFor('leads');
        const reportId = await createResearchReport(id, r.user, modelId);

        // Fire-and-forget: run generation in-process after responding.
        setImmediate(async () => {
            try {
                await markResearchRunning(reportId);
                const result = await deepResearchLead(lead, modelId);
                await saveResearchReport(
                    reportId,
                    JSON.stringify(result.structured),
                    result.narrative_md,
                    result.model
                );
            } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                console.error("[deep-research async]", msg);
                try { await markResearchFailed(reportId, msg); } catch (_) { /* swallow */ }
            }
        });

        return NextResponse.json({ report_id: reportId, status: "queued" }, { status: 202 });
    } catch (err: any) {
        if (err.message === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        if (err.message === "NOT_FOUND") return NextResponse.json({ error: "Not found" }, { status: 404 });
        console.error("[/api/leads/[id]/research POST]", err);
        return NextResponse.json({ error: "Failed", detail: err.message }, { status: 500 });
    }
}
