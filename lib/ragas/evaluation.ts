
import fs from "fs";
import path from "path";

export interface RagInteraction {
    interactionId: string;
    timestamp: string;
    userQuery: string;
    retrievedChunks: { 
        id: string; 
        content_preview: string; 
        score: number; 
        source: string; 
    }[];
    generatedAnswer: string;
    intent: string;
    isDeepResearch: boolean;
    feedback?: "thumbs_up" | "thumbs_down";
}

const LOG_FILE_PATH = path.join(process.cwd(), ".next", "rag_eval_logs.jsonl");

// Ensure .next directory exists (it should, but safety first)
if (!fs.existsSync(path.join(process.cwd(), ".next"))) {
    try { fs.mkdirSync(path.join(process.cwd(), ".next")); } catch (e) {}
}

/**
 * Logs a RAG interaction for evaluation.
 * In a real enterprise app, this would push to CosmosDB, Application Insights, or a specialized RAGAS service.
 * Here we use a local JSONL file for simplicity and portability.
 */
export async function logRagInteraction(data: Omit<RagInteraction, "timestamp">) {
    const entry: RagInteraction = {
        ...data,
        timestamp: new Date().toISOString()
    };

    const line = JSON.stringify(entry) + "\n";
    
    // Append to file asynchronously
    try {
        await fs.promises.appendFile(LOG_FILE_PATH, line, "utf8");
    } catch (e) {
        console.error("Failed to log RAG interaction:", e);
    }
}

/**
 * Reads logs for analysis (e.g. to computing RAGAS metrics later)
 */
export async function getRagLogs(): Promise<RagInteraction[]> {
    try {
        if (!fs.existsSync(LOG_FILE_PATH)) return [];
        const content = await fs.promises.readFile(LOG_FILE_PATH, "utf8");
        return content.trim().split("\n").map(line => JSON.parse(line));
    } catch (e) {
        console.error("Failed to read RAG logs:", e);
        return [];
    }
}

/**
 * Updates feedback for an existing interaction
 */
export async function submitFeedback(interactionId: string, feedback: "thumbs_up" | "thumbs_down") {
     // For JSONL, updating is hard (append-only is best). 
     // We will append a "Feedback Event" instead and merge later?
     // Or just rewrite the file for this MVP. 
     // Let's rewrite for MVP simplicity as volume is low.
     
     const logs = await getRagLogs();
     const interaction = logs.find(l => l.interactionId === interactionId);
     if (interaction) {
         interaction.feedback = feedback;
         const newContent = logs.map(l => JSON.stringify(l)).join("\n") + "\n";
         await fs.promises.writeFile(LOG_FILE_PATH, newContent, "utf8");
     }
}
