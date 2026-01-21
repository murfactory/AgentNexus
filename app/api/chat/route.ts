import { NextRequest, NextResponse } from "next/server";
import { AzureOpenAI } from "openai";
import { 
    SearchClient, 
    AzureKeyCredential
} from "@azure/search-documents";
import { classifyIntent } from "@/lib/ai/intent-classifier";
import { recursiveRetrieval } from "@/lib/ai/retrieval-graph";
import { indexManager, KNOWN_INDICES } from "@/lib/azure/index-manager";
import { logRagInteraction } from "@/lib/ragas/evaluation";
import { v4 as uuidv4 } from "uuid";
import { checkQuota, trackUsage } from "@/lib/cost/quota-manager";

// --- CONFIGURATION ---
const SEARCH_ENDPOINT = process.env.AZURE_SEARCH_ENDPOINT!;
const SEARCH_KEY = process.env.AZURE_SEARCH_KEY!;
const INDEX_NAME = process.env.AZURE_SEARCH_INDEX || "bc-expert-index";

const AZURE_OPENAI_ENDPOINT = process.env.AZURE_OPENAI_ENDPOINT!;
const AZURE_OPENAI_KEY = process.env.AZURE_OPENAI_KEY!;
const EMBEDDING_DEPLOYMENT = process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT || "text-embedding-3-large";
const CHAT_DEPLOYMENT = process.env.AZURE_OPENAI_CHAT_DEPLOYMENT || "gpt-4o";
const API_VERSION = process.env.AZURE_OPENAI_API_VERSION || "2024-02-15-preview"; 

if (!SEARCH_ENDPOINT || !SEARCH_KEY || !AZURE_OPENAI_ENDPOINT || !AZURE_OPENAI_KEY) {
    throw new Error("Missing Azure configuration.");
}

export const runtime = "nodejs"; 

