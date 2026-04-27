import { AzureChatOpenAI } from "@langchain/openai";
import { SystemMessage, HumanMessage } from "@langchain/core/messages";
import { buildMonitor } from "@/shared/lib/github/build-monitor";
import { DEFAULT_AGENT_MODEL, TEMPERATURE_DEBUG, AZURE_OPENAI_API_VERSION } from '@/shared/config/defaults';

interface CompilerError {
    code: string;
    message: string;
    file: string;
    line: number;
}

export class DebugAgent {
    private llm: AzureChatOpenAI;

    constructor() {
        this.llm = new AzureChatOpenAI({
            azureOpenAIEndpoint: process.env.AZURE_OPENAI_ENDPOINT,
            azureOpenAIApiKey: process.env.AZURE_OPENAI_API_KEY,
            azureOpenAIApiDeploymentName: DEFAULT_AGENT_MODEL,
            azureOpenAIApiVersion: AZURE_OPENAI_API_VERSION,
            temperature: TEMPERATURE_DEBUG,
        });
    }

    /**
     * Analyzes build errors and attempts to generate a fix.
     */
    async troubleshootBuild(owner: string, repo: string) {
        const buildStatus = await buildMonitor.checkBuild(owner, repo);

        if (buildStatus.conclusion !== 'failure') {
            return { status: 'success', message: 'Build is green.' };
        }

        const errors = this.parseErrors(buildStatus.errors);
        const fixes = [];

        for (const error of errors) {
            console.log(`Analyzing error: ${error.code} in ${error.file}`);
            
            // 1. Fetch the failing file's content from the repo for context
            let knowledge = "";
            try {
                const { githubService } = await import("@/shared/lib/services/github-service");
                const octokit = (githubService as any).getOctokit();
                const { data } = await octokit.rest.repos.getContent({
                    owner, repo, path: error.file
                });
                if (!Array.isArray(data) && data.type === 'file') {
                    knowledge = Buffer.from(data.content, 'base64').toString('utf-8');
                }
            } catch {
                // File not found or access error — continue without context
            }

            // 2. Ask LLM for a fix
            const prompt = `
                You are an expert AL Developer (Business Central).
                The build failed with the following error:
                
                Error Code: ${error.code}
                Message: ${error.message}
                File: ${error.file} at line ${error.line}

                Context from Knowledge Base:
                ${knowledge}

                Provide a specific code fix or explanation for this error.
                Return ONLY the fixed code snippet or a clear explanation if no snippet possible.
            `;

            const response = await this.llm.invoke([
                new SystemMessage("You are an automated Debug Agent for AL."),
                new HumanMessage(prompt)
            ]);

            fixes.push({
                error,
                suggestion: response.content.toString()
            });
        }

        return {
            status: 'analyzed',
            fixes,
            buildUrl: buildStatus.runUrl
        };
    }

    /**
     * Applies the suggested fixes to the repository
     */
    async applyFixes(owner: string, repo: string, fixes: { error: CompilerError, suggestion: string }[]) {
        const filesToPush: { path: string, content: string }[] = [];

        // Simple application logic: replace content or overwrite file
        // In a real scenario, this needs AST parsing or diff application
        // unique files map
        const fileMap = new Map<string, string>();

        for (const fix of fixes) {
             // Heuristic: If suggestion contains "code block", extract it. 
             // Otherwise assume suggestion IS the file content (risky, but MVP)
             const codeBlockMatch = fix.suggestion.match(/```(?:al)?\n([\s\S]*?)\n```/);
             const content = codeBlockMatch ? codeBlockMatch[1] : fix.suggestion;
             
             fileMap.set(fix.error.file, content);
        }

        for (const [path, content] of fileMap) {
            filesToPush.push({ path, content });
        }

        if (filesToPush.length > 0) {
            await import("@/shared/lib/services/github-service").then(m => m.githubService.pushFiles(owner, repo, filesToPush, "AgentNexus Auto-Fix 🩹"));
            return { success: true, files: filesToPush.length };
        }

        return { success: false, reason: "No files to push" };
    }

    private parseErrors(rawErrors: string[]): CompilerError[] {
        // Simple regex parser for Standard AL compiler output
        // Example: "src/CustomerExt.al(10,5): error AL0666: The identifier '...' "
        const parsed: CompilerError[] = [];
        const regex = /(.+)\((\d+),(\d+)\): error (AL\d+): (.+)/;

        for (const raw of rawErrors) {
            const match = raw.match(regex);
            if (match) {
                parsed.push({
                    file: match[1],
                    line: parseInt(match[2]),
                    code: match[4],
                    message: match[5]
                });
            } else {
                // Unparseable error — pass through as-is
                parsed.push({
                    file: "unknown",
                    line: 0,
                    code: "UNKNOWN",
                    message: raw.trim()
                });
            }
        }
        return parsed;
    }
}

export const debugAgent = new DebugAgent();
