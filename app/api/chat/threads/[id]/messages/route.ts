import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    getThread,
    listMessages,
    listSources,
    appendMessage,
    touchThread,
    updateThread,
    listThreadMcpServers,
} from "@/shared/lib/db/chat-client";
import {
    buildChatMcpContext,
    assembleNexusTools,
    assembleSourceTools,
    assembleFileContext,
} from "@/features/chat/lib/tool-assembly";
import { connectChatMcp } from "@/features/chat/lib/external-mcp";
import type { ConnectedMcp } from "@/features/swarm/lib/mcp-bridge";
import { getAttachmentBuffer } from "@/shared/lib/azure/blob-attachments";
import { getVercelAIModel, generateCompletion } from "@/shared/lib/ai/ai-service";
import { DEFAULT_CHAT_MODEL, DEFAULT_INTENT_MODEL } from "@/shared/config/defaults";
import { streamText, stepCountIs, type ToolSet } from "ai";

export const runtime = "nodejs";
export const maxDuration = 120;

async function gate(): Promise<{ id: number; email: string; role: string } | { error: NextResponse }> {
    const denied = await requireTileAccess("chat");
    if (denied) return { error: denied };
    const session = await auth();
    if (!session?.user?.email) {
        return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    }
    const user = await getUserByEmail(session.user.email);
    if (!user) {
        return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    }
    return { id: user.id, email: user.email, role: user.role };
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { id } = await ctx.params;
    const u = await gate();
    if ("error" in u) return u.error;
    const thread = await getThread(u.id, id);
    if (!thread) return NextResponse.json({ error: "not_found" }, { status: 404 });
    const messages = await listMessages(u.id, id);
    return NextResponse.json({ messages });
}

function buildSystemPrompt(sources: { source_type: string; label: string }[]): string {
    const lines = [
        "Du bist der RSM-Solution-Nexus-Assistent. Antworte auf Deutsch (außer der User schreibt auf Englisch), sachlich und präzise. Nutze die verfügbaren Tools, wenn sie helfen können.",
        "Wenn Tools dir Quellen-Citations liefern, gib sie in deiner Antwort wieder.",
    ];
    if (sources.length > 0) {
        lines.push("\nAktive Quellen für diesen Thread:");
        for (const s of sources) {
            if (s.source_type === "customer") lines.push(`- Kundenwissen: ${s.label} — nutze das passende search_customer_*-Tool (Milestone 4) oder mcp_ask.`);
            else if (s.source_type === "repo") lines.push(`- Code-Repo: ${s.label} — nutze die Code-Tools list-files, read-file, search-code, find-symbol mit dem passenden repoKey.`);
            else if (s.source_type === "file") lines.push(`- Anhang: ${s.label} (Inhalt im Kontext-Block angefügt).`);
        }
    }
    return lines.join("\n");
}

