import { auth } from "@/auth";
import { AzureDevOpsService, ADOWorkItem } from "@/shared/lib/services/azure-devops-service";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { NextResponse } from "next/server";

export async function GET(req: Request) {
    const denied = await requireTileAccess("devops");
    if (denied) return denied;

    const session = await auth();
    if (!session || !session.accessToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get("projectId");

    if (!projectId) return NextResponse.json({ error: "Project ID required" }, { status: 400 });

    const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
    const service = new AzureDevOpsService(session.accessToken, org);

    try {
        const items = await service.getWorkItemsFromWeb(projectId);
        return NextResponse.json(items);
    } catch (error) {
        console.error("Failed to fetch work items:", error);
        return NextResponse.json({ error: "Failed to fetch work items" }, { status: 500 });
    }
}

export async function POST(req: Request) {
    const denied = await requireTileAccess("devops");
    if (denied) return denied;

    const session = await auth();
    if (!session || !session.accessToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json();
    const { sourceItems, targetProjectId, sourceProjectName, targetProjectName } = body;

    const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
    const service = new AzureDevOpsService(session.accessToken, org);

    try {
        // 0. Sync Iteration/Area Structures if project names are provided
        if (sourceProjectName && targetProjectName) {
            await service.syncProjectStructures(sourceProjectName, targetProjectName);
        }

        const results = [];
        const idMap = new Map<number, number>();
        const sortedItems = (sourceItems as ADOWorkItem[]).sort((a, b) => a.id - b.id);

        for (const item of sortedItems) {
             const fieldsToCopy: any = {};
             // Copy relevant fields
             // Explicitly include System.Title, Description, etc.
             ["System.Title", "System.Description", "System.WorkItemType", "Custom.SomeField"].forEach(k => {
                 if (item.fields[k]) fieldsToCopy[k] = item.fields[k];
             });
             
             // Copy all non-system fields generally
             Object.keys(item.fields).forEach(k => {
                 if (!k.startsWith("System.") && !k.startsWith("Microsoft.VSTS.Common.State")) {
                     fieldsToCopy[k] = item.fields[k];
                 }
             });

             // Rewrite Iteration/Area Paths
             // Pattern: "SourceProject\Path" -> "TargetProject\Path"
             if (sourceProjectName && targetProjectName) {
                 if (item.fields["System.IterationPath"]) {
                     const oldPath = item.fields["System.IterationPath"];
                     // Regex to replace start of string matching sourceProjectName
                     const newPath = oldPath.replace(new RegExp(`^${sourceProjectName}`), targetProjectName);
                     fieldsToCopy["System.IterationPath"] = newPath;
                 }
                 if (item.fields["System.AreaPath"]) {
                     const oldPath = item.fields["System.AreaPath"];
                     const newPath = oldPath.replace(new RegExp(`^${sourceProjectName}`), targetProjectName);
                     fieldsToCopy["System.AreaPath"] = newPath;
                 }
             }

             // Check for parent
             let newParentId = undefined;
             if (item.relations) {
                 const parentRel = item.relations.find((r: any) => r.rel === "System.LinkTypes.Hierarchy-Reverse");
                 if (parentRel) {
                     // Extract old parent ID from URL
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
