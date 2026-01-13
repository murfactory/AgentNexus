import { auth } from "@/auth";
import { AzureDevOpsService } from "@/lib/azure-devops-service";
import { NextResponse } from "next/server";

export async function GET(req: Request) {
    const session = await auth();
    if (!session || !session.accessToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    
    const { searchParams } = new URL(req.url);
    const projectName = searchParams.get("projectName");
    
    if (!projectName) {
         return NextResponse.json({ error: "Project Name required" }, { status: 400 });
    }

    const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
    const service = new AzureDevOpsService(session.accessToken, org);

    try {
        const queries = await service.getQueries(projectName);
        return NextResponse.json(queries);
    } catch (error) {
        console.error("Failed to fetch queries:", error);
        return NextResponse.json({ error: "Failed to fetch queries" }, { status: 500 });
    }
}

export async function POST(req: Request) {
    const session = await auth();
     if (!session || !session.accessToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    
    const body = await req.json();
    const { targetProjectId, queries } = body;
    // queries: array of { name, wiql, path, isFolder }
    
    const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
    const service = new AzureDevOpsService(session.accessToken, org);
    
    try {
        let count = 0;
        // Simple flat creation for now, ignoring deep folder structure recreation if complex
        // Or expecting simple list.
        for (const q of queries) {
             // Query Path must likely include "Shared Queries" if we want it there.
             // However, the API endpoint `_apis/wit/queries/{parent}` takes the ID or Path of the parent.
             // If we want to create in "Shared Queries", passing "Shared Queries" as path works.
             // But if we want to create folders, we need to be careful.
             // For V1, let's keep it flat in "Shared Queries".
             
             // Check if folders need to be created? 
             // Simplification: Put everything in "Shared Queries".
             await service.createQuery(targetProjectId, "Shared Queries", q.name, q.wiql, q.isFolder);
             count++;
        }
        return NextResponse.json({ success: true, count });
    } catch (e) {
         console.error("Failed to create queries:", e);
        return NextResponse.json({ error: "Failed to create queries" }, { status: 500 });
    }
}
