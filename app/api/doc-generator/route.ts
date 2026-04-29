import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { generateCompletion } from "@/shared/lib/ai/ai-service";
import { resolveTileAiConfig } from "@/shared/lib/ai/tile-ai-config";
import { TileAiDisabledError, handleTileAiError } from "@/shared/lib/ai/errors";
import { getBRDSystemPrompt, getSVDSystemPrompt } from "@/features/doc-generator/lib/prompts";
import type { DocGeneratorRequest } from "@/features/doc-generator/lib/types";
import { loadCustomerAccess } from "@/shared/lib/auth/customer-access";
import { buildKnowledgeRagBlock } from "@/shared/lib/rag/knowledge-source-rag";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { getTranscriptById } from "@/shared/lib/db/transcripts-client";

/**
 * POST /api/doc-generator
 *
 * Generates BRD or SVD documents using AI.
 * Accepts work items, free-text context, an optional template,
 * and an optional knowledgeSelection for RAG-augmented generation.
 */
export async function POST(request: NextRequest) {
    const denied = await requireTileAccess("doc-generator");
    if (denied) return denied;

    try {
        const body = (await request.json()) as DocGeneratorRequest;
        const {
            documentType,
            model,
            workItems,
            context,
            projectName,
            template,
            knowledgeSelection,
            searchHint,
            topK,
        } = body;

        if (!documentType || !["brd", "svd"].includes(documentType)) {
            return NextResponse.json(
                { success: false, error: "documentType must be 'brd' or 'svd'" },
                { status: 400 }
            );
        }

        // Tile-AI: admin's DB-set choices override per-call values; otherwise
        // fall back to the user-picked model from the request.
        const tileCfg = await resolveTileAiConfig("doc-generator");
        if (!tileCfg.enabled) throw new TileAiDisabledError("doc-generator");
        const effectiveModel = tileCfg.modelIsExplicit ? tileCfg.model : (model ?? tileCfg.model);

        // Build system prompt
        const tileDefaultPrompt = documentType === "brd"
            ? getBRDSystemPrompt()
            : getSVDSystemPrompt();
        const systemPrompt = tileCfg.systemPrompt ?? tileDefaultPrompt;

        // Build user message from work items + context
        let userMessage = "";

        if (projectName) {
            userMessage += `## Projekt: ${projectName}\n\n`;
        }

        if (workItems && workItems.length > 0) {
            userMessage += "## Azure DevOps Work Items\n\n";
            for (const wi of workItems) {
                userMessage += `### ${wi.fields?.["System.WorkItemType"] || "Work Item"} #${wi.id}: ${wi.fields?.["System.Title"] || "Ohne Titel"}\n`;
                userMessage += `- **Status:** ${wi.fields?.["System.State"] || "Unbekannt"}\n`;
                if (wi.fields?.["System.AssignedTo"]?.displayName) {
                    userMessage += `- **Zugewiesen an:** ${wi.fields["System.AssignedTo"].displayName}\n`;
                }
                if (wi.fields?.["System.IterationPath"]) {
                    userMessage += `- **Iteration:** ${wi.fields["System.IterationPath"]}\n`;
                }
                if (wi.fields?.["System.AreaPath"]) {
                    userMessage += `- **Area:** ${wi.fields["System.AreaPath"]}\n`;
                }
                if (wi.fields?.["System.Tags"]) {
                    userMessage += `- **Tags:** ${wi.fields["System.Tags"]}\n`;
                }
                if (wi.fields?.["System.Description"]) {
                    userMessage += `- **Beschreibung:**\n${wi.fields["System.Description"]}\n`;
                }
                userMessage += "\n";
            }
        }

        if (context) {
            userMessage += `## Zusätzlicher Kontext\n\n${context}\n\n`;
        }

        if (template) {
            userMessage += `## Vorlage / Template-Vorgabe\n\nBitte verwende folgende Vorlage als Grundstruktur und fülle sie mit den oben genannten Informationen:\n\n${template}\n\n`;
        }

        // ── Knowledge-Source RAG injection ──────────────────────────────────
        let usedSources: Awaited<ReturnType<typeof buildKnowledgeRagBlock>>["usedSources"] = [];
        const totalSelected =
            (knowledgeSelection?.customerHubs.length ?? 0) +
            (knowledgeSelection?.sharedHubs.length ?? 0) +
            (knowledgeSelection?.transcriptIds.length ?? 0) +
            (knowledgeSelection?.inlineFiles.length ?? 0);

        if (knowledgeSelection && totalSelected > 0) {
            const access = await loadCustomerAccess();
            if (!access.ok) return access.response;

            // Pre-flight permission check on every picked customerHub.
            // Doing this here (instead of relying on buildKnowledgeRagBlock to
            // throw) ensures permission errors surface cleanly as 403 even if
            // the resolver later changes shape or the slug doesn't exist in DB.
            // Shared hubs and transcripts have their own permission paths inside
            // the resolver and don't need this pre-check.
            if (!access.ctx.isAdmin && access.ctx.allowed !== "*") {
                const allowed = access.ctx.allowed as string[];
                for (const slug of knowledgeSelection.customerHubs) {
                    if (!allowed.includes(slug)) {
                        return NextResponse.json(
                            { success: false, error: `Access denied to customer hub '${slug}'` },
                            { status: 403 },
                        );
                    }
                }
            }

            const queryParts: string[] = [];
            if (projectName) queryParts.push(projectName);
            if (workItems) {
                workItems.slice(0, 5).forEach((wi) => {
                    const title = wi.fields?.["System.Title"];
                    if (title) queryParts.push(String(title));
                });
            }
            if (context) queryParts.push(context.slice(0, 500));
            if (searchHint) queryParts.push(searchHint);

            // Without other context, derive the query from picked source labels.
            // Otherwise the embedding falls back to the literal docType ("brd document"),
            // which barely matches any customer/transcript content via vector similarity
            // → 0 hits → empty usedSources → UI hides the citation panel.
            if (queryParts.length === 0) {
                for (const slug of [...knowledgeSelection.customerHubs, ...knowledgeSelection.sharedHubs]) {
                    const c = await getCustomerBySlug(slug);
                    if (c?.name) queryParts.push(c.name);
                }
                for (const id of knowledgeSelection.transcriptIds) {
                    const t = await getTranscriptById(id);
                    if (t?.title) queryParts.push(t.title);
                }
                for (const f of knowledgeSelection.inlineFiles) {
                    queryParts.push(f.name);
                }
            }
            const ragQuery = queryParts.join(" | ").slice(0, 500) || `${documentType} document`;

            try {
                const rag = await buildKnowledgeRagBlock({
                    selection: knowledgeSelection,
                    query: ragQuery,
                    topK,
                    accessCtx: access.ctx,
                });
                if (rag.promptBlock) userMessage += `\n${rag.promptBlock}\n`;
                usedSources = rag.usedSources;
            } catch (e: unknown) {
                const message = e instanceof Error ? e.message : "RAG failed";
                // Permission errors must surface (user picked a hub they can't see).
                if (message.startsWith("Access denied")) {
                    return NextResponse.json({ success: false, error: message }, { status: 403 });
                }
                // Everything else (Azure Search 404 on never-provisioned customer
                // index, SDK timeout, embedding hiccup) is best-effort: log and
                // continue without RAG context. The UI shows the empty-state from
                // PR #214 instead of crashing the whole generation with a 502.
                console.warn(`[doc-generator] RAG failed (continuing without knowledge): ${message}`);
            }
        }

        if (!userMessage.trim()) {
            userMessage = documentType === "brd"
                ? "Erstelle ein allgemeines BRD-Template für eine Business Central Anpassung. Fülle die Struktur mit Platzhaltern und Beispieldaten."
                : "Erstelle ein allgemeines SVD-Template für eine Business Central Lösung. Fülle die Struktur mit Platzhaltern und Beispielen.";
        }

        userMessage += `\n\nErstelle nun das vollständige ${documentType === "brd" ? "Business Requirements Document (BRD)" : "Solution Verification Document (SVD)"}.`;

        const messages = [{ role: "user" as const, content: userMessage }];

        let completion: string;
        try {
            completion = await generateCompletion(
                effectiveModel,
                messages,
                systemPrompt,
                'text',
                tileCfg.temperature,
            );
        } catch (e: unknown) {
            // Surface LLM-call failures as a clean 500 with JSON body instead of
            // letting them bubble up to the App Service / Front Door layer where
            // they'd land as a 502 with empty body and crash the client's response.json().
            const message = e instanceof Error ? e.message : "LLM call failed";
            console.error("[doc-generator] generateCompletion threw:", e);
            return NextResponse.json({ success: false, error: `LLM call failed: ${message}` }, { status: 500 });
        }

        return NextResponse.json({
            success: true,
            document: completion,
            documentType,
            projectName: projectName || "Unbenanntes Projekt",
            usedSources,
        });
    } catch (error: unknown) {
        const tileAiResponse = handleTileAiError(error);
        if (tileAiResponse) return tileAiResponse;
        console.error("Doc Generator Error:", error);
        const message = error instanceof Error ? error.message : "Failed to generate document";
        return NextResponse.json(
            { success: false, error: message },
            { status: 500 }
        );
    }
}
