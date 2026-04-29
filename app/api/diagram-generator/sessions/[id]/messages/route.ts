import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    getSessionById,
    listMessagesForSession,
    insertMessage,
    updateSession,
} from "@/shared/lib/db/diagram-generator-client";
import {
    extractMermaidBlock,
    detectDiagramType,
} from "@/features/diagram-generator/lib/parse-mermaid";
import {
    getDiagramSystemPrompt,
    TITLE_GENERATION_PROMPT,
} from "@/features/diagram-generator/lib/prompts";
import { generateCompletion, getVercelAIModel } from "@/shared/lib/ai/ai-service";
import { resolveTileAiConfig } from "@/shared/lib/ai/tile-ai-config";
import { TileAiDisabledError } from "@/shared/lib/ai/errors";
import { DEFAULT_CHAT_MODEL } from "@/shared/config/defaults";
import { LEGACY_MODEL_ID } from "@/shared/config/models";
import { msLearnTools } from "@/features/diagram-generator/lib/ms-learn-tool";
import { streamText, stepCountIs } from "ai";

async function resolveUser(): Promise<{ id: number } | { error: NextResponse }> {
    const denied = await requireTileAccess("diagram-generator");
    if (denied) return { error: denied };
    const session = await auth();
    if (!session?.user?.email) {
        return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    }
    const user = await getUserByEmail(session.user.email);
    if (!user) {
        return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    }
    return { id: user.id };
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUser();
    if ("error" in u) return u.error;

    const { id } = await ctx.params;
    const session = await getSessionById(id, u.id);
    if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const messages = await listMessagesForSession(id);
    return NextResponse.json({ messages });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUser();
    if ("error" in u) return u.error;

    const { id } = await ctx.params;
    const session = await getSessionById(id, u.id);
    if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (session.user_id !== u.id) {
        return NextResponse.json(
            { error: "Diese Session ist geteilt (read-only). Klone sie als neue Session um zu chatten." },
            { status: 403 },
        );
    }

    const body = (await req.json().catch(() => ({}))) as {
        content?: string;
        model?: string;
        typeHint?: string;
        useMsLearn?: boolean;
    };
    const userContent = (body.content ?? "").trim();
    if (!userContent) {
        return NextResponse.json({ error: "content is required" }, { status: 400 });
    }
    // Legacy "azure-openai" values still live in old DB rows and stale Zustand
    // snapshots from before the Foundry consolidation (PR #143). They map to
    // a deployment that no longer exists, which makes streamText 404 silently
    // (request returns 200 + empty stream because errors fire inside the
    // ReadableStream). Normalize anything not explicitly chosen down to the
    // current default deployment.
    const requested = body.model?.trim() || session.model || "";
    const sessionModel = requested && requested !== LEGACY_MODEL_ID ? requested : DEFAULT_CHAT_MODEL;

    // Tile-AI overrides take precedence — admin's choice for this tile wins
    // over per-session and per-request models if set.
    const tileCfg = await resolveTileAiConfig("diagram-generator");
    if (!tileCfg.enabled) {
        return NextResponse.json(
            { error: new TileAiDisabledError("diagram-generator").message },
            { status: 423 },
        );
    }
    const model = tileCfg.modelIsExplicit ? tileCfg.model : sessionModel;
    const useMsLearn = body.useMsLearn === true;

    // 1. Save user message immediately
    await insertMessage(id, "user", userContent, null);

    // 2. Load history (includes the just-inserted user message)
    const history = await listMessagesForSession(id);
    const isFirstUserMessage = history.filter((m) => m.role === "user").length === 1;

    const msLearnHint = useMsLearn
        ? "\n\nDu hast Zugriff auf zwei Tools für Microsoft-Learn-Dokumentation: `searchMicrosoftLearn(query, scope?)` und `fetchMicrosoftLearn(url)`. Wenn der User einen Microsoft-Produkt-Prozess beschreibt (Business Central, Dynamics 365, Azure, Power Platform, Visio, Office): rufe ZUERST `searchMicrosoftLearn` mit gut gewählten englischen Stichworten auf, lese ggf. einen Treffer mit `fetchMicrosoftLearn` nach, und nutze die offiziellen Begriffe/Schritte für das Diagramm. Begründe in der Prosa kurz woher die Schritte kommen."
        : "";

    // Tile-AI: admin's prompt fully replaces the per-session prompt assembly when set
    const systemPrompt = tileCfg.systemPrompt
        ?? (getDiagramSystemPrompt(session.current_code, body.typeHint) + msLearnHint);

    const chatMessages = history.map((m) => ({ role: m.role, content: m.content }));

    // 3. Stream response
    const aiModel = getVercelAIModel(model);
    const result = await streamText({
        model: aiModel as Parameters<typeof streamText>[0]["model"],
        system: systemPrompt,
        messages: chatMessages as NonNullable<Parameters<typeof streamText>[0]["messages"]>,
        tools: useMsLearn ? msLearnTools : undefined,
        stopWhen: useMsLearn ? stepCountIs(6) : undefined,
        ...(typeof tileCfg.temperature === "number" ? { temperature: tileCfg.temperature } : {}),
    });

    // 4. Wrap stream so we can persist after completion
    const encoder = new TextEncoder();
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
                controller.error(err);
                return;
            }

            // Persist assistant message + update session
            const mermaidCode = extractMermaidBlock(fullText);
            await insertMessage(id, "assistant", fullText, mermaidCode);

            const patch: Parameters<typeof updateSession>[2] = { model };
            if (mermaidCode) {
                patch.current_code = mermaidCode;
                patch.diagram_type = detectDiagramType(mermaidCode);
            }
            await updateSession(id, u.id, patch);

            // 5. Async title generation on first user message (fire-and-forget)
            if (isFirstUserMessage) {
                (async () => {
                    try {
                        const title = await generateCompletion(
                            model,
                            [{ role: "user", content: `${TITLE_GENERATION_PROMPT}\n\n${userContent}` }],
                        );
                        const clean = title.trim().replace(/^["']|["']$/g, "").slice(0, 60);
                        if (clean) await updateSession(id, u.id, { title: clean });
                    } catch {
                        // ignore — title is nice-to-have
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
