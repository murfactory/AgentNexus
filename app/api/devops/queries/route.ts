import { getAuthenticatedDevOpsService, isErrorResponse } from "@/shared/lib/services/devops-auth";
import { NextResponse } from "next/server";

export async function GET(req: Request) {
    const result = await getAuthenticatedDevOpsService();
    if (isErrorResponse(result)) return result;
    const { service } = result;

    const { searchParams } = new URL(req.url);
    const projectName = searchParams.get("projectName");

    if (!projectName) {
        return NextResponse.json({ error: "Project Name required" }, { status: 400 });
    }

    try {
        const queries = await service.getQueries(projectName);
        return NextResponse.json(queries);
    } catch (error) {
        console.error("Failed to fetch queries:", error);
        return NextResponse.json({ error: "Failed to fetch queries" }, { status: 500 });
    }
}

export async function POST(req: Request) {
    const result = await getAuthenticatedDevOpsService();
    if (isErrorResponse(result)) return result;
    const { service } = result;


    const body = await req.json();
    const { targetProjectId, queries } = body;

    if (!targetProjectId || !Array.isArray(queries)) {
        return NextResponse.json({ error: "Missing targetProjectId or queries array" }, { status: 400 });
    }

    try {
        let count = 0;

        const queriesWithDepth = queries.map((q: { path: string; name: string; wiql?: string; isFolder?: boolean }) => ({
            ...q,
            depth: (q.path.match(/\//g) || []).length
        }));

        queriesWithDepth.sort((a: { depth: number }, b: { depth: number }) => a.depth - b.depth);

        if (queriesWithDepth.length === 0) return NextResponse.json({ success: true, count: 0 });

        // Group by depth
        const depthGroups = new Map<number, typeof queriesWithDepth>();
        for (const q of queriesWithDepth) {
            const list = depthGroups.get(q.depth) || [];
            list.push(q);
            depthGroups.set(q.depth, list);
        }

        const depths = Array.from(depthGroups.keys()).sort((a, b) => a - b);

        let skipped = 0;
        let failed = 0;
        const errors: string[] = [];

        // Process level by level (parents before children)
        for (const depth of depths) {
            const levelQueries = depthGroups.get(depth) || [];

            const CONCURRENCY_LIMIT = 20;
            for (let i = 0; i < levelQueries.length; i += CONCURRENCY_LIMIT) {
                const batch = levelQueries.slice(i, i + CONCURRENCY_LIMIT);

                await Promise.allSettled(batch.map(async (q) => {
                    let parentPath = "Shared Queries";
                    const pathParts = q.path.split("/");
                    if (pathParts.length > 2) {
                        parentPath = pathParts.slice(0, pathParts.length - 1).join("/");
                    }

                    try {
                        const res = await service.createQuery(targetProjectId, parentPath, q.name, q.wiql || "", q.isFolder || false);
                        if (res?.id) {
                            count++;
                        } else if (res?.error) {
                            failed++;
                            const errorMsg = `Failed '${q.name}': ${typeof res.error === 'string' ? res.error : JSON.stringify(res.error)}`;
                            errors.push(errorMsg);
                        }
                    } catch (err: unknown) {
                        const errMsg = err instanceof Error ? err.message : String(err);
                        if (errMsg.includes("409") || errMsg.includes("already exists")) {
                            skipped++;
                        } else {
                            errors.push(`Failed '${q.name}': ${errMsg}`);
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
    const result = await getAuthenticatedDevOpsService();
    if (isErrorResponse(result)) return result;
    const { service } = result;

    const body = await req.json();
    const { projectId, queryIds } = body;

    if (!projectId || typeof projectId !== "string" || !Array.isArray(queryIds) || queryIds.length === 0) {
        return NextResponse.json({ error: "Invalid request: projectId (string) and queryIds (non-empty array) required" }, { status: 400 });
    }

    try {
        let deletedCount = 0;
        for (const id of queryIds) {
            const success = await service.deleteQuery(projectId, id);
            if (success) deletedCount++;
        }
        return NextResponse.json({ success: true, count: deletedCount });
    } catch (e) {
        console.error("Failed to delete queries:", e);
        return NextResponse.json({ error: "Failed to delete queries" }, { status: 500 });
    }
}
