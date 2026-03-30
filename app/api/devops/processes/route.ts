import { auth } from "@/auth";
import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { NextResponse } from "next/server";

export async function GET() {
    const session = await auth();
    if (!session || !session.accessToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
    const service = new AzureDevOpsService(session.accessToken, org);

    try {
        const processes = await service.getProcesses();
        return NextResponse.json(processes);
    } catch (error) {
        console.error("Failed to fetch processes:", error);
        return NextResponse.json({ error: "Failed to fetch processes" }, { status: 500 });
    }
}
