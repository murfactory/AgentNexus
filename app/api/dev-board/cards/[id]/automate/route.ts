import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { getDevBoardCardById, updateCardAutomation, moveCard, getDevBoardConfig, logCardEvent } from "@/shared/lib/db/dev-board-client";
import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { runAutomation, type AutomationContext } from "@/features/dev-board/lib/automation-engine";

export const runtime = "nodejs";

function slugify(text: string): string {
    return text
        .toLowerCase()
        .replace(/[äöüß]/g, (c) => ({ 'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'ß': 'ss' }[c] || c))
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .substring(0, 40);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess("dev-board");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email || !session.accessToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const { id } = await params;
        const body = await req.json().catch(() => ({}));
        const useWorker = body.useWorker !== false; // default true — use Azure VM worker

        const card = await getDevBoardCardById(id);
        if (!card) {
            return NextResponse.json({ error: "Card not found" }, { status: 404 });
        }

        if (card.automation_status === 'running') {
            return NextResponse.json({ error: "Automation already running" }, { status: 409 });
        }

        // Get config for repo mapping
        const config = await getDevBoardConfig(session.user.email);
        const repoMapping = config?.project_repo_map?.[card.devops_project];

        const localRepoPath = body.localRepoPath || card.local_repo_path || repoMapping?.localPath;
        const repoUrl = body.repoUrl || card.repo_url || repoMapping?.repoUrl || '';
        const baseBranch = body.baseBranch || card.base_branch || repoMapping?.baseBranch || 'main';
        const reviewerEmail = body.reviewerEmail || card.reviewer_email || config?.default_reviewer || null;

        if (!localRepoPath) {
            return NextResponse.json({
                error: "Kein lokaler Repo-Pfad konfiguriert. Bitte in den Board-Einstellungen das Projekt-Repo-Mapping anlegen.",
            }, { status: 400 });
        }

        const branchName = `feature/AB#${card.work_item_id}-${slugify(card.title || 'task')}`;
        const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";

        // Mark as running + move to in_progress immediately
        await updateCardAutomation(id, {
            automation_status: 'running',
            automation_started: new Date(),
            target_branch: branchName,
            repo_url: repoUrl,
            local_repo_path: localRepoPath,
            base_branch: baseBranch,
        });
        await moveCard(id, 'coding');

        // Set DevOps state to Coding
        const service = new AzureDevOpsService(session.accessToken, org);
        try {
            await service.updateWorkItem(card.devops_project, card.work_item_id, {
                "System.State": "Coding"
            });
        } catch {}

        // Post initial DevOps comment
        try {
            await service.addWorkItemComment(
                card.devops_project,
                card.work_item_id,
                `**Dev Board Automation gestartet**\n\nBranch: \`${branchName}\`\nRepo: ${repoUrl || localRepoPath}\n\nClaude Code implementiert die Änderungen...`
            );
        } catch {}

        if (useWorker) {
            // Worker-Modus: Ticket auf "pending" setzen, Azure VM Worker greift es ab
            await updateCardAutomation(id, {
                automation_status: 'pending',
                target_branch: branchName,
                repo_url: repoUrl,
                local_repo_path: localRepoPath,
                base_branch: baseBranch,
                automation_log: JSON.stringify([`[${new Date().toISOString().substring(11, 19)}] Ticket auf pending — wartet auf Worker`]),
            });

            await logCardEvent({
                cardId: id,
                eventType: 'automation',
                source: 'board',
                actor: session.user.email,
                message: `Automation queued — Worker wird Ticket aufnehmen`,
                metadata: { branchName, localRepoPath, baseBranch, useWorker: true },
            });

            return NextResponse.json({
                ok: true,
                mode: 'worker',
                message: "Ticket in die Worker-Queue gestellt. Ein Azure VM Worker wird die Automation ausführen.",
                card: await getDevBoardCardById(id),
            });
        }

        // Local-Modus (Fallback für lokale Dev-Umgebung): führt direkt lokal aus
        const analysis = card.ai_analysis ? JSON.parse(card.ai_analysis) : null;
        const automationCtx: AutomationContext = {
            card: { ...card, id },
            localRepoPath,
            repoUrl,
            baseBranch,
            branchName,
            reviewerEmail,
            implementationBrief: analysis?.implementationBrief || card.description || '',
            accessToken: session.accessToken,
            devopsOrg: org,
        };

        await logCardEvent({
            cardId: id,
            eventType: 'automation',
            source: 'board',
            actor: session.user.email,
            message: `Automation manuell gestartet (local mode), Branch ${branchName}`,
            metadata: { branchName, localRepoPath, baseBranch, useWorker: false },
        });

        runAutomation(automationCtx).catch(err => {
            console.error(`[Automation] Background execution failed for card ${id}:`, err);
        });

        return NextResponse.json({
            ok: true,
            mode: 'local',
            message: "Automation lokal gestartet.",
            card: await getDevBoardCardById(id),
        });
    } catch (error: any) {
        console.error("Automation start failed:", error);
        return NextResponse.json({ error: "Automation failed", details: error?.message }, { status: 500 });
    }
}
