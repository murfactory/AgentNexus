// shared/lib/mcp/handlers/diagram-generator/create.ts
//
// Handler for diagram_generator_create.
//
// DB schema (verified from features/diagram-generator/lib/types.ts +
//            shared/lib/db/diagram-generator-client.ts):
//   DiagramSessions: id UNIQUEIDENTIFIER PK, user_id INT, title NVARCHAR,
//                    diagram_type NVARCHAR(32), current_code NVARCHAR(MAX),
//                    model NVARCHAR, is_public BIT, folder_id UNIQUEIDENTIFIER,
//                    created_at DATETIME, updated_at DATETIME
//   DiagramMessages: id UNIQUEIDENTIFIER PK, session_id UNIQUEIDENTIFIER FK,
//                    role NVARCHAR, content NVARCHAR(MAX),
//                    mermaid_code NVARCHAR(MAX) NULL, created_at DATETIME
//
// No RLS on DiagramSessions — bare getPool(); access scoped by user_id.
//
// Strategy: create a session for the caller, send one non-streaming chat turn
// to get a Mermaid block, persist the result, return {sessionId, mermaid}.
// This mirrors what the messages route does but without streaming.

import { z } from "zod";
import {
  createSession,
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
import {
  generateCompletion,
  getVercelAIModel,
} from "@/shared/lib/ai/ai-service";
import { resolveTileAiConfig } from "@/shared/lib/ai/tile-ai-config";
import { McpError } from "@/shared/lib/mcp/scope/errors";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { generateText } from "ai";

const InputSchema = z.object({
  description: z.string().min(1).max(2000),
  type: z
    .enum(["flowchart", "sequence", "class", "state", "er", "gantt", "pie", "journey", "mindmap"])
    .default("flowchart"),
});

export async function createDiagram(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);

  // Resolve tile AI config (respects admin overrides for model / system prompt)
  const tileCfg = await resolveTileAiConfig("diagram-generator");
  if (!tileCfg.enabled) {
    throw new McpError("tile_forbidden", "Diagram Generator AI is currently disabled.");
  }

  const model = tileCfg.model;
  const systemPrompt =
    tileCfg.systemPrompt ??
    getDiagramSystemPrompt("", input.type);

  // 1. Create a new session owned by this user
  const session = await createSession(ctx.userId, "MCP Diagram", model);

  // 2. Save user message
  await insertMessage(session.id, "user", input.description, null);

  // 3. Non-streaming generation
  const aiModel = getVercelAIModel(model);
  let assistantText: string;
  try {
    const result = await generateText({
      model: aiModel as Parameters<typeof generateText>[0]["model"],
      system: systemPrompt,
      messages: [{ role: "user", content: input.description }],
      ...(typeof tileCfg.temperature === "number" ? { temperature: tileCfg.temperature } : {}),
    });
    assistantText = result.text;
  } catch (e) {
    throw new McpError(
      "generation_failed",
      `Diagram generation failed: ${e instanceof Error ? e.message : String(e)}`,
    );
  }

  // 4. Extract mermaid block
  const mermaidCode = extractMermaidBlock(assistantText);
  if (!mermaidCode) {
    throw new McpError(
      "generation_failed",
      "AI did not return a valid Mermaid code block. Try rephrasing the description.",
    );
  }

  // 5. Persist assistant message + update session
  await insertMessage(session.id, "assistant", assistantText, mermaidCode);
  const detectedType = detectDiagramType(mermaidCode);
  const updated = await updateSession(session.id, ctx.userId, {
    current_code: mermaidCode,
    diagram_type: detectedType,
    model,
  });

  // 6. Async title generation (fire-and-forget — nice to have)
  (async () => {
    try {
      const title = await generateCompletion(
        model,
        [{ role: "user", content: `${TITLE_GENERATION_PROMPT}\n\n${input.description}` }],
      );
      const clean = title.trim().replace(/^["']|["']$/g, "").slice(0, 60);
      if (clean) await updateSession(session.id, ctx.userId, { title: clean });
    } catch {
      // ignore — title is nice-to-have
    }
  })();

  return {
    sessionId: session.id,
    diagramType: updated?.diagram_type ?? detectedType,
    mermaid: mermaidCode,
    assistantMessage: assistantText,
  };
}
