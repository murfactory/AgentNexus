import { NextRequest, NextResponse } from "next/server";

// Schema for the actions supported by Copilot (must match manifest)
interface CreateAppRequest {
    appName: string;
    publisher: string;
}

interface StatusRequest {
    repoName: string;
}

/**
 * POST /api/copilot/actions
 * Handles actions triggered by Microsoft 365 Copilot.
 */
export async function POST(req: NextRequest) {
    try {
        // 1. Identify Action (Header or Body structure)
        // In a real plugin, we might use separate paths or a query param ?action=
        // For this demo, we inspect the body.
        
        const body = await req.json();
        const action = req.nextUrl.searchParams.get("action");

        console.log(`[Copilot Action] Received: ${action}`, body);

        if (action === "create_bc_app") {
            const { appName, publisher } = body as CreateAppRequest;
            // Trigger Agent Workflow (Developer Agent)
            // For now, return a structured confirmation
            return NextResponse.json({
                result: `Initiated creation of '${appName}' by '${publisher}'.`,
                nextStep: "Check project status in 2 minutes."
            });
        }

        if (action === "get_project_status") {
             const { repoName } = body as StatusRequest;
             // Call Build Monitor
             // Mock response
             return NextResponse.json({
                 repo: repoName,
                 status: "Build Passing",
                 lastRun: "2 mins ago",
                 activeTickets: 3
             });
        }

        return NextResponse.json({ error: "Unknown Action" }, { status: 400 });

    } catch (e: any) {
        console.error("Copilot Handler Error", e);
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}
