import { getAuthenticatedDevOpsService, isErrorResponse } from "@/shared/lib/services/devops-auth";
import { NextResponse } from "next/server";

export async function GET(req: Request) {
    const result = await getAuthenticatedDevOpsService();
    if (isErrorResponse(result)) return result;
    const { service } = result;

    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get("projectId");

    if (!projectId) return NextResponse.json({ error: "projectId required" }, { status: 400 });

    try {
        const iterations = await service.listIterations(projectId);
        return NextResponse.json(iterations);
    } catch (error) {
        console.error("Failed to fetch iterations:", error);
        return NextResponse.json({ error: "Failed to fetch iterations" }, { status: 500 });
    }
}