export async function POST(req: NextRequest) {
    try {
        const { messages, deepResearch } = await req.json();
        const lastUserMessage = messages[messages.length - 1].content;
        const interactionId = uuidv4();

        // 0. Cost Control Check
        await checkQuota(); // Throws if over limit

        // 1. Initialize Clients
        const tempBaseUrl = process.env.OPENAI_BASE_URL;
        delete process.env.OPENAI_BASE_URL;

        const openai = new AzureOpenAI({
            apiKey: AZURE_OPENAI_KEY,
            endpoint: AZURE_OPENAI_ENDPOINT,
            apiVersion: "2023-05-15"
        });

        const chatClient = new AzureOpenAI({
            apiKey: AZURE_OPENAI_KEY,
            endpoint: AZURE_OPENAI_ENDPOINT,
            apiVersion: API_VERSION
        });

        if (tempBaseUrl) process.env.OPENAI_BASE_URL = tempBaseUrl;

        const searchClient = new SearchClient(
            SEARCH_ENDPOINT,
            INDEX_NAME,
            new AzureKeyCredential(SEARCH_KEY)
        );

        // 2. Intent Classification (Agent Step)
        let intent = "hybrid";
        let isDeepResearchNeeded = deepResearch || false;
        
        const classification = await classifyIntent(lastUserMessage, chatClient);
        // Estimate tokens for classification (Input + Output)
        const classificationTokens = Math.ceil((lastUserMessage.length + 100) / 4); // Rough estimate
        await trackUsage("gpt-4o-intent", classificationTokens);

        intent = classification.intent;
        if (classification.isDeepResearchNeeded) isDeepResearchNeeded = true;

        console.log(`[Agent] Intent: ${intent}, DeepResearch: ${isDeepResearchNeeded}`);

        // 3. Retrieval Strategy based on Intent
        const embeddingResponse = await openai.embeddings.create({
            model: EMBEDDING_DEPLOYMENT,
            input: lastUserMessage
        });
        await trackUsage("text-embedding-3-large", Math.ceil(lastUserMessage.length / 4));
        
        const vector = embeddingResponse.data[0].embedding;

        // 3. RETRIEVAL (Agentic V2: Federated)
        const indicesToSearch = [KNOWN_INDICES.CORE, KNOWN_INDICES.PARTNER, KNOWN_INDICES.CUSTOMER];
        const searchOptions = {
            filter: isDeepResearchNeeded ? undefined : "metadata_type eq 'procedure_logic' or metadata_type eq 'flowfield_logic' or metadata_type eq 'documentation_text'",
            select: ["content", "metadata_source", "metadata_object", "metadata_type", "metadata_repo_url", "metadata_line_start", "metadata_line_end"],
            top: isDeepResearchNeeded ? 5 : 3 // Per index
        };

        const searchResultsArray = await indexManager.federatedSearch(lastUserMessage, indicesToSearch, searchOptions);
        
        let resultsArray = searchResultsArray; 

        console.log(`[Chat] Retrieved ${resultsArray.length} results from federated search.`);

        // 4. Recursive Retrieval (Graph Step)
        if (isDeepResearchNeeded) {
             resultsArray = await recursiveRetrieval(
                 resultsArray, 
                 searchClient, 
                 (msg) => console.log(msg) 
             );
        }

        // 5. Context Assembly
        let context = "";
        let sources = new Set<string>();

        for (const result of resultsArray) {
            const doc = result.document as any;
            
            let citation = `[Source: ${doc.metadata_source}]`;
            if (doc.metadata_repo_url && doc.metadata_line_start) {
                 citation = `[Source: ${doc.metadata_source}](${doc.metadata_repo_url}#L${doc.metadata_line_start}-L${doc.metadata_line_end})`;
            } else if (doc.metadata_repo_url) {
                 citation = `[Source: ${doc.metadata_source}](${doc.metadata_repo_url})`;
            }

            context += `${citation}\n${doc.content}\n\n`;
            sources.add(citation); 
        }

        // 6. System Prompt Construction
        const systemPrompt = `You are a Principal AI Architect for Business Central (AL).
        Current Mode: ${intent === 'technical_code' ? 'Code Expert' : 'Solutions Architect'}
        Deep Research: ${isDeepResearchNeeded ? 'ON' : 'OFF'}

        CONTEXT:
        ${context}

        INSTRUCTIONS:
        - Answer the user's question using the provided context.
        - If "Deep Research" is ON, explain the *business logic* and data flow found in the context (Codeunits/Pages logic).
        - If writing code, use AL syntax best practices.
        - Cite sources explicitly: [Source: Filename.al].
        - If the context is missing, admit it.
        `;

        // 7. Stream Response & Log
        const stream = await chatClient.chat.completions.create({
            model: CHAT_DEPLOYMENT,
            messages: [
                { role: "system", content: systemPrompt },
                ...messages
            ],
            stream: true,
        });

        // Estimate Input Tokens for Chat
        const inputTokens = Math.ceil((systemPrompt.length + JSON.stringify(messages).length) / 4);
        let outputTokens = 0;

        const responseStream = new ReadableStream({
            async start(controller) {
                const encoder = new TextEncoder();
                let fullAnswer = "";
                
                if (isDeepResearchNeeded) {
                    const overlay = `_Agent Mode: 🧠 Deep Research active. Analyzed ${resultsArray.length} chunks across ${sources.size} files._\n\n`;
                    controller.enqueue(encoder.encode(overlay));
                }

                try {
                    for await (const chunk of stream) {
                        const content = chunk.choices[0]?.delta?.content || "";
                        if (content) {
                            fullAnswer += content;
                            outputTokens += Math.ceil(content.length / 4);
                            controller.enqueue(encoder.encode(content));
                        }
                    }
                    
                    // Log to RAGAS (Async)
                    logRagInteraction({
                        interactionId,
                        userQuery: lastUserMessage,
                        retrievedChunks: resultsArray.map((r: any) => ({
                            id: (r.document as any).id,
                            content_preview: (r.document as any).content.substring(0, 100) + "...",
                            score: r.score,
                            source: (r.document as any).metadata_source
                        })),
                        generatedAnswer: fullAnswer,
                        intent: intent,
                        isDeepResearch: isDeepResearchNeeded
                    });

                    await trackUsage(CHAT_DEPLOYMENT, inputTokens + outputTokens);

                } catch (err) {
                    console.error("Stream error", err);
                    controller.error(err);
                } finally {
                    controller.close();
                }
            },
        });
        
        return new NextResponse(responseStream, {
            headers: { 
                "Content-Type": "text/plain; charset=utf-8",
                "X-Interaction-ID": interactionId 
            },
        });

    } catch (error: any) {
        console.error("Chat error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
