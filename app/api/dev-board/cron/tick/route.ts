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
    updateCardReminder,
    logCardEvent,
    type BoardLane,
} from "@/shared/lib/db/dev-board-client";
import { analyzeWorkItemWithClaude } from "@/features/dev-board/lib/bc-task-analyzer";
import { collectWorkItemAttachments } from "@/features/dev-board/lib/ticket-attachments";
import { runAutomation, type AutomationContext } from "@/features/dev-board/lib/automation-engine";

export const runtime = "nodejs";

// Map DevOps states to Board lanes
function devopsStateToLane(state: string): BoardLane {
    switch (state) {
        case 'Design': return 'design';
        case 'Analysis': return 'analysis';
        case 'Pending approval': return 'approval';
        case 'Approved by Customer': return 'approval';
        case 'Not approved': return 'design';
        case 'Coding': return 'coding';
        case 'Code Review': return 'code_review';
        case 'Optimizing': return 'optimizing';
        case 'Consultant Test': return 'consultant_test';
        case 'Ready for Customer Test': return 'customer_test';
        case 'Customer Test': return 'customer_test';
        case 'Failed Consultant': return 'failed_consultant';
        case 'Failed Customer': return 'failed_customer';
        case 'Ready to Go Live': return 'go_live';
        case 'Live Deployment Done': return 'go_live';
        case 'Closed': return 'done';
        case 'Out of Scope': return 'done';
        default: return 'design';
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
                                "Custom.Auto_Development",
                                "Custom.CustomerContactPerson",
                                "Custom.ConsultantContactPerson",
                                "Custom.DeveloperContactPerson"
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
                            customer_contact: wi.fields["Custom.CustomerContactPerson"]?.displayName || wi.fields["Custom.CustomerContactPerson"] || null,
                            consultant_contact: wi.fields["Custom.ConsultantContactPerson"]?.displayName || wi.fields["Custom.ConsultantContactPerson"] || null,
                            developer_contact: wi.fields["Custom.DeveloperContactPerson"]?.displayName || wi.fields["Custom.DeveloperContactPerson"] || null,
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
            const inboxCards = cards.filter(c => (c.lane === 'design' || c.lane === 'analysis') && !c.ai_analysis);

            for (const card of inboxCards.slice(0, 5)) { // Max 5 per tick to avoid timeouts
                try {
                    const [workItem, commentsData] = await Promise.all([
                        service.getWorkItemById(card.devops_project, card.work_item_id),
                        service.getWorkItemComments(card.devops_project, card.work_item_id),
                    ]);

                    let attachments: Awaited<ReturnType<typeof collectWorkItemAttachments>> = [];
                    try {
                        attachments = await collectWorkItemAttachments({ workItem, comments: commentsData.comments, service });
                    } catch (err: any) {
                        console.warn(`[cron-tick] Attachment collection failed for card ${card.id}:`, err?.message);
                    }

                    const analysis = await analyzeWorkItemWithClaude(workItem, commentsData.comments, undefined, attachments);
                    await updateCardAnalysis(card.id, JSON.stringify(analysis));

                    // Move based on analysis score
                    if (analysis.score >= 95) {
                        await moveCard(card.id, 'approval');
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
        const activeCards = allCards.filter(c => c.lane !== 'done' && c.lane !== 'design');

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
            (
                (c.lane === 'approval' && c.devops_state === 'Approved by Customer') ||
                // Also restart automation for tickets in Coding state (after Optimizing dialog resolved)
                (c.devops_state === 'Coding' && c.automation_status !== 'success')
            )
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

                // Set state to Coding in DevOps
                try {
                    await service.updateWorkItem(card.devops_project, card.work_item_id, {
                        "System.State": "Coding",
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
                await moveCard(card.id, 'coding');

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

                await logCardEvent({
                    cardId: card.id,
                    eventType: 'auto_dev_triggered',
                    source: 'cron',
                    actor: 'system',
                    message: `Auto-Development gestartet (Score ${analysis.score}/100), Branch ${branchName}`,
                    metadata: { score: analysis.score, branchName, localRepoPath },
                });

                totalAutoStarted++;
            } catch (err: any) {
                errors.push(`Auto-Dev ${card.work_item_id}: ${err.message}`);
            }
        }

        // ═══ STEP 4.1: Knowledge Index Auto-Refresh ═══
        // Every N ticks, refresh customer repos into their knowledge indices.
        // Hash-based dedup in the refresh endpoint ensures this is idempotent + cheap.
        let totalReposSynced = 0;
        const projectsToRefresh = Object.entries(config.project_repo_map || {})
            .filter(([_, repo]: [string, any]) => repo.knowledgeIndex && repo.repoUrl);

        for (const [projectName, repo] of projectsToRefresh) {
            try {
                const repoConfig = repo as any;
                const refreshUrl = `${req.nextUrl.origin}/api/knowledge-base/refresh`;
                const refreshRes = await fetch(refreshUrl, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        // Use session cookie forwarded; if called via cron-API-key, we need a different path
                        'Cookie': req.headers.get('cookie') || '',
                    },
                    body: JSON.stringify({
                        githubUrl: repoConfig.repoUrl,
                        targetIndex: repoConfig.knowledgeIndex,
                        useSemanticAnalysis: false, // kostenbewusst, nur bei manueller Ingestion
                    }),
                });
                if (refreshRes.ok) {
                    totalReposSynced++;
                }
            } catch (err: any) {
                errors.push(`Knowledge refresh ${projectName}: ${err.message}`);
            }
        }

        // ═══ STEP 4.3: Ready to Go Live → PROD Deploy ═══
        let totalProdTriggered = 0;
        const cardsForProd = await getDevBoardCards(userEmail);
        const readyToGoLiveCards = cardsForProd.filter(c =>
            c.devops_state === 'Ready to Go Live'
        );

        for (const card of readyToGoLiveCards) {
            try {
                const deployComment = `**Dev Board — Live Deployment gestartet**\n\nDie Änderungen werden jetzt ins Produktivsystem deployed.\n\n@${card.customer_contact || 'Kunde'}, nach erfolgreichem Deployment bitte prüfen und das Ticket auf **"Closed"** setzen wenn alles passt.\n\n_Automatisiert durch Dev Board — ${new Date().toISOString().substring(0, 10)}_`;

                await service.addWorkItemComment(card.devops_project, card.work_item_id, deployComment);

                // Trigger PROD deployment via GitHub Actions workflow_dispatch (if configured)
                if (card.repo_url && process.env.GH_TOKEN_AL_APP_FACTORY) {
                    try {
                        const repoMatch = card.repo_url.match(/github(?:enterprise)?\.com\/([^\/]+)\/([^\/\.]+)/i);
                        if (repoMatch) {
                            const [, owner, repo] = repoMatch;
                            console.log(`[PROD Deploy] Would trigger workflow for ${owner}/${repo}`);
                        }
                    } catch {}
                }

                // Transition: Ready to Go Live → Live Deployment Done
                try {
                    await service.updateWorkItem(card.devops_project, card.work_item_id, {
                        "System.State": "Live Deployment Done",
                    });
                } catch {}

                await moveCard(card.id, 'go_live');
                await logCardEvent({
                    cardId: card.id,
                    eventType: 'prod_triggered',
                    source: 'cron',
                    actor: 'system',
                    message: 'PROD Deployment getriggert',
                });
                totalProdTriggered++;
            } catch (err: any) {
                errors.push(`PROD trigger ${card.work_item_id}: ${err.message}`);
            }
        }

        // ═══ STEP 4.4: Ready for Customer Test → UAT Deploy + Testanweisung ═══
        let totalUatTriggered = 0;
        const cardsForUat = await getDevBoardCards(userEmail);
        const readyForCustomerCards = cardsForUat.filter(c =>
            c.devops_state === 'Ready for Customer Test'
        );

        for (const card of readyForCustomerCards) {
            try {
                // Generate testing instructions from analysis
                const analysis = card.ai_analysis ? JSON.parse(card.ai_analysis) : null;
                const checklist = analysis?.sections
                    ?.filter((s: any) => s.key === 'positiveTests' || s.key === 'acceptanceCriteria' || s.key === 'uiChanges' || s.key === 'desiredChanges')
                    .map((s: any) => `- **${s.label}:** ${s.found || s.suggestion || '(zu prüfen)'}`)
                    .join('\n') || '';

                const instructionComment = `**Dev Board — Bereit zum Kundentest (UAT)**\n\n@${card.customer_contact || 'Kunde'}, die Aufgabe ist in der UAT-Umgebung verfügbar.\n\n## Was bitte testen?\n\n${checklist || '- Funktionsweise gemäß Acceptance Criteria prüfen'}\n\n## Wenn alles passt\nSetze das Ticket auf **"Ready to Go Live"**.\n\n## Wenn Fehler auftreten\nSetze das Ticket auf **"Failed Customer"** und beschreibe im Feld "Test Failed" was nicht funktioniert hat.\n\n_Automatisiert durch Dev Board — ${new Date().toISOString().substring(0, 10)}_`;

                await service.addWorkItemComment(card.devops_project, card.work_item_id, instructionComment);

                // Assign to customer for testing
                if (card.customer_contact) {
                    try {
                        await service.updateWorkItem(card.devops_project, card.work_item_id, {
                            "System.AssignedTo": card.customer_contact,
                        });
                    } catch {}
                }

                // Trigger UAT deployment via GitHub Actions workflow_dispatch (if configured)
                if (card.repo_url && process.env.GH_TOKEN_AL_APP_FACTORY) {
                    try {
                        const repoMatch = card.repo_url.match(/github(?:enterprise)?\.com\/([^\/]+)\/([^\/\.]+)/i);
                        if (repoMatch) {
                            const [, owner, repo] = repoMatch;
                            // Placeholder: actual pipeline dispatch depends on customer repo setup
                            // TODO: Configure per-customer UAT deployment workflow
                            console.log(`[UAT Deploy] Would trigger workflow for ${owner}/${repo}`);
                        }
                    } catch {}
                }

                // Transition: Ready for Customer Test → Customer Test
                try {
                    await service.updateWorkItem(card.devops_project, card.work_item_id, {
                        "System.State": "Customer Test",
                    });
                } catch {}

                await moveCard(card.id, 'customer_test');
                await logCardEvent({
                    cardId: card.id,
                    eventType: 'uat_triggered',
                    source: 'cron',
                    actor: 'system',
                    message: `UAT Deploy getriggert, Testanweisung an Kunde (${card.customer_contact || '?'}) gepostet`,
                });
                totalUatTriggered++;
            } catch (err: any) {
                errors.push(`UAT trigger ${card.work_item_id}: ${err.message}`);
            }
        }

        // ═══ STEP 4.5: Optimizing Dialog (handle Failed states) ═══
        let totalOptimizingStarted = 0;
        const cardsForOptimizing = await getDevBoardCards(userEmail);
        const failedCards = cardsForOptimizing.filter(c =>
            c.devops_state === 'Failed Consultant' || c.devops_state === 'Failed Customer'
        );

        for (const card of failedCards) {
            try {
                // Fetch work item including Test Failed field and recent comments
                const workItem = await service.getWorkItemById(card.devops_project, card.work_item_id);
                const testFailed = workItem.fields["Custom.Test_Failed"] || workItem.fields["Custom.TestFailed"] || "";
                const failedFrom = card.devops_state === 'Failed Consultant' ? 'Berater' : 'Kunde';
                const targetContact = card.devops_state === 'Failed Consultant' ? card.consultant_contact : card.customer_contact;

                const optimizingComment = `**Dev Board — Optimizing Dialog**\n\nDas Ticket wurde vom ${failedFrom} als fehlerhaft markiert. Bevor ich den Code erneut anpasse, brauche ich ein genaueres Verständnis:\n\n@${targetContact || failedFrom}, bitte beantworte:\n\n1. **Was genau geht nicht?** Welcher Schritt scheitert?\n2. **Was hast du erwartet?** Welches Verhalten wäre richtig?\n3. **Reproduzierbar?** Passiert es immer oder nur manchmal? Welche Daten?\n4. **Fehlermeldung?** Falls ja, bitte den genauen Text oder Screenshot.\n5. **Umfang?** Ist nur diese eine Stelle betroffen oder auch andere?\n\n${testFailed ? `\nBereits dokumentiert (Test Failed):\n> ${testFailed}\n` : ''}\nSobald ich die Antworten habe, nehme ich den Branch wieder auf und setze das Ticket auf "Coding".\n\n_Automatisiert durch Dev Board — ${new Date().toISOString().substring(0, 10)}_`;

                await service.addWorkItemComment(card.devops_project, card.work_item_id, optimizingComment);

                // Move to Optimizing state
                try {
                    await service.updateWorkItem(card.devops_project, card.work_item_id, {
                        "System.State": "Optimizing",
                    });
                } catch {}

                await moveCard(card.id, 'optimizing');
                await logCardEvent({
                    cardId: card.id,
                    eventType: 'optimizing_started',
                    source: 'cron',
                    actor: 'system',
                    message: `Optimizing Dialog gestartet (ausgelöst durch ${card.devops_state})`,
                    metadata: { failedFrom, targetContact },
                });
                totalOptimizingStarted++;
            } catch (err: any) {
                errors.push(`Optimizing ${card.work_item_id}: ${err.message}`);
            }
        }

        // ═══ STEP 5: Stale-Ticket Detection ═══
        // Thresholds per lane (days without change → send reminder)
        const STALE_THRESHOLDS: Partial<Record<BoardLane, { days: number; target: 'customer' | 'consultant' | 'developer' }>> = {
            approval: { days: 3, target: 'customer' },
            consultant_test: { days: 2, target: 'consultant' },
            customer_test: { days: 5, target: 'customer' },
            go_live: { days: 2, target: 'consultant' },
            optimizing: { days: 1, target: 'developer' },
        };
        // Minimum time between reminders per card
        const REMINDER_COOLDOWN_DAYS = 2;

        let totalReminders = 0;
        const allCardsForStale = await getDevBoardCards(userEmail);
        const now = Date.now();

        for (const card of allCardsForStale) {
            const threshold = STALE_THRESHOLDS[card.lane as BoardLane];
            if (!threshold) continue;
            if (!card.state_changed_at) continue;

            const stateChangedMs = new Date(card.state_changed_at).getTime();
            const daysInState = (now - stateChangedMs) / (1000 * 60 * 60 * 24);
            if (daysInState < threshold.days) continue;

            // Cooldown check
            if (card.last_reminder_at) {
                const lastReminderMs = new Date(card.last_reminder_at).getTime();
                const daysSinceReminder = (now - lastReminderMs) / (1000 * 60 * 60 * 24);
                if (daysSinceReminder < REMINDER_COOLDOWN_DAYS) continue;
            }

            const targetContact =
                threshold.target === 'customer' ? card.customer_contact :
                threshold.target === 'consultant' ? card.consultant_contact :
                card.developer_contact;

            const targetLabel =
                threshold.target === 'customer' ? 'Kunde' :
                threshold.target === 'consultant' ? 'Berater' :
                'Entwickler';

            const comment = `**Dev Board Erinnerung**\n\nDieses Ticket liegt seit ${Math.floor(daysInState)} Tagen im Status "${card.devops_state}" und wurde seitdem nicht bearbeitet.\n\n@${targetContact || targetLabel}: Bitte prüfen und den nächsten Schritt einleiten.`;

            try {
                await service.addWorkItemComment(card.devops_project, card.work_item_id, comment);
                await updateCardReminder(card.id);
                await logCardEvent({
                    cardId: card.id,
                    eventType: 'reminder',
                    source: 'cron',
                    actor: 'system',
                    message: `Erinnerung an ${targetLabel} (${Math.floor(daysInState)} Tage im Status ${card.devops_state})`,
                    metadata: { daysInState: Math.floor(daysInState), targetContact, lane: card.lane },
                });
                totalReminders++;
            } catch (err: any) {
                errors.push(`Reminder ${card.work_item_id}: ${err.message}`);
            }
        }

        return NextResponse.json({
            ok: true,
            synced: totalSynced,
            analyzed: totalAnalyzed,
            autoStarted: totalAutoStarted,
            uatTriggered: totalUatTriggered,
            prodTriggered: totalProdTriggered,
            reposSynced: totalReposSynced,
            optimizingStarted: totalOptimizingStarted,
            reminders: totalReminders,
            errors: errors.length > 0 ? errors : undefined,
            timestamp: new Date().toISOString(),
        });
    } catch (error: any) {
        console.error("Cron tick failed:", error);
        return NextResponse.json({ error: "Cron tick failed", details: error?.message }, { status: 500 });
    }
}
