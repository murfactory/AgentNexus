import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getProjectTemplates, createProjectFromTemplate } from "@/shared/lib/db/workspace-client";

export const runtime = "nodejs";

// GET /api/workspace/templates — list available project templates
export async function GET() {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    try {
        const templates = await getProjectTemplates();
        return NextResponse.json(templates);
    } catch (err: any) {
        console.error("[API /templates GET]", err.message);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}

// POST /api/workspace/templates — create project from template
export async function POST(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    try {
        const { templateId, projectName, description, budgetHours, budgetAmount } = await req.json();
        if (!templateId || !projectName) {
            return NextResponse.json({ error: "templateId and projectName required" }, { status: 400 });
        }

        const result = await createProjectFromTemplate(
            session.user.email,
            projectName,
            description || "",
            templateId,
            budgetHours || 0,
            budgetAmount || 0
        );

        return NextResponse.json(result, { status: 201 });
    } catch (err: any) {
        console.error("[API /templates POST]", err.message);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
