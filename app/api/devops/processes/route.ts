import { getAuthenticatedDevOpsService, isErrorResponse } from "@/shared/lib/services/devops-auth";
import { NextResponse } from "next/server";

export async function GET() {
    const result = await getAuthenticatedDevOpsService();
    if (isErrorResponse(result)) return result;
    const { service } = result;

    try {
        const processes = await service.getProcesses();
        return NextResponse.json(processes);
    } catch (error) {
        console.error("Failed to fetch processes:", error);
        return NextResponse.json({ error: "Failed to fetch processes" }, { status: 500 });
    }
}
