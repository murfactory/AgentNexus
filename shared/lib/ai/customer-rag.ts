// shared/lib/ai/customer-rag.ts
//
// Transport-agnostic Customer-RAG flow extracted from the previous
// /api/chat HTTP route. Used by:
//   - the streaming HTTP route (app/api/chat/route.ts) via handleRagFlow + SSE sink
//   - the MCP `ask` tool via the pure executeChat() function
//   - the new chat tile via per-customer source-bound tools (Milestone 4)
//
// Behavior MUST stay byte-equivalent to the prior in-route version.

import { AzureOpenAI } from "openai";
import { SearchClient, AzureKeyCredential } from "@azure/search-documents";
import { classifyIntent } from "@/shared/lib/ai/intent-classifier";
import { recursiveRetrieval } from "@/shared/lib/ai/retrieval-graph";
import { indexManager, KNOWN_INDICES } from "@/shared/lib/azure/index-manager";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { logRagInteraction } from "@/features/knowledge/lib/ragas/evaluation";
import { v4 as uuidv4 } from "uuid";
import { checkQuota, trackUsage } from "@/shared/lib/cost/quota-manager";
import {
    DEFAULT_EMBEDDING_MODEL,
    DEFAULT_CHAT_MODEL,
    DEFAULT_INTENT_MODEL,
    AZURE_OPENAI_API_VERSION,
    AZURE_OPENAI_EMBEDDING_API_VERSION,
    TEMPERATURE_SEARCH,
} from "@/shared/config/defaults";

// --- CONFIGURATION ---------------------------------------------------------
const AZURE_SEARCH_ENDPOINT = process.env.AZURE_SEARCH_ENDPOINT;
const AZURE_SEARCH_KEY = process.env.AZURE_SEARCH_KEY;
const INDEX_NAME = process.env.AZURE_SEARCH_INDEX || "bc-expert-index";

const AZURE_OPENAI_ENDPOINT = process.env.AZURE_OPENAI_ENDPOINT;
const AZURE_OPENAI_KEY = process.env.AZURE_OPENAI_API_KEY;
const EMBEDDING_DEPLOYMENT = DEFAULT_EMBEDDING_MODEL;
const CHAT_DEPLOYMENT = DEFAULT_CHAT_MODEL;
const API_VERSION = AZURE_OPENAI_API_VERSION;

export const isRagConfigured = !!(AZURE_SEARCH_ENDPOINT && AZURE_SEARCH_KEY && AZURE_OPENAI_ENDPOINT && AZURE_OPENAI_KEY);

// --- TYPES -----------------------------------------------------------------
export type StructuredSource = { source: string; citation: string; origin_index: string | null };

export type TextSink = {
    write: (chunk: string) => void;
    done: () => void;
    setSources: (sources: StructuredSource[]) => void;
};

export interface ExecuteChatParams {
    messages: Array<{ role: "user" | "assistant" | "system"; content: string }>;
    customerSlug?: string;
    userEmail: string;
    thinkingLevel?: "low" | "medium" | "high";
}

export interface ExecuteChatResult {
    content: string;
    sources: Array<{ source: string; citation?: string; origin_index: string | null }>;
}

// --- PUBLIC API ------------------------------------------------------------

/**
 * Resolve the federated index list for a customer slug. Returns null when
 * no slug is given or the customer cannot be found.
 */
export async function resolveCustomerIndices(customerSlug: string | undefined | null): Promise<string[] | null> {
    if (!customerSlug || customerSlug.length === 0) return null;
    try {
        const customer = await getCustomerBySlug(customerSlug);
        if (!customer) return null;
        await indexManager.ensureCustomerIndex(customer.primary_index);
        try { await indexManager.ensureCustomerIndex("nexus-patterns-global"); } catch (e) {
            console.warn("[customer-rag] ensureCustomerIndex failed for nexus-patterns-global", e);
        }
        return [customer.primary_index, "nexus-patterns-global"];
    } catch (e) {
        console.warn(`[customer-rag] customer resolution failed for slug='${customerSlug}'`, e);
        return null;
    }
}

