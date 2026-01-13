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
        // Create queries in parallel with a limit (e.g., 5 concurrent requests)
        const BATCH_SIZE = 5;
        for (let i = 0; i < queries.length; i += BATCH_SIZE) {
            const batch = queries.slice(i, i + BATCH_SIZE);
            const batchResults = await Promise.allSettled(batch.map(async (q: any) => {
                 return service.createQuery(targetProjectId, "Shared Queries", q.name, q.wiql, q.isFolder);
            }));
            
            batchResults.forEach((result, index) => {
                if (result.status === "fulfilled") {
                    count++;
                } else {
                    console.error(`Failed to create query ${batch[index].name}:`, result.reason);
                }
            });
            
            // Small delay to be gentle on the API
            await new Promise(resolve => setTimeout(resolve, 500));
        }
        return NextResponse.json({ success: true, count });
    } catch (e) {
         console.error("Failed to create queries:", e);
        return NextResponse.json({ error: e instanceof Error ? e.message : "Failed to create queries" }, { status: 500 });
    }
}
