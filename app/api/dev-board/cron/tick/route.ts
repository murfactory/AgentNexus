import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import {
    getDevBoardCards,
    getDevBoardConfig,
    upsertDevBoardCard,
    moveCard,
    getDevBoardCardById,
    updateCardAnalysis,
    updateCardAutomation,
    type BoardLane,
} from "@/shared/lib/db/dev-board-client";
import { analyzeWorkItemWithClaude } from "@/features/dev-board/lib/bc-task-analyzer";
import { runAutomation, type AutomationContext } from "@/features/dev-board/lib/automation-engine";

export const runtime = "nodejs";

// Map DevOps states to Board lanes
function devopsStateToLane(state: string): BoardLane {
    switch (state) {
        case 'Design':
            return 'inbox';
        case 'Analysis':
            return 'analysis';
        case 'Pending approval':
            return 'pending_approval';
        case 'Not approved':
            return 'inbox';
        case 'Ready':
            return 'ready';
        case 'Active':
            return 'in_progress';
        case 'Code Review':
            return 'code_review';
        case 'Testing / In QA':
            return 'testing';
        case 'UAT':
            return 'uat';
        case 'Failed':
            return 'in_progress';
        case 'Closed':
        case 'Done':
        case 'Removed':
            return 'done';
        default:
            return 'inbox';
    }
}

