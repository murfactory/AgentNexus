import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import {
    getDevBoardCardById,
    moveCard,
    logCardEvent,
} from "@/shared/lib/db/dev-board-client";
import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

export const runtime = "nodejs";

/**
 * POST /api/dev-board/cards/[id]/cancel
 * Cancels a ticket: sets DevOps state to "Out of Scope", deletes local+remote branch,
 * closes PR, moves card to done lane.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess("dev-board");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email || !session.accessToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { reason } = await req.json().catch(() => ({ reason: "" }));

    const card = await getDevBoardCardById(id);
    if (!card) {
        return NextResponse.json({ error: "Card not found" }, { status: 404 });
    }
    if (card.user_id !== session.user.email) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const logs: string[] = [];
    const log = (msg: string) => logs.push(`[${new Date().toISOString().substring(11, 19)}] ${msg}`);

    const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
    const service = new AzureDevOpsService(session.accessToken, org);

    // 1. Close PR if exists
    if (card.pr_url && card.local_repo_path) {
        try {
            const prNumber = card.pr_url.match(/\/(pull|pull-requests|pullrequest)\/(\d+)/)?.[2];
            if (prNumber) {
                await execAsync(`gh pr close ${prNumber} --comment "Ticket cancelled: ${reason || 'no reason given'}" --delete-branch`, {
                    cwd: card.local_repo_path,
                    timeout: 30000,
                    env: {
                        ...process.env,
                        GH_TOKEN: process.env.GH_TOKEN_AL_APP_FACTORY || process.env.GITHUB_TOKEN,
                    },
                });
                log(`PR ${card.pr_url} geschlossen.`);
            }
        } catch (err: any) {
            log(`WARNUNG: PR schließen fehlgeschlagen: ${err.message?.substring(0, 200)}`);
        }
    }

    // 2. Delete local + remote branch
    if (card.target_branch && card.local_repo_path) {
        try {
            await execAsync(`git checkout ${card.base_branch || 'main'}`, { cwd: card.local_repo_path, timeout: 30000 });
            await execAsync(`git branch -D ${card.target_branch}`, { cwd: card.local_repo_path, timeout: 30000 }).catch(() => {});
            await execAsync(`git push origin --delete ${card.target_branch}`, { cwd: card.local_repo_path, timeout: 30000 }).catch(() => {});
            log(`Branch ${card.target_branch} gelöscht (lokal + remote).`);
        } catch (err: any) {
            log(`WARNUNG: Branch löschen fehlgeschlagen: ${err.message?.substring(0, 200)}`);
        }
    }

    // 3. Set DevOps state to Out of Scope + post comment
    try {
        await service.updateWorkItem(card.devops_project, card.work_item_id, {
            "System.State": "Out of Scope",
        });
        await service.addWorkItemComment(
            card.devops_project,
            card.work_item_id,
            `**Ticket verworfen**\n\nGrund: ${reason || '(kein Grund angegeben)'}\n\nBranch und PR wurden aufgeräumt.\n\n_Cancelled via Dev Board by ${session.user.email}_`
        );
        log('DevOps State → Out of Scope.');
    } catch (err: any) {
        log(`WARNUNG: DevOps-Update fehlgeschlagen: ${err.message}`);
    }

    // 4. Move to done + log event
    await moveCard(id, 'done');
    await logCardEvent({
        cardId: id,
        eventType: 'state_change',
        fieldName: 'cancelled',
        toValue: 'Out of Scope',
        source: 'board',
        actor: session.user.email,
        message: `Ticket verworfen: ${reason || '(kein Grund)'}`,
        metadata: { logs, reason },
    });

    return NextResponse.json({ ok: true, logs });
}
