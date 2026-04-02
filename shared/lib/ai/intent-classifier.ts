import { AzureOpenAI } from "openai";
import { DEFAULT_INTENT_MODEL, TEMPERATURE_INTENT } from '@/shared/config/defaults';

export type UserIntent = "technical_code" | "process_doc" | "hybrid" | "general_chat";

interface IntentResult {
    intent: UserIntent;
    entities: string[];
    isDeepResearchNeeded: boolean;
}

export async function classifyIntent(query: string, client: AzureOpenAI): Promise<IntentResult> {
    const prompt = `Classify this BC Query: "${query}"
    
    1. Intent: "technical_code" (AL syntax, bugs), "process_doc" (How-to, functional), "hybrid" (Both), "general_chat" (Hello, etc).
    2. Entities: List specific Tables, Codeunits, or keywords mentioned.
    3. DeepResearch: true if query is complex/architectural, false if simple lookup.
    
    JSON Output only: { "intent": "...", "entities": [...], "isDeepResearchNeeded": boolean }`;

    try {
        const res = await client.chat.completions.create({
            model: DEFAULT_INTENT_MODEL,
            messages: [{ role: "system", content: "You are a classifier. Respond in JSON." }, { role: "user", content: prompt }],
            response_format: { type: "json_object" },
            temperature: TEMPERATURE_INTENT
        });

        return JSON.parse(res.choices[0].message.content || '{"intent": "hybrid", "entities": [], "isDeepResearchNeeded": false}');
    } catch (e) {
        console.error("Intent Classification Failed", e);
        return { intent: "hybrid", entities: [], isDeepResearchNeeded: false };
    }
}
