import { generateCompletion } from "@/shared/lib/ai/ai-service";
import { DEFAULT_CHAT_MODEL } from "@/shared/config/defaults";

/**
 * AI Coding Agent Service
 * Generates a complete AL extension from a Solution Blueprint via the
 * Foundry-hosted GPT-5.4 deployment (resolved through ai-service).
 */

export interface CodingAgentOptions {
    modelId: string;
    skills: string[];
    context: string[];
}

export interface AgentLog {
    type: 'info' | 'success' | 'warning' | 'error' | 'file';
    message: string;
    details?: string;
}

export interface GeneratedFile {
    path: string;
    content: string;
}

export type LogCallback = (log: AgentLog) => void;

export class AICodingAgent {
    private model: string;

    constructor(options: CodingAgentOptions) {
        this.model = options.modelId || DEFAULT_CHAT_MODEL;
    }

    /**
     * Main Entry Point: Generate App from Blueprint
     */
    async generateApp(blueprint: any, options: CodingAgentOptions, onLog: LogCallback): Promise<GeneratedFile[]> {
        onLog({ type: 'info', message: `Initializing AI Agent with model: ${this.model}` });
        onLog({ type: 'info', message: "reading blueprint and context..." });

        const systemPrompt = `
You are an expert Microsoft Business Central (AL) Developer Agent.
Your task is to take a "Solution Blueprint" (JSON) and generate a complete, compilable AL Extension.

**Rules & Skills:**
${options.skills.map(s => `- ${s}`).join('\n')}

**Context:**
${options.context.map(c => `- ${c}`).join('\n')}

**Output Format:**
You must output a JSON object containing a list of files.
Example:
{
  "files": [
    { "path": "app.json", "content": "..." },
    { "path": "src/tables/Tab50100.MyTable.al", "content": "..." }
  ]
}
Do not output markdown code blocks. Output ONLY raw JSON.
`;

        const userPrompt = `
Generate AL code for the following Blueprint:
${JSON.stringify(blueprint, null, 2)}

Ensure you include:
1. app.json
2. All necessary Tables, Pages, Codeunits.
3. A PermissionSet.
`;

        onLog({ type: 'info', message: "Thinking..." });

        try {
            const content = await generateCompletion(
                this.model,
                [{ role: 'user', content: userPrompt }],
                systemPrompt,
                'json_object'
            );

            if (!content) throw new Error("No content received from AI");

            // Strip code-fence wrappers if the model produced any despite the instruction.
            const cleaned = content.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
            const result = JSON.parse(cleaned);
            const files: GeneratedFile[] = result.files;

            onLog({ type: 'success', message: `Plan generated: ${files.length} files.` });

            for (const file of files) {
                onLog({ type: 'file', message: `Generated ${file.path}` });
            }

            return files;
        } catch (error: any) {
            onLog({ type: 'error', message: "AI Generation Failed", details: error.message });
            throw error;
        }
    }
}
