
import { NextResponse } from 'next/server';
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { ProposalBlueprint } from '@/features/al-app-factory/types/blueprint';
import { ALGenerator } from '@/features/al-app-factory/lib/al-generator';
import { githubService } from '@/shared/lib/services/github-service';
import { resolveFactoryOrg } from '@/features/al-app-factory/lib/repo-source';
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export const runtime = 'nodejs';

/**
 * Build a comprehensive prompt for Claude Code generation
 */
function buildClaudePrompt(blueprint: ProposalBlueprint, context: string[], skills: string[]): string {
    let prompt = `You are an expert Business Central AL developer. Generate a complete AL extension based on the following specification:\n\n`;
    
    prompt += `# Project: ${blueprint.title}\n\n`;
    prompt += `## Description\n${blueprint.description}\n\n`;
    
    // Tables
    if (blueprint.tables && blueprint.tables.length > 0) {
        prompt += `## Tables\n`;
        blueprint.tables.forEach(table => {
            prompt += `- Table ${table.id} "${table.name}"\n`;
        });
        prompt += `\n`;
    }
    
    // Pages
    if (blueprint.pages && blueprint.pages.length > 0) {
        prompt += `## Pages\n`;
        blueprint.pages.forEach(page => {
            prompt += `- Page "${page.name}" (${page.type})\n`;
        });
        prompt += `\n`;
    }
    
    // Enums
    if (blueprint.enums && blueprint.enums.length > 0) {
        prompt += `## Enums\n`;
        blueprint.enums.forEach(enumObj => {
            prompt += `- Enum "${enumObj.name}"\n`;
        });
        prompt += `\n`;
    }
    
    if (context && context.length > 0) {
        prompt += `## Development Guidelines\n`;
        context.forEach(rule => {
            prompt += `- ${rule}\n`;
        });
        prompt += `\n`;
    }
    
    prompt += `## Output Requirements\n`;
    prompt += `- Generate complete, production-ready AL code\n`;
    prompt += `- Follow Microsoft AL coding standards\n`;
    prompt += `- Include proper error handling\n`;
    prompt += `- Add XML documentation comments\n`;
    prompt += `- Use meaningful variable names with proper prefixes\n`;
    prompt += `- Format each file as: \`\`\`al:path/to/file.al\n[code]\n\`\`\`\n`;
    
    return prompt;
}