interface PersistedTextPart { type: "text"; text: string }
interface PersistedToolCallPart { type: "tool-call"; toolName: string; toolCallId: string; args: unknown; result?: unknown; isError?: boolean }
type PersistedPart = PersistedTextPart | PersistedToolCallPart;

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { id: threadId } = await ctx.params;
    const u = await gate();
    if ("error" in u) return u.error;

    const thread = await getThread(u.id, threadId);
    if (!thread) return NextResponse.json({ error: "not_found" }, { status: 404 });

    const body = (await req.json().catch(() => ({}))) as { text?: string };
    const text = (body.text ?? "").toString().trim();
    if (!text) return NextResponse.json({ error: "empty_text" }, { status: 400 });

    // Persist user message
    await appendMessage(threadId, "user", { type: "text", text });

    // Load context
    const [history, sources] = await Promise.all([
        listMessages(u.id, threadId),
        listSources(u.id, threadId),
    ]);

    const mcpCtx = await buildChatMcpContext({ userId: u.id, userEmail: u.email, role: u.role });
    const externalServers = await listThreadMcpServers(u.id, threadId);
    const [nexusTools, sourceTools, fileCtx, externalHandles] = await Promise.all([
        Promise.resolve(assembleNexusTools(mcpCtx)),
        Promise.resolve(assembleSourceTools(mcpCtx, sources)),
        assembleFileContext(u.id, sources),
        Promise.all(externalServers.map(connectChatMcp)).then((arr) =>
            arr.filter((h): h is ConnectedMcp => h !== null),
        ),
    ]);
    const externalTools: ToolSet = externalHandles.reduce<ToolSet>(
        (acc, h) => Object.assign(acc, h.tools),
        {},
    );
    const tools: ToolSet = { ...nexusTools, ...sourceTools, ...externalTools };
    const externalToolSummary = externalHandles.map((h) => ({
        key: h.connection.name,
        toolNames: Object.keys(h.tools),
    }));

    // Build AI-SDK messages from history (assistant `parts` are JSON — flatten to plain text for now)
    type AiMsg = { role: "user" | "assistant"; content: any };
    const aiMessages: AiMsg[] = [];
    for (const m of history) {
        if (m.role === "tool") continue;
        const c = m.content as any;
        let content = "";
        if (typeof c === "string") content = c;
        else if (c?.text) content = String(c.text);
        else if (Array.isArray(c?.parts)) {
            for (const p of c.parts) {
                if (p?.type === "text" && p.text) content += p.text;
            }
        }
        if (m.role === "user" || m.role === "assistant") aiMessages.push({ role: m.role, content });
    }

    // If there are attached images, attach them to the most recent user message
    // (which is the message we just persisted). We fetch the blob bytes server-side
    // since the model needs base64/binary, not a private blob URL.
    if (fileCtx.images.length > 0 && aiMessages.length > 0) {
        const lastUserIdx = (() => {
            for (let i = aiMessages.length - 1; i >= 0; i--) if (aiMessages[i].role === "user") return i;
            return -1;
        })();
        if (lastUserIdx >= 0) {
            const original = aiMessages[lastUserIdx];
            const parts: any[] = [{ type: "text", text: typeof original.content === "string" ? original.content : "" }];
            for (const img of fileCtx.images) {
                try {
                    const buf = await getAttachmentBuffer(img.blob_url);
                    parts.push({ type: "image", image: buf, mediaType: img.mime });
                } catch (err) {
                    console.warn("[chat] image fetch failed, skipping", img.filename, err);
                }
            }
            aiMessages[lastUserIdx] = { role: "user", content: parts };
        }
    }

    const baseSystem = buildSystemPrompt(sources);
    const mcpSummary = externalToolSummary.length > 0
        ? `\nFolgende externen MCP-Server sind in diesem Thread aktiv (Tool-Präfix in Klammern):\n${externalToolSummary.map((s) => `- ${s.key}.* (${s.toolNames.length} Tools)`).join("\n")}`
        : "";
    const systemPrompt = `${baseSystem}${fileCtx.systemAppend ? "\n" + fileCtx.systemAppend : ""}${mcpSummary}`;
    const modelId = thread.model || DEFAULT_CHAT_MODEL;
    const aiModel = getVercelAIModel(modelId);

    const result = await streamText({
        model: aiModel as Parameters<typeof streamText>[0]["model"],
        system: systemPrompt,
        messages: aiMessages as NonNullable<Parameters<typeof streamText>[0]["messages"]>,
        tools,
        stopWhen: stepCountIs(15),
    });

    const isFirstAssistantMsg = aiMessages.filter((m) => m.role === "assistant").length === 0;
    const encoder = new TextEncoder();

    const closeExternalHandles = async () => {
        await Promise.all(externalHandles.map((h) => h.close().catch(() => {})));
    };

    const stream = new ReadableStream({
        async start(controller) {
            let fullText = "";
            try {
                for await (const chunk of result.textStream) {
                    fullText += chunk;
                    controller.enqueue(encoder.encode(chunk));
                }
                controller.close();
            } catch (err) {
                console.error("[chat] stream error", err);
                controller.error(err);
                await closeExternalHandles();
                return;
            }

            // After streaming completes, collect tool calls/results from result.steps
            const parts: PersistedPart[] = [];
            if (fullText) parts.push({ type: "text", text: fullText });
            try {
                const steps = await result.steps;
                if (Array.isArray(steps)) {
                    for (const step of steps) {
                        const stepAny = step as any;
                        const calls: any[] = stepAny.toolCalls || [];
                        const results: any[] = stepAny.toolResults || [];
                        for (const c of calls) {
                            const matchingResult = results.find((r: any) => r.toolCallId === c.toolCallId);
                            parts.push({
                                type: "tool-call",
                                toolName: c.toolName,
                                toolCallId: c.toolCallId,
                                args: c.args ?? c.input,
                                result: matchingResult?.output ?? matchingResult?.result,
                                isError: matchingResult?.isError === true,
                            });
                        }
                    }
                }
            } catch (err) {
                console.warn("[chat] failed to collect tool steps for persistence", err);
            }

            try {
                await appendMessage(threadId, "assistant", { parts });
                await touchThread(threadId);
            } catch (err) {
                console.error("[chat] failed to persist assistant message", err);
            }

            await closeExternalHandles();

            // Fire-and-forget auto-title generation on first assistant message
            if (isFirstAssistantMsg && !thread.title) {
                (async () => {
                    try {
                        const titlePrompt = `Generiere einen prägnanten Titel (3-5 Wörter, kein Punkt am Ende) für diesen Chat. Antworte nur mit dem Titel, ohne Anführungszeichen.\n\nUser: ${text}\n\nAssistent: ${fullText.slice(0, 500)}`;
                        const title = await generateCompletion(
                            DEFAULT_INTENT_MODEL,
                            [{ role: "user", content: titlePrompt }],
                        );
                        const clean = (title || "").trim().replace(/^["']|["']$/g, "").slice(0, 200);
                        if (clean) await updateThread(u.id, threadId, { title: clean });
                    } catch {
                        // nice-to-have
                    }
                })();
            }
        },
    });

    return new Response(stream, {
        headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
        },
    });
}