/**
 * Pure function variant of the chat flow. Accumulates the streamed text into a
 * single string and returns content + structured sources. Used by the MCP
 * `ask` tool and the customer-source-bound chat-tile tool.
 */
export async function executeChat(params: ExecuteChatParams): Promise<ExecuteChatResult> {
    if (!isRagConfigured) {
        throw new Error("executeChat requires Azure RAG configuration (AZURE_SEARCH_* and AZURE_OPENAI_*)");
    }

    let collected = "";
    let sources: StructuredSource[] = [];

    const sink: TextSink = {
        write: (chunk) => { collected += chunk; },
        done: () => { /* nothing — we return the accumulated content below */ },
        setSources: (s) => { sources = s; },
    };

    const indicesToQuery = await resolveCustomerIndices(params.customerSlug);

    const lastUserMessage = params.messages[params.messages.length - 1]?.content ?? "";
    const interactionId = uuidv4();

    await checkQuota();

    const openai = new AzureOpenAI({
        apiKey: AZURE_OPENAI_KEY!,
        endpoint: AZURE_OPENAI_ENDPOINT!,
        apiVersion: AZURE_OPENAI_EMBEDDING_API_VERSION,
    });

    const chatClient = new AzureOpenAI({
        apiKey: AZURE_OPENAI_KEY!,
        endpoint: AZURE_OPENAI_ENDPOINT!,
        apiVersion: API_VERSION,
    });

    const searchClient = new SearchClient(
        AZURE_SEARCH_ENDPOINT!,
        INDEX_NAME,
        new AzureKeyCredential(AZURE_SEARCH_KEY!),
    );

    await handleRagFlow(
        params.messages,
        false,                              // deepResearch
        null,                               // sourceFilter
        params.thinkingLevel ?? "medium",
        openai,
        chatClient,
        searchClient,
        interactionId,
        lastUserMessage,
        indicesToQuery,
        sink,
    );

    return {
        content: collected,
        sources: sources.map((s) => ({
            source: s.source,
            citation: s.citation,
            origin_index: s.origin_index,
        })),
    };
}

/**
 * Build a configured pair of (chatClient, searchClient) using the env-driven
 * Azure credentials. Exported so the HTTP route can share initialization.
 */
export function buildRagClients(): {
    openai: AzureOpenAI;
    chatClient: AzureOpenAI;
    searchClient: SearchClient<any>;
} {
    if (!isRagConfigured) {
        throw new Error("Azure RAG configuration missing — set AZURE_SEARCH_* and AZURE_OPENAI_* env vars.");
    }
    const openai = new AzureOpenAI({
        apiKey: AZURE_OPENAI_KEY!,
        endpoint: AZURE_OPENAI_ENDPOINT!,
        apiVersion: AZURE_OPENAI_EMBEDDING_API_VERSION,
    });
    const chatClient = new AzureOpenAI({
        apiKey: AZURE_OPENAI_KEY!,
        endpoint: AZURE_OPENAI_ENDPOINT!,
        apiVersion: API_VERSION,
    });
    const searchClient = new SearchClient(
        AZURE_SEARCH_ENDPOINT!,
        INDEX_NAME,
        new AzureKeyCredential(AZURE_SEARCH_KEY!),
    );
    return { openai, chatClient, searchClient };
}

// --- RAG FLOW --------------------------------------------------------------
/**
 * Transport-agnostic RAG flow. Writes streamed chunks to the provided sink,
 * calls sink.setSources() after retrieval, and sink.done() when streaming ends.
 *
 * Behavior MUST stay byte-equivalent to the previous in-route version.
 */
