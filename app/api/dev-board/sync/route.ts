import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { upsertDevBoardCard, getDevBoardCards, getDevBoardConfig, logCardEvent, type BoardLane, type DevBoardCard } from "@/shared/lib/db/dev-board-client";

// Fields to track for change detection
const TRACKED_FIELDS: (keyof DevBoardCard)[] = [
    'devops_state', 'lane', 'auto_development', 'title', 'description',
    'priority', 'assigned_to', 'customer_contact', 'consultant_contact',
    'developer_contact', 'area_path', 'iteration_path',
];

async function detectAndLogChanges(
    oldCard: DevBoardCard | undefined,
    newCard: DevBoardCard,
    source: 'devops' | 'board' | 'cron' = 'devops'
): Promise<void> {
    if (!oldCard) {
        // New card — log creation
        await logCardEvent({
            cardId: newCard.id,
            eventType: 'field_change',
            fieldName: 'card_created',
            toValue: `${newCard.work_item_type || ''} ${newCard.title || ''}`,
            source,
            message: 'Karte erstmals synchronisiert',
        });
        return;
    }

    for (const field of TRACKED_FIELDS) {
        const oldVal = oldCard[field];
        const newVal = newCard[field];
        if (oldVal === newVal) continue;
        if (oldVal == null && newVal == null) continue;

        const eventType = field === 'devops_state' ? 'state_change'
            : field === 'lane' ? 'lane_change'
            : 'field_change';

        await logCardEvent({
            cardId: newCard.id,
            eventType,
            fieldName: field,
            fromValue: oldVal != null ? String(oldVal) : null,
            toValue: newVal != null ? String(newVal) : null,
            source,
        });
    }
}

