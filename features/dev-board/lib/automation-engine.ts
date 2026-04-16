import { exec } from 'child_process';
import { promisify } from 'util';
import { updateCardAutomation, moveCard, getDevBoardCardById, incrementIterationCount, logCardEvent, type DevBoardCard } from '@/shared/lib/db/dev-board-client';
import { AzureDevOpsService } from '@/shared/lib/services/azure-devops-service';

const execAsync = promisify(exec);

/**
 * Dev Board Automation Engine
 *
 * Orchestrates the full development cycle:
 * 1. Git setup (fetch, checkout, branch)
 * 2. Claude Code CLI execution
 * 3. Commit & Push
 * 4. PR creation
 * 5. DevOps update (comment, state, assignment)
 */

export interface AutomationContext {
    card: DevBoardCard;
    localRepoPath: string;
    repoUrl: string;
    baseBranch: string;
    branchName: string;
    reviewerEmail: string | null;
    implementationBrief: string;
    accessToken: string;      // DevOps OAuth token
    devopsOrg: string;
}

export interface AutomationResult {
    success: boolean;
    logs: string[];
    branchName?: string;
    prUrl?: string;
    error?: string;
}

type LogFn = (msg: string) => void;

function slugify(text: string): string {
    return text
        .toLowerCase()
        .replace(/[äöüß]/g, (c) => ({ 'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'ß': 'ss' }[c] || c))
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .substring(0, 40);
}

async function runGit(cmd: string, cwd: string, log: LogFn): Promise<string> {
    const fullCmd = `git ${cmd}`;
    log(`$ git ${cmd}`);
    try {
        const { stdout, stderr } = await execAsync(fullCmd, {
            cwd,
            timeout: 60000, // 60s per git command
            env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
        });
        if (stderr && !stderr.includes('Already up to date') && !stderr.includes('Switched to')) {
            log(`  stderr: ${stderr.trim()}`);
        }
        if (stdout.trim()) {
            log(`  ${stdout.trim().substring(0, 200)}`);
        }
        return stdout.trim();
    } catch (err: any) {
        const errMsg = err.stderr?.trim() || err.message;
        log(`  ERROR: ${errMsg}`);
        throw new Error(`git ${cmd} failed: ${errMsg}`);
    }
}

async function runClaudeCode(prompt: string, cwd: string, log: LogFn): Promise<string> {
    log('Claude Code wird gestartet...');

    // Escape the prompt for shell
    // Write prompt to a temp file to avoid shell escaping issues
    const fs = await import('fs');
    const path = await import('path');
    const os = await import('os');
    const promptFile = path.join(os.tmpdir(), `devboard-prompt-${Date.now()}.md`);

    fs.writeFileSync(promptFile, prompt, 'utf-8');
    log(`Prompt geschrieben: ${promptFile} (${prompt.length} Zeichen)`);

    try {
        const { stdout, stderr } = await execAsync(
            `claude -p "${promptFile}" --output-format text`,
            {
                cwd,
                timeout: 600000, // 10 min max
                maxBuffer: 10 * 1024 * 1024, // 10MB
                env: {
                    ...process.env,
                    // Claude Code will use its own auth
                },
            }
        );

        if (stderr) {
            log(`Claude Code stderr: ${stderr.substring(0, 500)}`);
        }

        const output = stdout.trim();
        log(`Claude Code fertig (${output.length} Zeichen Output)`);

        // Clean up temp file
        try { fs.unlinkSync(promptFile); } catch {}

        return output;
    } catch (err: any) {
        // Clean up temp file
        try { const fs2 = await import('fs'); fs2.unlinkSync(promptFile); } catch {}

        if (err.killed) {
            log('Claude Code TIMEOUT (10 Minuten überschritten)');
            throw new Error('Claude Code timeout after 10 minutes');
        }
        log(`Claude Code ERROR: ${err.message?.substring(0, 500)}`);
        throw err;
    }
}

function buildReviewPrompt(ctx: AutomationContext): string {
    return `# Code Review: AB#${ctx.card.work_item_id}

Du bist ein Senior Business Central Code Reviewer. Ein anderer KI-Agent (Claude Code) hat gerade an diesem Work Item gearbeitet. Deine Aufgabe ist es, die Änderungen unabhängig zu prüfen.

## Work Item
- **Titel:** ${ctx.card.title}
- **Typ:** ${ctx.card.work_item_type}

## Deine Aufgaben

1. Schau dir mit \`git diff ${ctx.baseBranch}...HEAD\` alle Änderungen an
2. Prüfe:
   - **Code-Qualität**: BC Best Practices, XML-Doku, Event-basierte Architektur, Naming
   - **Test-Abdeckung**: Sind Tests vorhanden? GIVEN-WHEN-THEN Pattern? Happy Path UND Edge Cases?
   - **Permissions**: Wurden Permission Sets aktualisiert bei neuen Objekten?
   - **Vollständigkeit**: Ist die Anforderung vollständig umgesetzt?
   - **Sicherheit**: Keine SQL-Injection, XSS o.ä.

3. Wenn du Mängel findest: **Behebe sie SELBST** (keine weitere KI-Iteration)
4. Wenn alles OK ist: Schreibe am Ende eine Datei \`REVIEW_APPROVED.md\` mit einer kurzen Zusammenfassung deiner Prüfung

## Wichtig
- Committe NICHT selbst
- Fokus auf Qualität und Test-Abdeckung
- Wenn Tests fehlen → schreibe sie
- Wenn Permission Sets fehlen → ergänze sie
`;
}

function buildClaudePrompt(ctx: AutomationContext, isRework: boolean = false, reworkFeedback?: string): string {
    const analysis = ctx.card.ai_analysis ? JSON.parse(ctx.card.ai_analysis) : null;
    const brief = analysis?.implementationBrief || ctx.implementationBrief;

    if (isRework) {
        return `# REWORK: AB#${ctx.card.work_item_id}

Du hast dieses Ticket bereits bearbeitet. Der Berater oder Kunde hat Feedback gegeben — arbeite auf dem BESTEHENDEN Branch weiter.

## Ticket
- **Titel:** ${ctx.card.title}
- **Typ:** ${ctx.card.work_item_type}

## Ursprünglicher Implementation Brief
${brief}

## Feedback / Änderungswunsch
${reworkFeedback || '(siehe DevOps-Kommentare der letzten Tage)'}

## Deine Aufgaben

1. Schau dir mit \`git log --oneline -20\` an was du bisher gemacht hast
2. Lies die jüngsten Kommentare/Feedback und verstehe was geändert werden muss
3. Implementiere NUR die Korrekturen — nimm keine umfassenden Änderungen vor
4. Aktualisiere Tests entsprechend
5. Committe NICHT selbst — das macht die Automation

## Wichtig
- KEIN revert. KEIN reset. Baue auf dem bestehenden Code auf.
- Schreibe am Ende eine Datei \`DEVBOARD_REWORK.md\` mit:
  - Was das Feedback war
  - Was du geändert hast
  - Warum diese Änderung das Problem löst
`;
    }

    return `# Entwicklungsaufgabe: AB#${ctx.card.work_item_id}

## Ticket
- **Titel:** ${ctx.card.title}
- **Typ:** ${ctx.card.work_item_type}
- **Projekt:** ${ctx.card.devops_project}
- **Priorität:** ${ctx.card.priority}

## Implementation Brief

${brief}

## Beschreibung aus DevOps

${ctx.card.description || '(keine Beschreibung)'}

---

## Deine Aufgaben

1. Lies den bestehenden Code im Repository und verstehe die Struktur
2. Implementiere die geforderten Änderungen gemäß dem Implementation Brief
3. Halte dich an BC Best Practices:
   - Englische Objekt- und Feldnamen
   - XML-Dokumentation auf allen public Procedures
   - Event-basierte Architektur wo möglich
   - Saubere Separation of Concerns
4. Erstelle/erweitere Test-Codeunits (GIVEN-WHEN-THEN Pattern)
5. Aktualisiere Permission Sets wenn neue Objekte erstellt werden
6. Erstelle eine kurze Zusammenfassung was gemacht wurde (für den DevOps-Kommentar)

## Wichtig
- Erstelle KEINE neuen Dateien die nicht gebraucht werden
- Ändere KEINE Objekt-IDs die bereits vergeben sind
- Committe NICHT selbst — das macht das Automation-System
- Schreibe am Ende eine Datei \`DEVBOARD_SUMMARY.md\` mit:
  - Was wurde implementiert
  - Welche Dateien wurden geändert/erstellt
  - Offene Punkte / Hinweise für den Reviewer
`;
}

async function createPullRequest(
    ctx: AutomationContext,
    log: LogFn
): Promise<string | null> {
    const title = `feat(AB#${ctx.card.work_item_id}): ${ctx.card.title?.substring(0, 60)}`;
    const body = `## Work Item
AB#${ctx.card.work_item_id} — ${ctx.card.title}
Projekt: ${ctx.card.devops_project}

## Automatisch erstellt
Dieses PR wurde vom Dev Board Automation System erstellt.

## Zusammenfassung
Siehe DEVBOARD_SUMMARY.md für Details.

---
_Automated by RSM Solution Nexus Dev Board_`;

    try {
        // Try gh CLI first (most reliable for both GitHub.com and GHE)
        const { stdout } = await execAsync(
            `gh pr create --title "${title.replace(/"/g, '\\"')}" --body "${body.replace(/"/g, '\\"')}" --base ${ctx.baseBranch}`,
            {
                cwd: ctx.localRepoPath,
                timeout: 30000,
                env: {
                    ...process.env,
                    GH_TOKEN: process.env.GH_TOKEN_AL_APP_FACTORY || process.env.GITHUB_TOKEN,
                },
            }
        );
        const prUrl = stdout.trim();
        log(`PR erstellt: ${prUrl}`);
        return prUrl;
    } catch (err: any) {
        log(`gh CLI PR-Erstellung fehlgeschlagen: ${err.message?.substring(0, 200)}`);

        // Fallback: just log the branch, PR can be created manually
        log('HINWEIS: PR muss manuell erstellt werden.');
        return null;
    }
}

/**
 * Run the full automation pipeline for a dev board card.
 * This is the main entry point called from the API route.
 */
export async function runAutomation(ctx: AutomationContext): Promise<AutomationResult> {
    const logs: string[] = [];
    const log = (msg: string) => {
        const entry = `[${new Date().toISOString().substring(11, 19)}] ${msg}`;
        logs.push(entry);
    };

    const cardId = ctx.card.id;

    try {
        // ═══════════════════════════════════════
        // PHASE 1: GIT SETUP
        // ═══════════════════════════════════════
        log('═══ PHASE 1: Git Setup ═══');

        // Verify repo path exists
        const fs = await import('fs');
        if (!fs.existsSync(ctx.localRepoPath)) {
            throw new Error(`Repo-Pfad existiert nicht: ${ctx.localRepoPath}`);
        }

        // Check for clean working directory
        const status = await runGit('status --porcelain', ctx.localRepoPath, log);
        if (status) {
            log('WARNUNG: Working Directory nicht clean. Stashe Änderungen...');
            await runGit('stash', ctx.localRepoPath, log);
        }

        // Fetch and checkout base branch
        await runGit('fetch origin', ctx.localRepoPath, log);
        await runGit(`checkout ${ctx.baseBranch}`, ctx.localRepoPath, log);
        await runGit(`pull origin ${ctx.baseBranch}`, ctx.localRepoPath, log);

        // Create or reuse feature branch
        let isRework = false;
        try {
            await runGit(`checkout -b ${ctx.branchName}`, ctx.localRepoPath, log);
            log(`Branch ${ctx.branchName} neu erstellt.`);
        } catch {
            // Branch exists — this is a Rework (e.g. after Failed Consultant/Customer)
            isRework = true;
            log('REWORK erkannt: Branch existiert bereits. Nehme bestehende Arbeit wieder auf.');
            await runGit(`checkout ${ctx.branchName}`, ctx.localRepoPath, log);
            // Pull latest remote changes for this branch (other commits from reviewer etc)
            try {
                await runGit(`pull origin ${ctx.branchName} --rebase`, ctx.localRepoPath, log);
            } catch {
                log('Keine Remote-Version des Branches — weiter mit lokal.');
            }
        }

        // Save progress
        await updateCardAutomation(cardId, {
            automation_status: 'running',
            automation_log: JSON.stringify(logs),
        });

        // ═══════════════════════════════════════
        // PHASE 2: CLAUDE CODE
        // ═══════════════════════════════════════
        log(isRework ? '═══ PHASE 2: Claude Code REWORK ═══' : '═══ PHASE 2: Claude Code Implementierung ═══');

        // For rework: fetch last 5 DevOps comments to give as feedback context
        let reworkFeedback: string | undefined;
        if (isRework) {
            try {
                const reviewService = new AzureDevOpsService(ctx.accessToken, ctx.devopsOrg);
                const { comments } = await reviewService.getWorkItemComments(ctx.card.devops_project, ctx.card.work_item_id);
                reworkFeedback = comments.slice(0, 5).map(c => `[${c.createdBy?.displayName || 'Unknown'} — ${c.createdDate}]:\n${c.text}`).join('\n\n---\n\n');
                log(`Rework-Feedback aus ${comments.slice(0, 5).length} Kommentaren geladen.`);
            } catch (err: any) {
                log(`WARNUNG: Konnte Kommentare nicht laden: ${err.message}`);
            }
        }

        const prompt = buildClaudePrompt(ctx, isRework, reworkFeedback);
        const claudeOutput = await runClaudeCode(prompt, ctx.localRepoPath, log);

        // Log first 500 chars of Claude's output
        if (claudeOutput) {
            log(`Claude Output (Auszug): ${claudeOutput.substring(0, 500)}...`);
        }

        // Save progress
        await updateCardAutomation(cardId, {
            automation_log: JSON.stringify(logs),
        });

        // ═══════════════════════════════════════
        // PHASE 2.5: REVIEW AGENT
        // ═══════════════════════════════════════
        log('═══ PHASE 2.5: Review Agent ═══');

        // Set DevOps state to Code Review during review
        try {
            const service = new AzureDevOpsService(ctx.accessToken, ctx.devopsOrg);
            await service.updateWorkItem(ctx.card.devops_project, ctx.card.work_item_id, {
                "System.State": "Code Review",
            });
            await moveCard(cardId, 'code_review');
        } catch {}

        const reviewPrompt = buildReviewPrompt(ctx);
        try {
            const reviewOutput = await runClaudeCode(reviewPrompt, ctx.localRepoPath, log);
            if (reviewOutput) {
                log(`Review Output (Auszug): ${reviewOutput.substring(0, 500)}...`);
            }
        } catch (err: any) {
            log(`WARNUNG: Review Agent fehlgeschlagen: ${err.message?.substring(0, 200)}`);
            // Continue — we have the code from Phase 2
        }

        await updateCardAutomation(cardId, {
            automation_log: JSON.stringify(logs),
        });

        // ═══════════════════════════════════════
        // PHASE 3: COMMIT & PUSH
        // ═══════════════════════════════════════
        log('═══ PHASE 3: Commit & Push ═══');

        // Check if there are actual changes
        const changes = await runGit('status --porcelain', ctx.localRepoPath, log);
        if (!changes) {
            log('WARNUNG: Keine Änderungen nach Claude Code. Automation wird trotzdem fortgesetzt.');
        } else {
            const changedFiles = changes.split('\n').length;
            log(`${changedFiles} Datei(en) geändert.`);

            await runGit('add -A', ctx.localRepoPath, log);
            const prefix = isRework ? 'fix' : 'feat';
            const suffix = isRework ? ' (rework)' : '';
            const commitMsg = `${prefix}(AB#${ctx.card.work_item_id})${suffix}: ${ctx.card.title}\n\n${isRework ? 'Rework based on consultant/customer feedback' : 'Automated implementation by Dev Board'}.\nWork Item: AB#${ctx.card.work_item_id}\nProject: ${ctx.card.devops_project}`;
            await runGit(`commit -m "${commitMsg.replace(/"/g, '\\"')}"`, ctx.localRepoPath, log);
            await runGit(`push -u origin ${ctx.branchName}`, ctx.localRepoPath, log);

            log('Push erfolgreich.');
        }

        // Save progress
        await updateCardAutomation(cardId, {
            automation_log: JSON.stringify(logs),
        });

        // ═══════════════════════════════════════
        // PHASE 4: PR ERSTELLEN
        // ═══════════════════════════════════════
        log('═══ PHASE 4: Pull Request ═══');

        let prUrl: string | null = null;
        if (changes) {
            if (isRework) {
                log('Rework — PR existiert bereits, wurde durch neuen Commit aktualisiert.');
                prUrl = ctx.card.pr_url;
            } else {
                prUrl = await createPullRequest(ctx, log);
            }
        } else {
            log('Kein PR — keine Änderungen vorhanden.');
        }

        // ═══════════════════════════════════════
        // PHASE 5: DEVOPS UPDATE
        // ═══════════════════════════════════════
        log('═══ PHASE 5: DevOps Update ═══');

        const service = new AzureDevOpsService(ctx.accessToken, ctx.devopsOrg);

        // Read DEVBOARD_SUMMARY.md if it exists
        const path = await import('path');
        const summaryPath = path.join(ctx.localRepoPath, 'DEVBOARD_SUMMARY.md');
        let summary = '';
        try {
            if (fs.existsSync(summaryPath)) {
                summary = fs.readFileSync(summaryPath, 'utf-8');
                log('DEVBOARD_SUMMARY.md gelesen.');
                // Clean up summary file — don't leave it in the repo
                // (it was committed already, which is fine as documentation)
            }
        } catch {}

        // Post comment to DevOps
        const commentParts = [
            `**Dev Board Automation — Abgeschlossen**\n`,
            `Branch: \`${ctx.branchName}\``,
            prUrl ? `PR: ${prUrl}` : '',
            changes ? `Geänderte Dateien: ${changes.split('\n').length}` : 'Keine Änderungen',
            summary ? `\n---\n\n${summary}` : '',
            `\n---\n_Automatisiert durch RSM Solution Nexus Dev Board_`,
        ].filter(Boolean).join('\n');

        try {
            await service.addWorkItemComment(ctx.card.devops_project, ctx.card.work_item_id, commentParts);
            log('DevOps Kommentar gepostet.');
        } catch (err: any) {
            log(`WARNUNG: DevOps-Kommentar fehlgeschlagen: ${err.message}`);
        }

        // Update state to Testing/Review
        try {
            // Try common state names (depends on process template)
            const testStates = ['Consultant Test'];
            let stateSet = false;

            for (const state of testStates) {
                try {
                    await service.updateWorkItem(ctx.card.devops_project, ctx.card.work_item_id, {
                        "System.State": state,
                    });
                    log(`DevOps State → ${state}`);
                    stateSet = true;
                    break;
                } catch {
                    // State not valid for this process template, try next
                }
            }

            if (!stateSet) {
                log('WARNUNG: Konnte keinen Test-Status setzen. Bitte manuell aktualisieren.');
            }
        } catch (err: any) {
            log(`WARNUNG: State-Update fehlgeschlagen: ${err.message}`);
        }

        // Assign reviewer if configured
        if (ctx.reviewerEmail) {
            try {
                await service.updateWorkItem(ctx.card.devops_project, ctx.card.work_item_id, {
                    "System.AssignedTo": ctx.reviewerEmail,
                });
                log(`DevOps: Zugewiesen an ${ctx.reviewerEmail}`);
            } catch (err: any) {
                log(`WARNUNG: Reviewer-Zuweisung fehlgeschlagen: ${err.message}`);
            }
        }

        // Add tag
        try {
            const currentItem = await service.getWorkItemById(ctx.card.devops_project, ctx.card.work_item_id);
            const existingTags = currentItem.fields["System.Tags"] || "";
            const newTags = existingTags ? `${existingTags}; devboard-automated` : 'devboard-automated';
            await service.updateWorkItem(ctx.card.devops_project, ctx.card.work_item_id, {
                "System.Tags": newTags,
            });
            log('DevOps Tag "devboard-automated" gesetzt.');
        } catch (err: any) {
            log(`WARNUNG: Tag setzen fehlgeschlagen: ${err.message}`);
        }

        // ═══════════════════════════════════════
        // DONE
        // ═══════════════════════════════════════
        log('═══ AUTOMATION ABGESCHLOSSEN ═══');

        // Update card
        await updateCardAutomation(cardId, {
            automation_status: 'success',
            automation_finished: new Date(),
            automation_log: JSON.stringify(logs),
            pr_url: prUrl || undefined,
        });
        if (isRework) {
            await incrementIterationCount(cardId);
            await logCardEvent({
                cardId,
                eventType: 'automation',
                source: 'claude',
                actor: 'system',
                message: `Rework-Iteration abgeschlossen (${logs.length} Log-Einträge)`,
                metadata: { isRework: true, branchName: ctx.branchName },
            });
        }
        await moveCard(cardId, 'consultant_test');

        return {
            success: true,
            logs,
            branchName: ctx.branchName,
            prUrl: prUrl || undefined,
        };

    } catch (error: any) {
        log(`FEHLER: ${error.message}`);
        log('Automation fehlgeschlagen.');

        // Try to clean up — checkout back to base branch
        try {
            await runGit(`checkout ${ctx.baseBranch}`, ctx.localRepoPath, (m) => { /* silent */ });
        } catch {}

        await updateCardAutomation(cardId, {
            automation_status: 'failed',
            automation_finished: new Date(),
            automation_log: JSON.stringify(logs),
        });

        return {
            success: false,
            logs,
            error: error.message,
        };
    }
}
