import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getProjectDashboard, getProjects, getProjectBudgetUsage } from "@/shared/lib/db/workspace-client";

export const runtime = "nodejs";

// GET /api/workspace/dashboard?projectId=1 or ?all=true
export async function GET(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    try {
        const projectId = req.nextUrl.searchParams.get("projectId");
        const all = req.nextUrl.searchParams.get("all");

        if (projectId) {
            const dashboard = await getProjectDashboard(parseInt(projectId));
            if (!dashboard) return NextResponse.json({ error: "Project not found" }, { status: 404 });
            return NextResponse.json(dashboard);
        }

        if (all === "true") {
            // Return summary for all projects
            const projects = await getProjects();
            const summaries = await Promise.all(projects.map(async (p) => {
                const usage = await getProjectBudgetUsage(p.id);
                return {
                    id: p.id,
                    name: p.name,
                    is_internal: p.is_internal,
                    budget_hours: p.budget_hours,
                    budget_amount: p.budget_amount,
                    used_hours: usage.total_hours,
                    total_entries: usage.total_entries,
                    remaining_hours: p.budget_hours > 0 ? p.budget_hours - usage.total_hours : null,
                    usage_percent: p.budget_hours > 0 ? Math.round((usage.total_hours / p.budget_hours) * 100) : null,
                };
            }));
            return NextResponse.json(summaries);
        }

        return NextResponse.json({ error: "Provide projectId or all=true" }, { status: 400 });
    } catch (err: any) {
        console.error("[API /dashboard GET]", err.message);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