export async function handleRagFlow(
    messages: any,
    deepResearch: any,
    sourceFilter: any,
    thinkingLevel: any,
    openai: any,
    chatClient: any,
    searchClient: any,
    interactionId: string,
    lastUserMessage: string,
    indicesToQuery: string[] | null,
    sink: TextSink,
): Promise<void> {

    // 2. Intent Classification (Agent Step)
    let intent = "hybrid";
    let isDeepResearchNeeded = deepResearch || false;

    const classification = await classifyIntent(lastUserMessage, chatClient);
    // Estimate tokens for classification (Input + Output)
    const classificationTokens = Math.ceil((lastUserMessage.length + 100) / 4); // Rough estimate
    await trackUsage(`${DEFAULT_INTENT_MODEL}-intent`, classificationTokens);

    intent = classification.intent;
    if (classification.isDeepResearchNeeded) isDeepResearchNeeded = true;

    console.log(`[Agent] Intent: ${intent}, DeepResearch: ${isDeepResearchNeeded}, ThinkingLevel: ${thinkingLevel}, SourceFilter: ${sourceFilter || 'all'}`);

    // 3. Retrieval Strategy based on Intent
    const embeddingResponse = await openai.embeddings.create({
        model: EMBEDDING_DEPLOYMENT,
        input: lastUserMessage
    });
    await trackUsage("text-embedding-3-large", Math.ceil(lastUserMessage.length / 4));

    // (vector kept around for downstream retrieval modules)
    void embeddingResponse.data[0].embedding;

    // 3. RETRIEVAL (Agentic V2: Federated)
    const indicesToSearch = indicesToQuery ?? [KNOWN_INDICES.CORE, KNOWN_INDICES.PARTNER, KNOWN_INDICES.CUSTOMER];

    // Build filter based on settings
    let filter = isDeepResearchNeeded ? undefined : "metadata_type eq 'procedure_logic' or metadata_type eq 'flowfield_logic' or metadata_type eq 'documentation_text' or metadata_type eq 'full_file' or metadata_type eq 'table_fields'";

    // Add source filter if specified (sanitize to prevent OData injection)
    if (sourceFilter) {
        const sanitized = String(sourceFilter).replace(/'/g, "''");
        const sourceCondition = `metadata_source eq '${sanitized}' or search.ismatch('${sanitized}/*', 'metadata_source')`;
        filter = filter ? `(${filter}) and (${sourceCondition})` : sourceCondition;
    }

    const searchOptions = {
        filter,
        select: ["content", "content_raw", "metadata_source", "metadata_object", "metadata_type", "metadata_repo_url", "metadata_line_start", "metadata_line_end"],
        top: thinkingLevel === "high" ? 8 : (thinkingLevel === "low" ? 2 : 4),
    };

    const searchResultsArray = await indexManager.federatedSearch(lastUserMessage, indicesToSearch, searchOptions);

    // --- SMART RETRIEVAL ENHANCEMENT (Agentic Query Expansion) ---
    if (isDeepResearchNeeded || (searchResultsArray.length < 3)) {
        console.log("[Chat] Performing Smart Object Detection...");

        try {
            const extraction = await chatClient.chat.completions.create({
                model: CHAT_DEPLOYMENT,
                messages: [
                    { role: "system", content: "You are a specialized search optimizer for Dynamics 365 Business Central (AL). Analyze the user's query and generate a list of likely technical object names, file names, and English translations for German concepts. \n\nGoal: Map vague or German functional terms to concrete AL object names.\n\nExample:\nUser: 'Was steht in der Verkaufseinrichtung?'\nOutput: [\"Sales & Receivables Setup\", \"SalesSetup.Table.al\", \"SalesSetup.Page.al\", \"Verkaufseinrichtung\"]\n\nUser: 'Tabellenerweiterung für Debitoren'\nOutput: [\"Customer\", \"Customer.TableExt.al\", \"TableExtension\", \"Debitor\"]\n\nReturn ONLY a JSON array of strings." },
                    { role: "user", content: lastUserMessage }
                ],
                temperature: TEMPERATURE_SEARCH
            });

            const termsContent = extraction.choices[0].message.content || "[]";
            const cleanJson = termsContent.replace(/```json/g, '').replace(/```/g, '').trim();
            const terms = JSON.parse(cleanJson);

            if (Array.isArray(terms) && terms.length > 0) {
                console.log(`[Chat] Smart Terms: ${terms.join(', ')}`);
                for (const term of terms) {
                    const smartResults = await searchClient.search(term, {
                        searchFields: ["metadata_object", "metadata_source"],
                        select: ["content", "content_raw", "metadata_source", "metadata_object", "metadata_type", "metadata_repo_url", "metadata_line_start", "metadata_line_end"],
                        top: 3
                    });

                    let addedCount = 0;
                    for await (const result of smartResults.results) {
                        if (!searchResultsArray.find((r: any) => (r.document as any).metadata_source === (result.document as any).metadata_source)) {
                            searchResultsArray.push({ document: result.document, score: (result.score || 1.0) * 1.5 });
                            addedCount++;
                        }
                    }
                    if (addedCount > 0) console.log(`[Chat] Added ${addedCount} results for term '${term}'`);
                }
            }
        } catch (e) {
            console.warn("[Chat] Smart retrieval failed", e);
        }
    }

    let resultsArray = searchResultsArray;
    let fallbackUsed = "";

    console.log(`[Chat] Retrieved ${resultsArray.length} results from federated search.`);

    // FALLBACK: If 0 results, try filename-based search
    if (resultsArray.length === 0) {
        console.log(`[Chat] No semantic results. Trying filename fallback...`);

        const filenamePatterns = lastUserMessage.match(/[\w-]+\.(al|table|page|codeunit|report|query|enum)/gi) || [];
        const projectPatterns = lastUserMessage.match(/[\w-]+\.(zip|main)/gi) || [];
        const allPatterns = [...filenamePatterns, ...projectPatterns];

        if (allPatterns.length > 0) {
            for (const pattern of allPatterns) {
                try {
                    const cleanPattern = pattern.replace(/\./g, '');
                    const filenameResults = await searchClient.search("*", {
                        filter: `search.ismatch('*${cleanPattern}*', 'metadata_source')`,
                        select: ["content", "content_raw", "metadata_source", "metadata_object", "metadata_type"],
                        top: 10
                    });
                    for await (const result of filenameResults.results) {
                        resultsArray.push(result);
                    }
                } catch (e) { console.warn(`Filename search failed for ${pattern}`, e); }
            }
            if (resultsArray.length > 0) {
                fallbackUsed = `Filename search: ${allPatterns.join(', ')}`;
            }
        }
    }

    // Get available sources if still no results
    let availableSources: string[] = [];
    if (resultsArray.length === 0) {
        try {
            const sourceResults = await searchClient.search("*", { facets: ["metadata_source,count:50"], top: 0 });
            availableSources = sourceResults.facets?.metadata_source?.map((f: any) => f.value as string) || [];
        } catch (e) { console.warn("Failed to get sources", e); }
    }

    // 4. Recursive Retrieval (Graph Step)
    if (isDeepResearchNeeded && resultsArray.length > 0) {
        resultsArray = await recursiveRetrieval(
            resultsArray,
            searchClient,
            (msg) => console.log(msg)
        );
    }

    // 5. Context Assembly — prefer raw content for code, deduplicate by source
    let context = "";
    let sources = new Set<string>();
    const seenSources = new Map<string, boolean>();
    const structuredSources: StructuredSource[] = [];
    const seenCitations = new Set<string>();

    // Sort: full_file chunks first for complete code availability
    const sortedResults = [...resultsArray].sort((a, b) => {
        const aType = (a.document as any).metadata_type;
        const bType = (b.document as any).metadata_type;
        if (aType === "full_file" && bType !== "full_file") return -1;
        if (bType === "full_file" && aType !== "full_file") return 1;
        return 0;
    });

    for (const result of sortedResults) {
        const doc = result.document as any;
        const source = doc.metadata_source;

        let citation = `[Source: ${source}]`;
        if (doc.metadata_repo_url && doc.metadata_line_start) {
            citation = `[Source: ${source}](${doc.metadata_repo_url}#L${doc.metadata_line_start}-L${doc.metadata_line_end})`;
        } else if (doc.metadata_repo_url) {
            citation = `[Source: ${source}](${doc.metadata_repo_url})`;
        }

        // For full_file chunks, use raw content if available (untruncated ground truth)
        const displayContent = (doc.metadata_type === "full_file" && doc.content_raw)
            ? doc.content_raw
            : doc.content;

        // If we already have a full_file for this source, skip procedure chunks from same file
        if (doc.metadata_type === "procedure_logic" && seenSources.get(source)) {
            continue;
        }

        if (doc.metadata_type === "full_file") {
            seenSources.set(source, true);
        }

        context += `${citation}\n\`\`\`\n${displayContent}\n\`\`\`\n\n`;
        sources.add(citation);

        if (!seenCitations.has(citation)) {
            seenCitations.add(citation);
            const originIndex = typeof (result as any).__origin_index === "string"
                ? (result as any).__origin_index as string
                : null;
            structuredSources.push({
                source: String(source ?? ""),
                citation,
                origin_index: originIndex,
            });
        }
    }

    // Add available sources if no results found
    if (resultsArray.length === 0 && availableSources.length > 0) {
        context = `⚠️ NO MATCHING CONTENT FOUND FOR THIS QUERY.\n\nAvailable indexed sources (${availableSources.length} files):\n${availableSources.slice(0, 25).map(s => `- ${s}`).join('\n')}${availableSources.length > 25 ? `\n... and ${availableSources.length - 25} more files` : ''}`;
    }

    sink.setSources(structuredSources);

    // 6. System Prompt Construction
    const systemPrompt = `You are a Principal AI Architect for Business Central (AL) and general software development.
        Current Mode: ${intent === 'technical_code' ? 'Code Expert' : 'Solutions Architect'}
        Deep Research: ${isDeepResearchNeeded ? 'ON' : 'OFF'}
        ${fallbackUsed ? `Search Method: ${fallbackUsed}` : ''}
        Results Found: ${resultsArray.length}

        CONTEXT (Retrieved from Knowledge Base):
        ${context}

        STRICT GROUNDING RULES — VIOLATION IS UNACCEPTABLE:
        1. When showing code, you MUST copy it EXACTLY from the CONTEXT above. Character-for-character. Do not modify, reformat, or "improve" retrieved code.
        2. NEVER generate, fabricate, or hallucinate code that is not in the CONTEXT. If the code isn't there, say "This code was not found in the knowledge base."
        3. If the user asks for a specific file and it appears in CONTEXT, show the COMPLETE code from the retrieved content. Do not truncate or summarize code unless the user asks for a summary.
        4. If no results were found, show the user available sources and ask them to specify which file they need. Do NOT make up content.
        5. Cite sources explicitly using the [Source: Filename] notation from the context.
        6. If "Deep Research" is ON, explain business logic and data flow IN ADDITION to showing the actual code.
        7. Only generate NEW code if the user explicitly asks for code generation/creation (e.g., "write me a function that..."). Clearly label generated code as "[Generated — not from knowledge base]".
        8. When the user asks "show me" or "what does X look like", always prefer showing the raw code over describing it.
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

    const inputTokens = Math.ceil((systemPrompt.length + JSON.stringify(messages).length) / 4);
    let outputTokens = 0;

    let fullAnswer = "";

    if (isDeepResearchNeeded) {
        const overlay = `_Agent Mode: 🧠 Deep Research active. Analyzed ${resultsArray.length} chunks across ${sources.size} files._\n\n`;
        sink.write(overlay);
    }

    try {
        for await (const chunk of stream) {
            const content = chunk.choices[0]?.delta?.content || "";
            if (content) {
                fullAnswer += content;
                outputTokens += Math.ceil(content.length / 4);
                sink.write(content);
            }
        }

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
        throw err;
    } finally {
        sink.done();
    }
}