// Map DevOps states to Board lanes
function devopsStateToLane(state: string): BoardLane {
    switch (state) {
        // Proposed
        case 'Design':
            return 'design';
        case 'Analysis':
            return 'analysis';
        case 'Pending approval':
            return 'approval';
        case 'Approved by Customer':
            return 'approval';
        case 'Not approved':
            return 'design';
        // In Progress
        case 'Coding':
            return 'coding';
        case 'Code Review':
            return 'code_review';
        case 'Optimizing':
            return 'optimizing';
        // Resolved
        case 'Consultant Test':
            return 'consultant_test';
        case 'Ready for Customer Test':
            return 'customer_test';
        case 'Customer Test':
            return 'customer_test';
        case 'Failed Consultant':
            return 'optimizing';
        case 'Failed Customer':
            return 'optimizing';
        case 'Ready to Go Live':
            return 'go_live';
        case 'Live Deployment Done':
            return 'go_live';
        // Completed
        case 'Closed':
            return 'done';
        // Removed
        case 'Out of Scope':
            return 'done';
        default:
            return 'design';
    }
}

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
    const denied = await requireTileAccess("dev-board");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email || !session.accessToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const body = await req.json().catch(() => ({}));
        const projects: string[] = body.projects || [];

        // If no projects specified, use config
        let projectsToSync = projects;
        if (projectsToSync.length === 0) {
            try {
                const config = await getDevBoardConfig(session.user.email);
                projectsToSync = config?.watched_projects || [];
            } catch {
                // DB table might not exist yet — that's ok
            }
        }

        if (projectsToSync.length === 0) {
            return NextResponse.json({ error: "Keine Projekte zum Synchronisieren. Bitte Projekte in den Einstellungen konfigurieren oder im Request angeben." }, { status: 400 });
        }

        const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
        const service = new AzureDevOpsService(session.accessToken, org);

        // Load work item type filter from config
        let typeFilter: string[] = [];
        try {
            const cfg = await getDevBoardConfig(session.user.email);
            typeFilter = cfg?.watched_work_item_types || [];
        } catch {}

        const results: { project: string; synced: number; errors: string[] }[] = [];

        // Pre-fetch existing cards so we can detect changes per work item
        const existingCards = await getDevBoardCards(session.user.email);
        const existingByKey = new Map<string, DevBoardCard>();
        for (const c of existingCards) {
            existingByKey.set(`${c.devops_project}#${c.work_item_id}`, c);
        }

        for (const project of projectsToSync) {
            const errors: string[] = [];
            let synced = 0;

            try {
                // WIQL: Get work items assigned to current user, optionally filtered by type
                let wiqlQuery = `SELECT [System.Id] FROM WorkItems WHERE [System.AssignedTo] = @Me AND [System.State] NOT IN ('Closed', 'Removed', 'Done') AND [System.TeamProject] = '${project}'`;
                if (typeFilter.length > 0) {
                    const typeList = typeFilter.map(t => `'${t.replace(/'/g, "''")}'`).join(', ');
                    wiqlQuery += ` AND [System.WorkItemType] IN (${typeList})`;
                }
                wiqlQuery += ` ORDER BY [Microsoft.VSTS.Common.Priority] ASC, [System.ChangedDate] DESC`;

                const wiqlBody = { query: wiqlQuery };

                const wiqlResult = await service['fetch'](`${project}/_apis/wit/wiql?api-version=7.1`, {
                    method: "POST",
                    body: JSON.stringify(wiqlBody)
                });

                const workItemRefs = wiqlResult.workItems || [];
                if (workItemRefs.length === 0) {
                    results.push({ project, synced: 0, errors: [] });
                    continue;
                }

                // Batch fetch details
                const ids = workItemRefs.map((wi: any) => wi.id);
                const chunks: number[][] = [];
                for (let i = 0; i < ids.length; i += 200) {
                    chunks.push(ids.slice(i, i + 200));
                }

                for (const chunk of chunks) {
                    const batchBody = {
                        ids: chunk,
                        fields: [
                            "System.Id", "System.Title", "System.WorkItemType", "System.State",
                            "System.AssignedTo", "Microsoft.VSTS.Common.Priority",
                            "System.Description", "System.AreaPath", "System.IterationPath",
                            "Custom.Auto_Development",
                            "Custom.CustomerContactPerson",
                            "Custom.ConsultantContactPerson",
                            "Custom.DeveloperContactPerson"
                        ]
                    };

                    const batchResult = await service['fetch'](`_apis/wit/workitemsbatch?api-version=7.1`, {
                        method: "POST",
                        body: JSON.stringify(batchBody)
                    });

                    for (const wi of batchResult.value) {
                        try {
                            const devopsState = wi.fields["System.State"] || "";
                            const autoDev = wi.fields["Custom.Auto_Development"] === true;
                            const existingCard = existingByKey.get(`${project}#${wi.id}`);

                            const updatedCard = await upsertDevBoardCard(session.user.email, project, wi.id, {
                                title: wi.fields["System.Title"],
                                description: wi.fields["System.Description"] || null,
                                work_item_type: wi.fields["System.WorkItemType"],
                                priority: wi.fields["Microsoft.VSTS.Common.Priority"] || 2,
                                assigned_to: wi.fields["System.AssignedTo"]?.displayName || null,
                                area_path: wi.fields["System.AreaPath"] || null,
                                iteration_path: wi.fields["System.IterationPath"] || null,
                                auto_development: autoDev,
                                devops_state: devopsState,
                                customer_contact: wi.fields["Custom.CustomerContactPerson"]?.displayName || wi.fields["Custom.CustomerContactPerson"] || null,
                                consultant_contact: wi.fields["Custom.ConsultantContactPerson"]?.displayName || wi.fields["Custom.ConsultantContactPerson"] || null,
                                developer_contact: wi.fields["Custom.DeveloperContactPerson"]?.displayName || wi.fields["Custom.DeveloperContactPerson"] || null,
                                lane: devopsStateToLane(devopsState),
                                last_synced_at: new Date().toISOString(),
                            });

                            // Detect and log changes
                            await detectAndLogChanges(existingCard, updatedCard, 'devops');

                            synced++;
                        } catch (err: any) {
                            errors.push(`WI-${wi.id}: ${err.message}`);
                        }
                    }
                }
            } catch (err: any) {
                errors.push(`Projekt-Fehler: ${err.message}`);
            }

            results.push({ project, synced, errors });
        }

        // Get updated cards
        const cards = await getDevBoardCards(session.user.email);

        return NextResponse.json({ results, cards });
    } catch (error: any) {
        console.error("Sync failed:", error);
        return NextResponse.json({ error: "Sync failed", details: error?.message }, { status: 500 });
    }
}
