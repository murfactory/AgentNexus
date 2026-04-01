
import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { ProposalBlueprint } from '@/features/chat/components/proposal-viewer';
import { ALGenerator } from '@/features/chat/lib/al-generator';
import { githubService } from '@/shared/lib/services/github-service';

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
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const encoder = new TextEncoder();

    const stream = new ReadableStream({
        async start(controller) {
            const sendLog = (type: 'info' | 'success' | 'warning' | 'error' | 'file' | 'done', message: string, extra?: any) => {
                const data = JSON.stringify({ type, message, ...extra });
                controller.enqueue(encoder.encode(`data: ${data}\n\n`));
            };

            try {
                const body = await req.json();
                const { blueprint, modelId, context, skills, template } = body as { 
                    blueprint: ProposalBlueprint; 
                    modelId: string; 
                    context: string[]; 
                    skills: string[];
                    template?: string; // e.g. "org/repo"
                };

                sendLog('info', `Initializing AI Coding Agent (${modelId})...`);
                await new Promise(r => setTimeout(r, 600));

                if (skills && skills.length > 0) {
                    sendLog('info', `Loading Agent Skills: ${skills.join(', ')}...`);
                    await new Promise(r => setTimeout(r, 800));
                }

                if (context && context.length > 0) {
                    sendLog('info', `Applying contextual rules: ${context.length} items...`);
                    await new Promise(r => setTimeout(r, 500));
                }
                sendLog('info', "Analyzing Architecture & Generating AL Objects...");
                await new Promise(r => setTimeout(r, 800));

                // Use Claude Code for AI-powered generation
                const useClaudeCode = modelId?.includes('claude') || process.env.USE_CLAUDE_CODE === 'true';
                let files: Array<{ path: string; content: string }> = [];

                if (useClaudeCode) {
                    sendLog('info', 'Using Claude Code AI for intelligent code generation...');
                    
                    const { executeClaudeCode } = await import('@/shared/lib/services/claude-code-service');
                    const prompt = buildClaudePrompt(blueprint, context, skills);
                    
                    const result = await executeClaudeCode({
                        prompt,
                        outputDir: '/tmp/al-gen',
                        model: modelId,
                        apiKey: process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_API_KEY
                    });

                    if (result.success && result.files) {
                        files = result.files;
                        sendLog('success', `Claude generated ${files.length} AL files`);
                        
                        // Stream logs from Claude process if available
                        if (result.logs) {
                            result.logs.forEach(msg => sendLog('info', `[Claude] ${msg}`));
                        }
                    } else {
                        sendLog('warning', `Claude Code failed: ${result.error}. Falling back to template generator.`);
                        files = ALGenerator.generate(blueprint);
                    }
                } else {
                    sendLog('info', 'Using template-based code generation...');
                    files = ALGenerator.generate(blueprint);
                }
                
                // SEND FULL FILES TO UI
                for (const file of files) {
                    sendLog('file', file.path, { content: file.content });
                    await new Promise(r => setTimeout(r, 50));
                }

                sendLog('success', `Code Generation Complete. ${files.length} artifacts ready.`);
                
                // GitHub Repo Creation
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
                    // Use Org from ENV if available
                    const targetOrg = process.env.GH_AL_APP_FACTORY_ORG || undefined;
                    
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
                    sendLog('info', "Waiting for CI/CD Pipeline (AL-Go) to initialize...");
                    
                    // Poll for workflow status
                    let runCompleted = false;
                    let attempts = 0;
                    const maxAttempts = 30; // 30 * 10s = 5 minutes
                    let lastStatus = '';
                    
                    while (!runCompleted && attempts < maxAttempts) {
                        attempts++;
                        await new Promise(r => setTimeout(r, 10000)); // Poll every 10s
                        
                        const run = await githubService.getLatestWorkflowRun(repo.owner.login, repo.name);
                        
                        if (run) {
                            const status = run.status; // queued, in_progress, completed
                            const conclusion = run.conclusion; // success, failure, cancelled, etc.
                            
                            if (status !== lastStatus) {
                                sendLog('info', `CI/CD Status: ${status}${conclusion ? ` (${conclusion})` : ''}`);
                                lastStatus = status || '';
                            }
                            
                            if (status === 'completed') {
                                runCompleted = true;
                                if (conclusion === 'success') {
                                    sendLog('success', "CI/CD Build Successful! App is ready.");
                                } else {
                                    sendLog('error', `CI/CD Build Failed: ${conclusion}`);
                                }
                            }
                        } else if (attempts > 5) {
                            // If after 50s no run is found, maybe workflows are missing
                            sendLog('warning', "No active CI/CD pipeline detected. Checking workflows...");
                            break;
                        }
                    }

                    // Final Done Signal
                    sendLog('done', "Development phase complete.", { 
                        repoUrl: repo.html_url, 
                        repoName: repo.name,
                        buildStatus: runCompleted ? lastStatus : 'unknown'
                    });
                } catch (githubError: any) {
                    sendLog('warning', `GitHub integration error: ${githubError.message}. Switching to local mode.`);
                    sendLog('done', "Local development complete (Files generated).", { 
                        repoUrl: "#local", 
                        repoName: repoName 
                    });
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
