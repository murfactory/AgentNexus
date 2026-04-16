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

type CancelStrategy = 'trivial' | 'branch-only' | 'revert-test' | 'revert-uat' | 'blocked';

function determineStrategy(lane: string): { strategy: CancelStrategy; reason: string } {
    switch (lane) {
        case 'design':
        case 'analysis':
        case 'approval':
            return { strategy: 'trivial', reason: 'Ticket wurde noch nicht programmiert — nur State-Change.' };
        case 'coding':
        case 'code_review':
        case 'optimizing':
            return { strategy: 'branch-only', reason: 'Code ist nur auf Feature-Branch — Branch + PR löschen.' };
        case 'consultant_test':
            return { strategy: 'revert-test', reason: 'Code ist bereits in TEST-Umgebung — Revert-Commit + Redeploy nötig.' };
        case 'customer_test':
            return { strategy: 'revert-uat', reason: 'Code ist in UAT-Umgebung — Revert + Redeploy UAT+TEST.' };
        case 'go_live':
        case 'done':
            return { strategy: 'blocked', reason: 'Code ist in PROD oder schon abgeschlossen. Manueller Revert nötig — bitte mit Entwickler klären.' };
        default:
            return { strategy: 'blocked', reason: 'Unbekannte Lane.' };
    }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess("dev-board");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email || !session.accessToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { reason, force } = await req.json().catch(() => ({ reason: "", force: false }));

    const card = await getDevBoardCardById(id);
    if (!card) {
        return NextResponse.json({ error: "Card not found" }, { status: 404 });
    }
    if (card.user_id !== session.user.email) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { strategy, reason: strategyReason } = determineStrategy(card.lane);
    const logs: string[] = [];
    const log = (msg: string) => logs.push(`[${new Date().toISOString().substring(11, 19)}] ${msg}`);

    log(`Cancel-Strategie: ${strategy} — ${strategyReason}`);

    if (strategy === 'blocked' && !force) {
        return NextResponse.json({
            error: 'Cancel nicht erlaubt in dieser Phase',
            strategy,
            strategyReason,
            hint: 'Nur mit ?force=true überschreibbar, aber dann manueller Revert in PROD nötig.',
        }, { status: 409 });
    }

    const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
    const service = new AzureDevOpsService(session.accessToken, org);

    // Trivial: nothing to do with code
    if (strategy === 'trivial') {
        log('Keine Code-Artefakte vorhanden — überspringe Branch/PR-Cleanup.');
    }

    // branch-only / revert-* / blocked(force): close PR + delete branch
    if (strategy !== 'trivial') {
        // Close PR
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
                    log(`PR #${prNumber} geschlossen.`);
                }
            } catch (err: any) {
                log(`WARNUNG: PR schließen fehlgeschlagen: ${err.message?.substring(0, 200)}`);
            }
        }

        // Delete local + remote branch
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
    }

    // revert-test / revert-uat: additional revert commit on env branches
    if (strategy === 'revert-test' || strategy === 'revert-uat') {
        log(`TODO: Revert auf TEST${strategy === 'revert-uat' ? '/UAT' : ''}-Branch nötig. Env-Pipeline-Integration wird in der Environments-Config gebaut.`);
        // Implementation wird gebaut sobald Environments-Config pro Projekt verfügbar ist.
        // Hier würde:
        //   1. Revert-Commit auf test-Branch mit Nachricht "revert AB#<ID> (cancelled)"
        //   2. Push test-Branch → triggers TEST pipeline redeploy
        //   3. Bei revert-uat: gleiches für uat-Branch
    }

    // Set DevOps state to Out of Scope + post comment
    try {
        await service.updateWorkItem(card.devops_project, card.work_item_id, {
            "System.State": "Out of Scope",
        });
        const commentBody = `**Ticket verworfen**

Grund: ${reason || '(kein Grund angegeben)'}

Strategie: \`${strategy}\` — ${strategyReason}

${logs.map(l => `- ${l}`).join('\n')}

${strategy === 'revert-test' || strategy === 'revert-uat' ? '\n⚠️ **Manueller Revert auf Umgebungs-Branches noch nötig** (Pipeline-Integration folgt).\n' : ''}
${strategy === 'blocked' && force ? '\n⚠️ **Force-Cancel durchgeführt** — PROD-Revert muss manuell erfolgen.\n' : ''}

_Cancelled via Dev Board by ${session.user.email}_`;
        await service.addWorkItemComment(card.devops_project, card.work_item_id, commentBody);
        log('DevOps State → Out of Scope, Kommentar gepostet.');
    } catch (err: any) {
        log(`WARNUNG: DevOps-Update fehlgeschlagen: ${err.message}`);
    }

    await moveCard(id, 'done');
    await logCardEvent({
        cardId: id,
        eventType: 'state_change',
        fieldName: 'cancelled',
        toValue: `Out of Scope (${strategy})`,
        source: 'board',
        actor: session.user.email,
        message: `Ticket verworfen (${strategy}): ${reason || '(kein Grund)'}`,
        metadata: { logs, reason, strategy, strategyReason },
    });

    return NextResponse.json({ ok: true, strategy, strategyReason, logs });
}
