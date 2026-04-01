import { getAuthenticatedDevOpsService, isErrorResponse } from "@/shared/lib/services/devops-auth";
import { ADOWorkItem } from "@/shared/lib/services/azure-devops-service";
import { NextResponse } from "next/server";

export async function GET(req: Request) {
    const result = await getAuthenticatedDevOpsService();
    if (isErrorResponse(result)) return result;
    const { service } = result;

    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get("projectId");

    if (!projectId) return NextResponse.json({ error: "Project ID required" }, { status: 400 });

    try {
        const items = await service.getWorkItemsFromWeb(projectId);
        return NextResponse.json(items);
    } catch (error) {
        console.error("Failed to fetch work items:", error);
        return NextResponse.json({ error: "Failed to fetch work items" }, { status: 500 });
    }
}

/** Escape special regex characters in a string */
function escapeRegExp(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function POST(req: Request) {
    const result = await getAuthenticatedDevOpsService();
    if (isErrorResponse(result)) return result;
    const { service } = result;

    const body = await req.json();
    const { sourceItems, targetProjectId, sourceProjectName, targetProjectName } = body;

    if (!Array.isArray(sourceItems) || !targetProjectId) {
        return NextResponse.json({ error: "sourceItems (array) and targetProjectId are required" }, { status: 400 });
    }

    try {
        // Sync Iteration/Area Structures if project names are provided
        if (sourceProjectName && targetProjectName) {
            await service.syncProjectStructures(sourceProjectName, targetProjectName);
        }

        const results = [];
        const idMap = new Map<number, number>();
        const sortedItems = (sourceItems as ADOWorkItem[]).sort((a, b) => a.id - b.id);

        for (const item of sortedItems) {
            const fieldsToCopy: Record<string, unknown> = {};

            // Copy essential system fields
            for (const k of ["System.Title", "System.Description", "System.WorkItemType"]) {
                if (item.fields[k]) fieldsToCopy[k] = item.fields[k];
            }

            // Copy all non-system fields
            for (const k of Object.keys(item.fields)) {
                if (!k.startsWith("System.") && !k.startsWith("Microsoft.VSTS.Common.State")) {
                    fieldsToCopy[k] = item.fields[k];
                }
            }

            // Rewrite Iteration/Area Paths using escaped regex
            if (sourceProjectName && targetProjectName) {
                const escapedSource = escapeRegExp(sourceProjectName);
                const sourcePathRegex = new RegExp(`^${escapedSource}`);

                if (item.fields["System.IterationPath"]) {
                    fieldsToCopy["System.IterationPath"] = item.fields["System.IterationPath"].replace(sourcePathRegex, targetProjectName);
                }
                if (item.fields["System.AreaPath"]) {
                    fieldsToCopy["System.AreaPath"] = item.fields["System.AreaPath"].replace(sourcePathRegex, targetProjectName);
                }
            }

            // Resolve parent via ID mapping
            let newParentId: number | undefined;
            if (item.relations) {
                const parentRel = item.relations.find((r) => r.rel === "System.LinkTypes.Hierarchy-Reverse");
                if (parentRel) {
                    const oldParentId = parseInt(parentRel.url.split("/").pop() || "0");
                    if (idMap.has(oldParentId)) {
                        newParentId = idMap.get(oldParentId);
                    }
                }
            }

            const newItem = await service.createWorkItem(targetProjectId, item.fields["System.WorkItemType"], fieldsToCopy, newParentId);
            idMap.set(item.id, newItem.id);
            results.push(newItem);
        }

        return NextResponse.json({ success: true, count: results.length, items: results });
    } catch (error) {
        console.error("Clone failed:", error);
        return NextResponse.json({
            error: "Failed to clone items",
            details: error instanceof Error ? error.message : String(error)
        }, { status: 500 });
    }
}
