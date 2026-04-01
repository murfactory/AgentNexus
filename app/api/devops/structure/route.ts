
import { auth } from "@/auth";
import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { NextResponse } from "next/server";

export async function GET(req: Request) {
    const denied = await requireTileAccess("devops");
    if (denied) return denied;

    const session = await auth();
    if (!session || !session.accessToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get("projectId");
    const type = searchParams.get("type") as "iteration" | "area" || "iteration";

    if (!projectId) return NextResponse.json({ error: "Project ID required" }, { status: 400 });

    const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
    const service = new AzureDevOpsService(session.accessToken, org);

    try {
        // Fetch depth 5 to show a good tree
        const nodes = await service.getClassificationNodes(projectId, type, 5);
        return NextResponse.json(nodes);
    } catch (error) {
        console.error("Failed to fetch structure:", error);
        return NextResponse.json({ error: "Failed to fetch structure" }, { status: 500 });
    }
}

export async function POST(req: Request) {
    const denied = await requireTileAccess("devops");
    if (denied) return denied;

    const session = await auth();
    if (!session || !session.accessToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json();
    const { sourceProjectName, targetProjectName } = body;

    const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
    const service = new AzureDevOpsService(session.accessToken, org);

    try {
        console.log(`[API] Structure sync requested: ${sourceProjectName} -> ${targetProjectName}`);
        const log = await service.syncProjectStructures(sourceProjectName, targetProjectName);
        return NextResponse.json({ success: true, log });
    } catch (error) {
         console.error("Failed to sync structure:", error);
        return NextResponse.json({ error: error instanceof Error ? error.message : "Sync failed" }, { status: 500 });
    }
}
