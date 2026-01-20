import { NextRequest, NextResponse } from "next/server";
import { AzureOpenAI } from "openai";
import { 
    SearchClient, 
    AzureKeyCredential
} from "@azure/search-documents";

// --- CONFIGURATION ---
// Re-using config from knowledge-base route
const SEARCH_ENDPOINT = process.env.AZURE_SEARCH_ENDPOINT!;
const SEARCH_KEY = process.env.AZURE_SEARCH_KEY!;
const INDEX_NAME = process.env.AZURE_SEARCH_INDEX || "bc-expert-index";

const AZURE_OPENAI_ENDPOINT = process.env.AZURE_OPENAI_ENDPOINT!;
const AZURE_OPENAI_KEY = process.env.AZURE_OPENAI_KEY!;
const EMBEDDING_DEPLOYMENT = process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT || "text-embedding-3-large";
const CHAT_DEPLOYMENT = process.env.AZURE_OPENAI_CHAT_DEPLOYMENT || "gpt-4o";
const API_VERSION = process.env.AZURE_OPENAI_API_VERSION || "2024-02-15-preview";

if (!SEARCH_ENDPOINT || !SEARCH_KEY || !AZURE_OPENAI_ENDPOINT || !AZURE_OPENAI_KEY) {
    throw new Error("Missing Azure configuration. Please set AZURE_SEARCH_ENDPOINT, AZURE_SEARCH_KEY, AZURE_OPENAI_ENDPOINT, and AZURE_OPENAI_KEY in .env.local");
}

export const runtime = "nodejs"; // Use Node.js runtime for full Azure SDK support

export async function POST(req: NextRequest) {
    try {
        const { messages } = await req.json();
        const lastUserMessage = messages[messages.length - 1].content;

        // 1. Initialize Clients
        // FIX: Temporarily unset OPENAI_BASE_URL to prevent the "mutually exclusive" error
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

        // 2. Generate Embedding for Query
        const embeddingResponse = await openai.embeddings.create({
            model: EMBEDDING_DEPLOYMENT,
            input: lastUserMessage
        });
        const vector = embeddingResponse.data[0].embedding;

        // 3. Search for Context
        const searchResults = await searchClient.search(lastUserMessage, {
            vectorSearchOptions: {
                queries: [
                    {
                        kind: "vector",
                        vector: vector,
                        fields: ["content_vector"],
                        kNearestNeighborsCount: 5 // Top 5 chunks
                    }
                ]
            },
            select: ["content", "metadata_source"],
            top: 5
        });

        let context = "";
        let sources = new Set<string>();

        for await (const result of searchResults.results) {
            context += `[Source: ${(result.document as any).metadata_source}]\n${(result.document as any).content}\n\n`;
            sources.add((result.document as any).metadata_source);
        }

        // 4. Construct System Prompt
        const systemPrompt = `You are a specialized Business Central AI Architect.
        Use the following technical documentation context to answer the user's question.
        
        CONTEXT:
        ${context}

        INSTRUCTIONS:
        - If the answer is in the context, be precise and cite the source filename if possible.
        - If the context doesn't contain the answer, say "I don't have specific information on that in my knowledge base" but try to help with general AL knowledge.
        - Format code blocks nicely with \`\`\`al.
        `;

        // 5. Stream Response
        const reasoningEffort = process.env.AZURE_OPENAI_REASONING_EFFORT as "low" | "medium" | "high" | undefined;
        
        const stream = await chatClient.chat.completions.create({
            model: CHAT_DEPLOYMENT,
            messages: [
                { role: "system", content: systemPrompt },
                ...messages
            ],
            stream: true,
            // @ts-ignore - reasoning_effort is not yet in the Azure OpenAI Node SDK types but is supported by the API
            ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {})
        });

        // Create a ReadableStream from the OpenAI stream
        const responseStream = new ReadableStream({
            async start(controller) {
                const encoder = new TextEncoder();
                
                // Add sources header if found
                if (sources.size > 0) {
                     const sourceMsg = `_Sources: ${Array.from(sources).join(", ")}_\n\n`;
                     controller.enqueue(encoder.encode(sourceMsg));
                }

                for await (const chunk of stream) {
                    const content = chunk.choices[0]?.delta?.content || "";
                    if (content) {
                        controller.enqueue(encoder.encode(content));
                    }
                }
                controller.close();
            },
        });

        return new NextResponse(responseStream, {
            headers: {
                "Content-Type": "text/plain; charset=utf-8",
            },
        });

    } catch (error: any) {
        console.error("Chat error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
