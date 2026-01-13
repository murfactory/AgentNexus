import { auth } from "@/auth";
import { AzureDevOpsService, ADOWorkItem } from "@/lib/azure-devops-service";
import { NextResponse } from "next/server";

export async function GET(req: Request) {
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
    const session = await auth();
    if (!session || !session.accessToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json();
    const { sourceItems, targetProjectId } = body;
    // sourceItems should be full objects or at least contain the necessary fields to clone

    const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
    const service = new AzureDevOpsService(session.accessToken, org);

    try {
        const results = [];
        // Map old ID to new ID for parenting
        const idMap = new Map<number, number>();

        // Sort items by ID to reasonably ensure parents come before children if sequential, 
        // but better to allow the frontend to order them or do a topological sort here if needed.
        // For simple hierarchy (Epic -> Feature -> Task), just sorting by type priority or relying on user selection order might work.
        // Let's assume the frontend sends them in a distinct order or we process parents first if possible.
        // Actually, simpler: create all, then link? Or create hierarchically.
        
        // Let's assume 'sourceItems' is array of ADOWorkItem. 
        // We need to strip system fields.
        
        for (const item of sourceItems as ADOWorkItem[]) {
            const fieldsToCopy: any = { ...item.fields };
            delete fieldsToCopy["System.Id"];
            delete fieldsToCopy["System.TeamProject"];
            delete fieldsToCopy["System.State"];
            delete fieldsToCopy["System.CreatedDate"];
            delete fieldsToCopy["System.CreatedBy"];
            delete fieldsToCopy["System.ChangedDate"];
            delete fieldsToCopy["System.ChangedBy"];
            // ... remove other read-only fields

            // Handle Parent mapping
            // We need to look at relations. The service didn't return relations in the simple list.
            // We should probably rely on the frontend to pass the structure or fetch relations.
            
            // SIMPLIFICATION for V1: Just clone them flat or let user select structure.
            // User requested: "complete tree".
            
            // Re-fetching full item to get relations if missing?
            // The service.getWorkItemsFromWeb DOES fetch expand=relations.
        }
        
        // Better approach for V1:
        // We will receive a hierarchical list from frontend or just flat list.
        // If we want to maintain hierarchy, we need to know the parent of the source item, 
        // find if that parent was also cloned (exists in idMap), and if so, link to the NEW parent.
        
        // 1. Sort by ID (usually parents are created before children)
        const sortedItems = (sourceItems as ADOWorkItem[]).sort((a, b) => a.id - b.id);

        for (const item of sortedItems) {
             const fieldsToCopy: any = {};
             // Copy relevant fields
             ["System.Title", "System.Description", "System.WorkItemType", "Custom.SomeField"].forEach(k => {
                 if (item.fields[k]) fieldsToCopy[k] = item.fields[k];
             });
             // Copy all non-system fields?
             Object.keys(item.fields).forEach(k => {
                 if (!k.startsWith("System.") && !k.startsWith("Microsoft.VSTS.Common.State")) {
                     fieldsToCopy[k] = item.fields[k];
                 }
             });
             // Reset State to value 'New' or 'Proposed'? 
             // Depending on template. ADO usually handles default state.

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
