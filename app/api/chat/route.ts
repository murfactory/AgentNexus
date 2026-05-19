// app/api/chat/route.ts
//
// Thin HTTP wrapper around the customer-RAG flow. The core logic lives in
// shared/lib/ai/customer-rag.ts so the new Chat-Tile and the MCP `ask` tool
// can use it without going through HTTP.
//
// This route will be removed once the Chat-Tile cutover is complete
// (see plan milestone M8).

import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { v4 as uuidv4 } from "uuid";
import { checkQuota } from "@/shared/lib/cost/quota-manager";
import {
    StructuredSource,
    TextSink,
    isRagConfigured,
    resolveCustomerIndices,
    buildRagClients,
    handleRagFlow,
} from "@/shared/lib/ai/customer-rag";

export const runtime = "nodejs";

// Re-export for backward-compat imports (e.g. legacy MCP ask handler before its
// own update lands). New code should import from shared/lib/ai/customer-rag.
export { executeChat } from "@/shared/lib/ai/customer-rag";
export type { ExecuteChatParams, ExecuteChatResult } from "@/shared/lib/ai/customer-rag";

export async function POST(req: NextRequest) {
    const denied = await requireTileAccess("knowledge");
    if (denied) return denied;

    try {
        const { messages, deepResearch, sourceFilter, thinkingLevel = "medium", customerSlug } = await req.json();

        if (!isRagConfigured) {
            return NextResponse.json({
                error: "Azure RAG configuration missing — set AZURE_SEARCH_* and AZURE_OPENAI_* env vars.",
            }, { status: 503 });
        }

        // Customer-scoped federated retrieval (Kunden-Hub)
        const indicesToQuery = await resolveCustomerIndices(customerSlug);
        if (typeof customerSlug === "string" && customerSlug.length > 0) {
            if (indicesToQuery) {
                console.log(`[Chat] Customer-scoped query for slug='${customerSlug}' → indices=[${indicesToQuery.join(", ")}]`);
            } else {
                console.warn(`[Chat] customerSlug='${customerSlug}' not resolvable, falling back to default federated retrieval.`);
            }
        }

        // ---------------------------------------------------------
        // RAG FLOW (Azure Foundry)
        // ---------------------------------------------------------
        const lastUserMessage = messages[messages.length - 1].content;
        const interactionId = uuidv4();

        await checkQuota(); // Throws if over limit

        const { openai, chatClient, searchClient } = buildRagClients();

        // Build an SSE-style sink on top of a ReadableStream controller. Sources
        // resolve via a Promise so the POST handler can wait until handleRagFlow
        // calls sink.setSources() before building the NextResponse headers.
        const encoder = new TextEncoder();
        let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
        const bodyStream = new ReadableStream<Uint8Array>({
            start(controller) { streamController = controller; },
        });

        let resolveSources: (s: StructuredSource[]) => void;
        const sourcesPromise = new Promise<StructuredSource[]>((res) => { resolveSources = res; });

        let sourcesResolved = false;
        const sseSink: TextSink = {
            write: (chunk) => {
                streamController?.enqueue(encoder.encode(chunk));
            },
            done: () => {
                if (!sourcesResolved) {
                    sourcesResolved = true;
                    resolveSources([]);
                }
                streamController?.close();
            },
            setSources: (s) => {
                if (!sourcesResolved) {
                    sourcesResolved = true;
                    resolveSources(s);
                }
            },
        };

        // Kick off the RAG flow without awaiting it. The sink drives both the
        // body stream and source resolution. We only await the sources so we
        // can set the X-Sources header before returning the response.
        const ragPromise = handleRagFlow(
            messages, deepResearch, sourceFilter, thinkingLevel,
            openai, chatClient, searchClient,
            interactionId, lastUserMessage, indicesToQuery, sseSink,
        ).catch((err) => {
            console.error("[Chat] handleRagFlow error", err);
            try { streamController?.error(err); } catch { /* ignore */ }
            if (!sourcesResolved) {
                sourcesResolved = true;
                resolveSources([]);
            }
        });
        void ragPromise;

        const structuredSources = await sourcesPromise;
        const sourcesHeader = Buffer.from(JSON.stringify(structuredSources), "utf-8").toString("base64");

        return new NextResponse(bodyStream, {
            headers: {
                "Content-Type": "text/plain; charset=utf-8",
                "X-Interaction-ID": interactionId,
                "X-Sources": sourcesHeader,
            },
        });
    } catch (error: any) {
        console.error("Chat error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
