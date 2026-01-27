import { OpenAI } from "openai";

/**
 * AI Coding Agent Service
 * Simulates a "Claude Code" agent that plans and executes AL development.
 */

export interface CodingAgentOptions {
    modelId: string; // e.g., 'gpt-4o', 'claude-3-5-sonnet', 'glm-4'
    skills: string[]; // List of skills/rules e.g., "Always add CreatedBy"
    context: string[]; // List of context info e.g., "Project is for a retail client"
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
    private client: OpenAI;
    private model: string;
    
    constructor(options: CodingAgentOptions) {
        this.model = options.modelId || 'gpt-4o'; // Default if missing
        
        // Determine Provider based on Model ID or Env
        // For MVP, we check if it's GLM (Z.ai) or Azure/OpenAI based on Env Settings
        
        const openAiBase = process.env.OPENAI_BASE_URL;
        const openAiKey = process.env.OPENAI_API_KEY;
        
        // Simple Logic: If Z.ai/GLM config is present and model is glm-4, use it.
        // Otherwise use Azure OpenAI if configured.
        
        if (openAiBase && openAiKey) {
            // Generic OpenAI Compatible (Z.ai)
            this.client = new OpenAI({
                baseURL: openAiBase,
                apiKey: openAiKey,
            });
        } else {
             // Fallback to Azure OpenAI (Standard in this project?)
             // Note: Azure OpenAI requires specific client config.
             // For strict compatibility with the user's "we have models somewhere",
             // let's assume standard OpenAI SDK works with the configured endpoint
             // OR we might need AzureOpenAI from 'openai'.
             
             // Let's try to use the standard process.env variables the project seems to rely on.
             this.client = new OpenAI({
                 apiKey: process.env.AZURE_OPENAI_KEY || "dummy",
                 baseURL: `${process.env.AZURE_OPENAI_ENDPOINT}/openai/deployments/${this.model}`,
                 defaultQuery: { 'api-version': '2023-05-15' },
                 defaultHeaders: { 'api-key': process.env.AZURE_OPENAI_KEY }
             });
        }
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
            const completion = await this.client.chat.completions.create({
                model: this.model, // Azure ignores this if in URL, Z.ai needs it
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userPrompt }
                ],
                response_format: { type: "json_object" } // key for most modern models
            });

            const content = completion.choices[0].message.content;
            if (!content) throw new Error("No content received from AI");

            const result = JSON.parse(content);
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