function slugify(text: string): string {
    return text
        .toLowerCase()
        .replace(/[äöüß]/g, (c) => ({ 'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'ß': 'ss' }[c] || c))
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .substring(0, 40);
}

/**
 * Cron Tick Endpoint
 *
 * Can be called:
 * - Manually from the UI
 * - By an external scheduler (Azure Logic App, Vercel Cron, etc.)
 * - With API key auth for external callers
 *
 * Actions per tick:
 * 1. Sync new work items from watched DevOps projects
 * 2. Auto-analyze inbox cards (if auto_analyze enabled)
 * 3. Sync done-status from DevOps back to board
 */
export async function POST(req: NextRequest) {
    const denied = await requireTileAccess("dev-board");
    if (denied) return denied;

    // Auth: session-based OR API key
    let userEmail: string | null = null;
    let accessToken: string | null = null;

    const apiKey = req.headers.get('x-api-key');
    if (apiKey && apiKey === process.env.DEVBOARD_CRON_API_KEY) {
        // External cron caller — needs user context from body
        const body = await req.json().catch(() => ({}));
        userEmail = body.userEmail;
        accessToken = body.accessToken;
        if (!userEmail || !accessToken) {
            return NextResponse.json({ error: "userEmail and accessToken required for API key auth" }, { status: 400 });
        }
    } else {
        // Session-based auth
        const session = await auth();
        if (!session?.user?.email || !session.accessToken) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        userEmail = session.user.email;
        accessToken = session.accessToken;
    }

    try {
        const config = await getDevBoardConfig(userEmail);
        if (!config || config.watched_projects.length === 0) {
            return NextResponse.json({ message: "Keine überwachten Projekte konfiguriert.", synced: 0, analyzed: 0 });
        }

        const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
        const service = new AzureDevOpsService(accessToken, org);

        let totalSynced = 0;
        let totalAnalyzed = 0;
        const errors: string[] = [];
        const typeFilter = config.watched_work_item_types || [];

        // ═══ STEP 1: Sync new work items ═══
        for (const project of config.watched_projects) {
            try {
                let wiqlQuery = `SELECT [System.Id] FROM WorkItems WHERE [System.AssignedTo] = @Me AND [System.State] NOT IN ('Closed', 'Removed', 'Done') AND [System.TeamProject] = '${project}'`;
                if (typeFilter.length > 0) {
                    const typeList = typeFilter.map((t: string) => `'${t.replace(/'/g, "''")}'`).join(', ');
                    wiqlQuery += ` AND [System.WorkItemType] IN (${typeList})`;
                }
                wiqlQuery += ` ORDER BY [Microsoft.VSTS.Common.Priority] ASC, [System.ChangedDate] DESC`;

                const wiqlBody = { query: wiqlQuery };

                const wiqlResult = await service['fetch'](`${project}/_apis/wit/wiql?api-version=7.1`, {
                    method: "POST",
                    body: JSON.stringify(wiqlBody)
                });

                const workItemRefs = wiqlResult.workItems || [];
                if (workItemRefs.length === 0) continue;

                const ids = workItemRefs.map((wi: any) => wi.id);
                const chunks: number[][] = [];
                for (let i = 0; i < ids.length; i += 200) {
                    chunks.push(ids.slice(i, i + 200));
                }

                for (const chunk of chunks) {
                    const batchResult = await service['fetch'](`_apis/wit/workitemsbatch?api-version=7.1`, {
                        method: "POST",
                        body: JSON.stringify({
                            ids: chunk,
                            fields: [
                                "System.Id", "System.Title", "System.WorkItemType", "System.State",
                                "System.AssignedTo", "Microsoft.VSTS.Common.Priority",
                                "System.Description", "System.AreaPath", "System.IterationPath",
                                "Custom.Auto_Development"
                            ]
                        })
                    });

                    for (const wi of batchResult.value) {
                        const devopsState = wi.fields["System.State"] || "";
                        const autoDev = wi.fields["Custom.Auto_Development"] === true;

                        await upsertDevBoardCard(userEmail, project, wi.id, {
                            title: wi.fields["System.Title"],
                            description: wi.fields["System.Description"] || null,
                            work_item_type: wi.fields["System.WorkItemType"],
                            priority: wi.fields["Microsoft.VSTS.Common.Priority"] || 2,
                            assigned_to: wi.fields["System.AssignedTo"]?.displayName || null,
                            area_path: wi.fields["System.AreaPath"] || null,
                            iteration_path: wi.fields["System.IterationPath"] || null,
                            auto_development: autoDev,
                            devops_state: devopsState,
                            lane: devopsStateToLane(devopsState),
                            last_synced_at: new Date().toISOString(),
                        });
                        totalSynced++;
                    }
                }
            } catch (err: any) {
                errors.push(`${project}: ${err.message}`);
            }
        }

        // ═══ STEP 2: Auto-analyze inbox cards ═══
        if (config.auto_analyze) {
            const cards = await getDevBoardCards(userEmail);
            const inboxCards = cards.filter(c => c.lane === 'inbox' && !c.ai_analysis);

            for (const card of inboxCards.slice(0, 5)) { // Max 5 per tick to avoid timeouts
                try {
                    const [workItem, commentsData] = await Promise.all([
                        service.getWorkItemById(card.devops_project, card.work_item_id),
                        service.getWorkItemComments(card.devops_project, card.work_item_id),
                    ]);

                    const analysis = await analyzeWorkItemWithClaude(workItem, commentsData.comments);
                    await updateCardAnalysis(card.id, JSON.stringify(analysis));

                    // Move based on analysis score
                    if (analysis.score >= 95) {
                        await moveCard(card.id, 'pending_approval');
                        try {
                            await service.updateWorkItem(card.devops_project, card.work_item_id, {
                                "System.State": "Pending approval",
                            });
                        } catch {}
                    } else {
                        await moveCard(card.id, 'analysis');
                        try {
                            await service.updateWorkItem(card.devops_project, card.work_item_id, {
                                "System.State": "Analysis",
                            });
                        } catch {}
                    }

                    // Post comment if issues found (score < 95)
                    if (analysis.score < 95 && analysis.devopsComment) {
                        try {
                            await service.addWorkItemComment(card.devops_project, card.work_item_id, analysis.devopsComment);
                        } catch {}
                    }

                    totalAnalyzed++;
                } catch (err: any) {
                    errors.push(`Analyse WI-${card.work_item_id}: ${err.message}`);
                }
            }
        }

        // ═══ STEP 3: Sync closed items from DevOps ═══
        const allCards = await getDevBoardCards(userEmail);
        const activeCards = allCards.filter(c => c.lane !== 'done' && c.lane !== 'inbox');

        for (const card of activeCards) {
            try {
                const workItem = await service.getWorkItemById(card.devops_project, card.work_item_id);
                const state = workItem.fields["System.State"];
                if (state === 'Closed' || state === 'Done' || state === 'Removed') {
                    await moveCard(card.id, 'done');
                }
            } catch {} // silently skip errors in status sync
        }

        // ═══ STEP 4: Auto-Development — trigger automation for eligible cards ═══
        let totalAutoStarted = 0;
        const refreshedCards = await getDevBoardCards(userEmail);
        const autoDevCandidates = refreshedCards.filter(c =>
            c.auto_development &&
            c.ai_analysis &&
            c.automation_status !== 'running' &&
            c.automation_status !== 'success' &&
            c.lane === 'ready'
        );

        for (const card of autoDevCandidates) {
            try {
                const analysis = JSON.parse(card.ai_analysis!);
                if (analysis.score < 95) continue; // Not ready enough

                // Get repo config
                const repoMapping = config.project_repo_map?.[card.devops_project];
                const localRepoPath = card.local_repo_path || repoMapping?.localPath;
                if (!localRepoPath) continue; // No repo configured

                const branchName = `feature/AB#${card.work_item_id}-${slugify(card.title || 'task')}`;
                const baseBranch = card.base_branch || repoMapping?.baseBranch || 'main';
                const repoUrl = card.repo_url || repoMapping?.repoUrl || '';

                // Set Definition of Ready = Confirmed in DevOps
                try {
                    await service.updateWorkItem(card.devops_project, card.work_item_id, {
                        "Custom.DefinitionOfReady": "Confirmed",
                        "System.State": "Active",
                    });
                } catch {}

                // Mark card as running
                await updateCardAutomation(card.id, {
                    automation_status: 'running',
                    automation_started: new Date(),
                    target_branch: branchName,
                    local_repo_path: localRepoPath,
                    repo_url: repoUrl,
                    base_branch: baseBranch,
                });
                await moveCard(card.id, 'in_progress');

                // Post DevOps comment
                try {
                    await service.addWorkItemComment(card.devops_project, card.work_item_id,
                        `**Dev Board Auto-Development gestartet**\n\nScore: ${analysis.score}/100 ✓\nBranch: \`${branchName}\`\n\nClaude Code implementiert die Änderungen automatisch...`
                    );
                } catch {}

                // Run automation in background
                const automationCtx: AutomationContext = {
                    card,
                    localRepoPath,
                    repoUrl,
                    baseBranch,
                    branchName,
                    reviewerEmail: config.default_reviewer || null,
                    implementationBrief: analysis.implementationBrief || card.description || '',
                    accessToken: accessToken!,
                    devopsOrg: org,
                };

                runAutomation(automationCtx).catch(err => {
                    console.error(`[Auto-Dev] Background execution failed for card ${card.id}:`, err);
                });

                totalAutoStarted++;
            } catch (err: any) {
                errors.push(`Auto-Dev ${card.work_item_id}: ${err.message}`);
            }
        }

        return NextResponse.json({
            ok: true,
            synced: totalSynced,
            analyzed: totalAnalyzed,
            autoStarted: totalAutoStarted,
            errors: errors.length > 0 ? errors : undefined,
            timestamp: new Date().toISOString(),
        });
    } catch (error: any) {
        console.error("Cron tick failed:", error);
        return NextResponse.json({ error: "Cron tick failed", details: error?.message }, { status: 500 });
    }
}
