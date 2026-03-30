import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getProjects, addProject, updateProject, deleteProject, getProjectBudgetUsage } from "@/shared/lib/db/workspace-client";

export const runtime = "nodejs";

export async function GET() {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    try {
        const projects = await getProjects();

        // Enrich with budget usage
        const enriched = await Promise.all(projects.map(async (p) => {
            const usage = await getProjectBudgetUsage(p.id);
            return { ...p, used_hours: usage.total_hours, total_entries: usage.total_entries };
        }));

        return NextResponse.json(enriched);
    } catch (err: any) {
        console.error("[API /projects GET]", err.message);
        const status = err.message?.includes("configuration missing") ? 503 : 500;
        return NextResponse.json({ error: "Failed to load projects", detail: err.message }, { status });
    }
}

export async function POST(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    try {
        const { name, description, is_internal, budget_hours, budget_amount } = await req.json();
        if (!name) return NextResponse.json({ error: "Name required" }, { status: 400 });

        const project = await addProject(session.user.email, name, description, is_internal, budget_hours, budget_amount);
        return NextResponse.json(project, { status: 201 });
    } catch (err: any) {
        console.error("[API /projects POST]", err.message);
        return NextResponse.json({ error: "Failed to create project", detail: err.message }, { status: 500 });
    }
}

export async function PATCH(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    try {
        const { id, name, description, is_internal, budget_hours, budget_amount } = await req.json();
        if (!id || !name) return NextResponse.json({ error: "ID and name required" }, { status: 400 });

        await updateProject(id, name, description, is_internal, budget_hours, budget_amount);
        return NextResponse.json({ ok: true });
    } catch (err: any) {
        console.error("[API /projects PATCH]", err.message);
        return NextResponse.json({ error: "Failed to update project", detail: err.message }, { status: 500 });
    }
}

export async function DELETE(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    try {
        const { id } = await req.json();
        if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });

        await deleteProject(id);
        return NextResponse.json({ ok: true });
    } catch (err: any) {
        console.error("[API /projects DELETE]", err.message);
        return NextResponse.json({ error: "Failed to delete project", detail: err.message }, { status: 500 });
    }
}