export async function POST(req: Request) {
    const denied = await requireTileAccess("al-app-factory");
    if (denied) return denied;

    const encoder = new TextEncoder();

    const stream = new ReadableStream({
        async start(controller) {
            const sendLog = (type: 'info' | 'success' | 'warning' | 'error' | 'file' | 'done', message: string, extra?: any) => {
                const data = JSON.stringify({ type, message, ...extra });
                controller.enqueue(encoder.encode(`data: ${data}\n\n`));
            };

            try {
                const body = await req.json();
                const { blueprint, modelId, context, skills, template, mode, targetRepo } = body as {
                    blueprint: ProposalBlueprint;
                    modelId: string;
                    context: string[];
                    skills: string[];
                    template?: string; // e.g. "org/repo"
                    mode?: "new" | "extend";
                    targetRepo?: { owner: string; repo: string };
                };

                if (!blueprint || !blueprint.title) {
                    sendLog('error', 'Invalid blueprint: title is required');
                    controller.close();
                    return;
                }

                const effectiveMode: "new" | "extend" = mode === "extend" && targetRepo ? "extend" : "new";

                sendLog('info', `Initializing AI Coding Agent (${modelId})...`);

                if (skills && skills.length > 0) {
                    sendLog('info', `Loading Agent Skills: ${skills.join(', ')}...`);
                }

                if (context && context.length > 0) {
                    sendLog('info', `Applying contextual rules: ${context.length} items...`);
                }
                sendLog('info', "Analyzing Architecture & Generating AL Objects...");

                // Use Claude Code for AI-powered generation
                const useClaudeCode = modelId?.includes('claude') || process.env.USE_CLAUDE_CODE === 'true';
                let files: Array<{ path: string; content: string }> = [];

                if (useClaudeCode) {
                    sendLog('info', 'Using Claude Code AI for intelligent code generation...');

                    const { executeClaudeCode } = await import('@/shared/lib/services/claude-code-service');
                    const prompt = buildClaudePrompt(blueprint, context, skills);

                    const workDir = await mkdtemp(path.join(tmpdir(), "al-gen-"));
                    try {
                        const result = await executeClaudeCode({
                            prompt,
                            outputDir: workDir,
                            model: modelId,
                            apiKey: process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_API_KEY
                        });

                        if (result.success && result.files) {
                            files = result.files;
                            sendLog('success', `Claude generated ${files.length} AL files`);

                            if (result.logs) {
                                result.logs.forEach(msg => sendLog('info', `[Claude] ${msg}`));
                            }
                        } else {
                            sendLog('warning', `Claude Code failed: ${result.error}. Falling back to template generator.`);
                            const genResult = ALGenerator.generate(blueprint);
                            files = genResult.files;
                            blueprint.idRegistry = genResult.registry;
                        }
                    } finally {
                        await rm(workDir, { recursive: true, force: true }).catch(() => {});
                    }
                } else {
                    sendLog('info', 'Using template-based code generation...');
                    const genResult = ALGenerator.generate(blueprint);
                    files = genResult.files;
                    // Persist updated registry back into the blueprint for the upcoming blueprint.json commit (Task 9)
                    blueprint.idRegistry = genResult.registry;
                }

                // Commit blueprint JSON + README into .al-app-factory/ so the app can be regenerated later.
                files.push({
                    path: ".al-app-factory/blueprint.json",
                    content: JSON.stringify(blueprint, null, 2),
                });
                files.push({
                    path: ".al-app-factory/README.md",
                    content: "# AL App Factory — Automatisch verwaltet\n\nDieses Verzeichnis enthält den Blueprint, aus dem die App regeneriert wird.\nNicht manuell editieren — Änderungen werden beim nächsten 'App neu bauen' überschrieben.\n",
                });

                // SEND FULL FILES TO UI
                for (const file of files) {
                    sendLog('file', file.path, { content: file.content });
                }

                sendLog('success', `Code Generation Complete. ${files.length} artifacts ready.`);

                // Shared state for both modes, populated below.
                let repoOwnerForBuild = "";
                let repoNameForBuild = "";
                let branchForBuild = "main";
                let repoHtmlUrl = "";

                // Helper: CI/CD polling + automator self-healing retry loop.
                // Returns the final run object (possibly null if no pipeline was detected).
                const runBuildWithRetry = async (): Promise<any> => {
                    sendLog('info', "Waiting for CI/CD Pipeline (AL-Go) to initialize...");
                    let retriesRemaining = 3;
                    let finalRun: any = null;

                    pollLoop:
                    while (true) {
                        let runCompleted = false;
                        let attempts = 0;
                        const pollIntervalMs = 10_000;
                        const timeoutMs = Number(process.env.AL_BUILD_TIMEOUT_MS) || 600_000; // default 10 min
                        const maxAttempts = Math.ceil(timeoutMs / pollIntervalMs);
                        let lastStatus = '';

                        while (!runCompleted && attempts < maxAttempts) {
                            attempts++;
                            await new Promise(r => setTimeout(r, pollIntervalMs));

                            const run = await githubService.getLatestWorkflowRun(repoOwnerForBuild, repoNameForBuild, branchForBuild);

                            if (run) {
                                if (run.status !== lastStatus) {
                                    sendLog('info', `CI/CD Status: ${run.status}${run.conclusion ? ` (${run.conclusion})` : ''}`);
                                    lastStatus = run.status || '';
                                }
                                if (run.status === 'completed') {
                                    runCompleted = true;
                                    finalRun = run;
                                    break;
                                }
                            } else if (attempts > 5) {
                                sendLog('warning', "Keine CI/CD-Pipeline erkannt.");
                                break pollLoop;
                            }
                        }

                        if (finalRun?.conclusion === 'success') {
                            sendLog('success', "CI/CD Build Successful! App is ready.");
                            break pollLoop;
                        }

                        if (retriesRemaining > 0 && finalRun?.conclusion === 'failure') {
                            retriesRemaining--;
                            const attemptNum = 3 - retriesRemaining;
                            sendLog('info', `Wir korrigieren einen kleinen Fehler… (Versuch ${attemptNum} von 3)`);
                            try {
                                const autoRes = await fetch(new URL("/api/al-app-factory/automator", req.url), {
                                    method: "POST",
                                    headers: {
                                        "Content-Type": "application/json",
                                        cookie: req.headers.get("cookie") || "",
                                    },
                                    body: JSON.stringify({
                                        owner: repoOwnerForBuild,
                                        repo: repoNameForBuild,
                                        branch: branchForBuild,
                                        failingRunId: finalRun.id,
                                    }),
                                });
                                if (!autoRes.ok) throw new Error(`Automator HTTP ${autoRes.status}`);
                                sendLog('info', "Korrektur committed, starte Build erneut...");
                                finalRun = null;
                                continue pollLoop;
                            } catch (e: any) {
                                sendLog('warning', `Auto-Korrektur nicht möglich: ${e.message}`);
                                break pollLoop;
                            }
                        }

                        if (finalRun?.conclusion && finalRun.conclusion !== 'success') {
                            sendLog('error', `CI/CD Build Failed: ${finalRun.conclusion}`);
                        }
                        break pollLoop;
                    }

                    return finalRun;
                };

                if (effectiveMode === "extend") {
                    // EXTEND MODE: commit to a new extend/{timestamp} branch on an existing repo.
                    const { owner, repo: repoName } = targetRepo!;
                    const branchName = `extend/${new Date().toISOString().replace(/[:.]/g, "-")}`;
                    sendLog('info', `Extend-Modus: neue Branch "${branchName}" auf ${owner}/${repoName}...`);
                    try {
                        await githubService.createBranchFromMain(owner, repoName, branchName);
                        await githubService.pushFiles(owner, repoName, files, `Extend via Factory: ${blueprint.title}`, branchName);
                        sendLog('success', "Änderungen committed. Build startet...");
                        repoOwnerForBuild = owner;
                        repoNameForBuild = repoName;
                        branchForBuild = branchName;
                        repoHtmlUrl = `https://github.com/${owner}/${repoName}`;
                    } catch (e: any) {
                        sendLog('error', `Extend fehlgeschlagen: ${e.message}`);
                        sendLog('done', "Abbruch.", { repoUrl: "#error", repoName, buildStatus: "failed" });
                        controller.close();
                        return;
                    }

                    const finalRun = await runBuildWithRetry();

                    if (finalRun?.conclusion === "success") {
                        try {
                            await githubService.mergeBranch(repoOwnerForBuild, repoNameForBuild, branchForBuild, "main", "squash");
                            sendLog('success', "Änderungen auf main integriert.");
                        } catch (e: any) {
                            sendLog('warning', `Automatischer Merge fehlgeschlagen: ${e.message}. Branch bleibt bestehen.`);
                        }
                    }

                    sendLog('done', "App bereit.", {
                        repoUrl: repoHtmlUrl,
                        repoName: repoNameForBuild,
                        repoOwner: repoOwnerForBuild,
                        buildStatus: finalRun?.conclusion || "unknown",
                        runId: finalRun?.id,
                    });
                } else {
                    // NEW MODE: create a new repository from template and push to main.
                    const repoName = blueprint.title.replace(/\s+/g, '-').toLowerCase() + '-' + Math.floor(Math.random() * 1000);

                    let templateObj = undefined;
                    const envTemplate = process.env.GH_AL_APP_FACTORY_TEMPLATE;
                    const finalTemplate = template || envTemplate;

                    if (finalTemplate && (finalTemplate.includes('/') || finalTemplate.includes('.git'))) {
                        let templateString = finalTemplate.replace(/\.git$/, '').replace(/https?:\/\/([^\/]+)\//, '');
                        const [owner, repo] = templateString.split('/');
                        templateObj = { owner, repo };
                        sendLog('info', `Using Template Repository: ${templateString}...`);
                    }

                    try {
                        // Use Org from ENV if available, otherwise derive from template URL
                        const targetOrg = resolveFactoryOrg() || undefined;

                        const repo = await githubService.createRepository(
                            repoName,
                            `Business Central App: ${blueprint.title}. Generated by BC App Creator.`,
                            targetOrg,
                            templateObj
                        );

                        sendLog('success', `Repository provisioned: ${repo.html_url}`);

                        sendLog('info', "Pushing source code to main branch...");
                        await githubService.pushFiles(repo.owner.login, repo.name, files, "Initial scaffold by AI Agent 🤖");

                        sendLog('success', "Source code pushed successfully.");

                        repoOwnerForBuild = repo.owner.login;
                        repoNameForBuild = repo.name;
                        branchForBuild = "main";
                        repoHtmlUrl = repo.html_url;

                        const finalRun = await runBuildWithRetry();

                        sendLog('done', "App bereit.", {
                            repoUrl: repoHtmlUrl,
                            repoName: repoNameForBuild,
                            repoOwner: repoOwnerForBuild,
                            buildStatus: finalRun?.conclusion || "unknown",
                            runId: finalRun?.id,
                        });
                    } catch (githubError: any) {
                        sendLog('warning', `GitHub integration error: ${githubError.message}. Switching to local mode.`);
                        sendLog('done', "Local development complete (Files generated).", {
                            repoUrl: "#local",
                            repoName: repoName
                        });
                    }
                }

            } catch (error: any) {
                sendLog('error', `Critical Error: ${error.message}`);
                console.error(error);
            } finally {
                controller.close();
            }
        }
    });

    return new Response(stream, {
        headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            'Connection': 'keep-alive',
        },
    });
}
