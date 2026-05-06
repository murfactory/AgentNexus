import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    getDesignerSession,
    listDesignerMessages,
    insertDesignerMessage,
    updateDesignerSession,
} from "@/shared/lib/db/devops-test-designer-client";
import { DESIGNER_SYSTEM_PROMPT, TITLE_GENERATION_PROMPT } from "@/features/devops/lib/designer-prompts";
import { extractTestCasesBlock, parsePartialTestCases } from "@/features/devops/lib/designer-output-parser";
import { generateCompletion, getVercelAIModel } from "@/shared/lib/ai/ai-service";
import { resolveTileAiConfig } from "@/shared/lib/ai/tile-ai-config";
import { tileAiDisabledResponse } from "@/shared/lib/ai/errors";
import { DEFAULT_CHAT_MODEL } from "@/shared/config/defaults";
import { LEGACY_MODEL_ID } from "@/shared/config/models";
import { msLearnTools } from "@/features/diagram-generator/lib/ms-learn-tool";
import { streamText, stepCountIs } from "ai";

export const runtime = "nodejs";
export const maxDuration = 600;

async function resolveUser() {
    const denied = await requireTileAccess("devops");
    if (denied) return { error: denied };
    const session = await auth();
    if (!session?.user?.email) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    const user = await getUserByEmail(session.user.email);
    if (!user) return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    return { id: user.id };
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUser();
    if ("error" in u) return u.error;
    const { id } = await ctx.params;
    const session = await getDesignerSession(id, u.id);
    if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const messages = await listDesignerMessages(id);
    return NextResponse.json({ messages });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUser();
    if ("error" in u) return u.error;
    const { id } = await ctx.params;
    const session = await getDesignerSession(id, u.id);
    if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const body = (await req.json().catch(() => ({}))) as {
        content?: string;
        model?: string;
        useMsLearn?: boolean;
    };
    const userContent = (body.content ?? "").trim();
    if (!userContent) return NextResponse.json({ error: "content is required" }, { status: 400 });

    const requested = body.model?.trim() || session.model || "";
    const sessionModel = requested && requested !== LEGACY_MODEL_ID ? requested : DEFAULT_CHAT_MODEL;

    const tileCfg = await resolveTileAiConfig("devops");
    if (!tileCfg.enabled) return tileAiDisabledResponse("devops");
    const model = tileCfg.modelIsExplicit ? tileCfg.model : sessionModel;
    const useMsLearn = body.useMsLearn === true;

    await insertDesignerMessage(id, "user", userContent, null);
    const history = await listDesignerMessages(id);
    const isFirstUserMessage = history.filter((m) => m.role === "user").length === 1;

    const msLearnHint = useMsLearn
        ? "\n\nMS-Learn-Tools sind aktiv. Bei Microsoft-Produkten (BC, D365, Azure, Power Platform): rufe ZUERST `searchMicrosoftLearn` auf, lese ggf. mit `fetchMicrosoftLearn` einen Treffer nach, und nutze die offiziellen Begriffe."
        : "";

    const systemPrompt = tileCfg.systemPrompt ?? (DESIGNER_SYSTEM_PROMPT + msLearnHint);
    const chatMessages = history.map((m) => ({ role: m.role, content: m.content }));

    const aiModel = getVercelAIModel(model);
    const result = await streamText({
        model: aiModel as Parameters<typeof streamText>[0]["model"],
        system: systemPrompt,
        messages: chatMessages as NonNullable<Parameters<typeof streamText>[0]["messages"]>,
        tools: useMsLearn ? msLearnTools : undefined,
        stopWhen: useMsLearn ? stepCountIs(6) : undefined,
        ...(typeof tileCfg.temperature === "number" ? { temperature: tileCfg.temperature } : {}),
    });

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

            const block = extractTestCasesBlock(fullText);
            const parsedTcs = block ? parsePartialTestCases(block) : [];
            const parsedJson = parsedTcs.length > 0 ? JSON.stringify(parsedTcs) : null;
            await insertDesignerMessage(id, "assistant", fullText, parsedJson);
            await updateDesignerSession(id, u.id, { model });

            if (isFirstUserMessage) {
                (async () => {
                    try {
                        const title = await generateCompletion(
                            model,
                            [{ role: "user", content: `${TITLE_GENERATION_PROMPT}\n\n${userContent}` }],
                        );
                        const clean = title.trim().replace(/^["']|["']$/g, "").slice(0, 60);
                        if (clean) await updateDesignerSession(id, u.id, { title: clean });
                    } catch { /* ignore */ }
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
