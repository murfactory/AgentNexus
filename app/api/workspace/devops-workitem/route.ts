import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email || !session.accessToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const project = req.nextUrl.searchParams.get("project");
    const id = req.nextUrl.searchParams.get("id");

    if (!project || !id) {
        return NextResponse.json({ error: "project and id required" }, { status: 400 });
    }

    const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
    const service = new AzureDevOpsService(session.accessToken, org);

    try {
        const [workItem, commentsData] = await Promise.all([
            service.getWorkItemById(project, parseInt(id)),
            service.getWorkItemComments(project, parseInt(id)),
        ]);

        return NextResponse.json({
            workItem: {
                id: workItem.id,
                title: workItem.fields["System.Title"],
                state: workItem.fields["System.State"],
                type: workItem.fields["System.WorkItemType"],
                description: workItem.fields["System.Description"] || "",
                assignedTo: workItem.fields["System.AssignedTo"]?.displayName || null,
                areaPath: workItem.fields["System.AreaPath"] || "",
                iterationPath: workItem.fields["System.IterationPath"] || "",
            },
            comments: commentsData.comments.map((c: any) => ({
                id: c.id,
                text: c.text,
                author: c.createdBy?.displayName || "Unknown",
                date: c.createdDate,
            })),
            totalComments: commentsData.totalCount,
        });
    } catch (error: any) {
        console.error("Failed to fetch DevOps work item:", error);
        return NextResponse.json({ error: "Failed to fetch work item", details: error?.message }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email || !session.accessToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { action, project, workItemId, text, state } = await req.json();
    const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
    const service = new AzureDevOpsService(session.accessToken, org);

    try {
        if (action === "comment") {
            if (!project || !workItemId || !text) {
                return NextResponse.json({ error: "project, workItemId, text required" }, { status: 400 });
            }
            const result = await service.addWorkItemComment(project, workItemId, text);
            return NextResponse.json({ ok: true, comment: result });
        }

        if (action === "updateState") {
            if (!project || !workItemId || !state) {
                return NextResponse.json({ error: "project, workItemId, state required" }, { status: 400 });
            }
            const result = await service.updateWorkItem(project, workItemId, { "System.State": state });
            return NextResponse.json({ ok: true, newState: result.fields["System.State"] });
        }

        return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    } catch (error: any) {
        console.error("DevOps work item action failed:", error);
        return NextResponse.json({ error: "Action failed", details: error?.message }, { status: 500 });
    }
}
