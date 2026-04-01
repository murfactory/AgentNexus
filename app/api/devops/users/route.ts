import { auth } from "@/auth";
import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { NextResponse } from "next/server";

export async function GET() {
    const denied = await requireTileAccess("devops");
    if (denied) return denied;

    const session = await auth();
    if (!session || !session.accessToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
    const service = new AzureDevOpsService(session.accessToken, org);

    try {
        const users = await service.getUsers();
        // Filter out system users/groups if needed, usually we want 'aad' origin users
        // descriptor usually starts with 'aad.' for Azure AD users.
        const humanUsers = users.filter((u: any) => u.origin === "aad" || u.origin === "ad");
        return NextResponse.json(humanUsers);
    } catch (error) {
        console.error("Failed to fetch users:", error);
        return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 });
    }
}

export async function POST(req: Request) {
    const denied = await requireTileAccess("devops");
    if (denied) return denied;

    const session = await auth();
    if (!session || !session.accessToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { projectName, userDescriptors } = await req.json();
     const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
    const service = new AzureDevOpsService(session.accessToken, org);
    
    try {
        await service.addUsersToProject(projectName, userDescriptors);
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error("Failed to add users:", error);
        return NextResponse.json({ error: error instanceof Error ? error.message : "Failed to add users" }, { status: 500 });
    }
}
