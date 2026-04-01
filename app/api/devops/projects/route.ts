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

    // Determine token and org
    // Note: session.accessToken comes from the JWT callback. 
    // If signed in with GitHub, this might be a GH token.
    // If signed in with Azure, it's an Azure token.
    // We need to handle this distinction or rely on user being signed in via Azure for this feature.
    // For now, assume if they access this, they have a valid Azure token or we handle the error.
    
    // Check if the token looks like a JWT (Azure) or Opaque (GitHub). 
    // Actually, we should probably check the provider in the session if possible, or try/catch.
    
    const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
    const service = new AzureDevOpsService(session.accessToken, org);

    try {
        const projects = await service.getProjects();
        return NextResponse.json(projects);
    } catch (error) {
        console.error("Failed to fetch projects:", error);
        return NextResponse.json({ error: "Failed to fetch projects. Ensure you are logged in with Microsoft Entra ID." }, { status: 500 });
    }
}

export async function POST(req: Request) {
    const denied = await requireTileAccess("devops");
    if (denied) return denied;

    const session = await auth();
    if (!session || !session.accessToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { name, description, processId } = await req.json();

    if (!name || !processId) {
        return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
    const service = new AzureDevOpsService(session.accessToken, org);

    try {
        const project = await service.createProject(name, description || "", processId);
        return NextResponse.json(project);
    } catch (error: any) {
        console.error("Failed to create project (FULL):", JSON.stringify(error, Object.getOwnPropertyNames(error)));
        // Return the actual error message to the client for debugging
        return NextResponse.json({ 
            error: "Failed to create project", 
            details: error?.response?.data?.message || error?.message || String(error) 
        }, { status: 500 });
    }
}
