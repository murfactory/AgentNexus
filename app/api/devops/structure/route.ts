import { getAuthenticatedDevOpsService, isErrorResponse } from "@/shared/lib/services/devops-auth";
import { NextResponse } from "next/server";

export async function GET(req: Request) {
    const result = await getAuthenticatedDevOpsService();
    if (isErrorResponse(result)) return result;
    const { service } = result;

    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get("projectId");
    const type = (searchParams.get("type") as "iteration" | "area") || "iteration";

    if (!projectId) return NextResponse.json({ error: "Project ID required" }, { status: 400 });

    try {
        const nodes = await service.getClassificationNodes(projectId, type, 5);
        return NextResponse.json(nodes);
    } catch (error) {
        console.error("Failed to fetch structure:", error);
        return NextResponse.json({ error: "Failed to fetch structure" }, { status: 500 });
    }
}

export async function POST(req: Request) {
    const result = await getAuthenticatedDevOpsService();
    if (isErrorResponse(result)) return result;
    const { service } = result;

    const body = await req.json();
    const { sourceProjectName, targetProjectName } = body;

    if (!sourceProjectName || !targetProjectName) {
        return NextResponse.json({ error: "sourceProjectName and targetProjectName are required" }, { status: 400 });
    }

    try {
        const log = await service.syncProjectStructures(sourceProjectName, targetProjectName);
        return NextResponse.json({ success: true, log });
    } catch (error) {
        console.error("Failed to sync structure:", error);
        return NextResponse.json({ error: error instanceof Error ? error.message : "Sync failed" }, { status: 500 });
    }
}
