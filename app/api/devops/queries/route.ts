import { auth } from "@/auth";
import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { NextResponse } from "next/server";

export async function GET(req: Request) {
    const denied = await requireTileAccess("devops");
    if (denied) return denied;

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
    const denied = await requireTileAccess("devops");
    if (denied) return denied;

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
        
        // 1. Calculate depth and group by depth
        // Path example: "Shared Queries/MyFolder/MyQuery"
        // Depth 0: "Shared Queries/A" (2 parts) -> We can standardize depth based on slashed.
        // "Shared Queries" is the root (provided by system).
        // "Shared Queries/A" has parent "Shared Queries".
        
        const queriesWithDepth = queries.map((q: any) => ({
            ...q,
            depth: (q.path.match(/\//g) || []).length
        }));

        // Sort by depth to determine order of levels
        queriesWithDepth.sort((a: any, b: any) => a.depth - b.depth);

        if (queriesWithDepth.length === 0) return NextResponse.json({ success: true, count: 0 });

        // Group by depth
        const depthGroups = new Map<number, any[]>();
        queriesWithDepth.forEach((q: any) => {
            const list = depthGroups.get(q.depth) || [];
            list.push(q);
            depthGroups.set(q.depth, list);
        });

        const depths = Array.from(depthGroups.keys()).sort((a, b) => a - b);

        let skipped = 0;
        let failed = 0;
        const errors: string[] = [];

        // 2. Process level by level
        for (const depth of depths) {
            const levelQueries = depthGroups.get(depth) || [];
            console.log(`Processing depth ${depth} with ${levelQueries.length} queries...`);

            // Execute this level in parallel (parents are guaranteed to be in previous levels)
            // We use Promise.allSettled to ensure one failure doesn't stop the whole level (but might affect children? Yes. But better than stopping all).
            
            // Limit concurrency within level if necessary (e.g. max 20 at a time)
            const CONCURRENCY_LIMIT = 20;
            for (let i = 0; i < levelQueries.length; i += CONCURRENCY_LIMIT) {
                const batch = levelQueries.slice(i, i + CONCURRENCY_LIMIT);
                
                await Promise.allSettled(batch.map(async (q: any) => {
                    // Determine parent path
                    let parentPath = "Shared Queries";
                    const pathParts = q.path.split("/");
                    if (pathParts.length > 2) {
                         parentPath = pathParts.slice(0, pathParts.length - 1).join("/");
                    }

                    try {
                        const res = await service.createQuery(targetProjectId, parentPath, q.name, q.wiql, q.isFolder);
                        // Check if result has ID (meaning created)
                        if (res && res.id) {
                            count++;
                        } else if (res && res.error) {
                             failed++;
                             const errorMsg = `Failed '${q.name}': ${typeof res.error === 'string' ? res.error : JSON.stringify(res.error)}`;
                             console.error(errorMsg);
                             errors.push(errorMsg);
                        }
                    } catch (err: any) {
                         // 409 Conflict means it already exists
                         if (err.message && (err.message.includes("409") || err.message.includes("already exists"))) {
                             console.log(`Query '${q.name}' already exists.`);
                             skipped++;
                         } else {
                             const errorMsg = `Failed '${q.name}': ${err.message}`;
                             console.error(errorMsg);
                             errors.push(errorMsg);
                             failed++;
                         }
                    }
                }));
            }
        }
        
        return NextResponse.json({ success: true, count, skipped, failed, errors });
    } catch (e) {
         console.error("Failed to create queries:", e);
        return NextResponse.json({ error: e instanceof Error ? e.message : "Failed to create queries" }, { status: 500 });
    }
}

export async function DELETE(req: Request) {
    const denied = await requireTileAccess("devops");
    if (denied) return denied;

    const session = await auth();
    if (!session || !session.accessToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { projectId, queryIds } = body; // Array of IDs or Paths

    if (!projectId || !Array.isArray(queryIds)) {
        return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
    const service = new AzureDevOpsService(session.accessToken, org);

    try {
        let deletedCount = 0;
        // Process sequentially to be safe
        for (const id of queryIds) {
            const success = await service.deleteQuery(projectId, id);
            if(success) deletedCount++;
        }
        return NextResponse.json({ success: true, count: deletedCount });
    } catch (e) {
        console.error("Failed to delete queries:", e);
        return NextResponse.json({ error: "Failed to delete queries" }, { status: 500 });
    }
}
