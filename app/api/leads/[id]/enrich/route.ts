import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { getLeadById, patchEnrichment } from "@/features/leads/lib/queries";
import { enrichCompany } from "@/features/leads/lib/enrichment";
import type { UserContext } from "@/features/leads/lib/types";

export const maxDuration = 60;

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const denied = await requireTileAccess("leads");
    if (denied) return denied;
    const dbUser = await getUserByEmail(session.user.email);
    if (!dbUser) return NextResponse.json({ error: "User not found" }, { status: 401 });
    const user: UserContext = { id: dbUser.id, email: dbUser.email, role: (dbUser.role === "admin" ? "admin" : "employee") };

    const { id } = await params;
    try {
        const body = await req.json().catch(() => ({}));
        const forceOverwrite = !!body?.force_overwrite;

        const lead = await getLeadById(id, user);
        if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });

        const payload = await enrichCompany(lead.company_name, lead.website);

        const updated = await patchEnrichment(
            id,
            {
                industry: payload.industry,
                employee_range: payload.employee_range,
                country: payload.country,
                hq_city: payload.hq_city,
                website: payload.website,
            },
            JSON.stringify(payload),
            user,
            forceOverwrite
        );
        return NextResponse.json(updated);
    } catch (err: any) {
        if (err.message === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        console.error("[/api/leads/[id]/enrich POST]", err);
        return NextResponse.json({ error: "Enrichment failed", detail: err.message }, { status: 500 });
    }
}
