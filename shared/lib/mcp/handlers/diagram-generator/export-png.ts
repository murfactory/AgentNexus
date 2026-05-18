// shared/lib/mcp/handlers/diagram-generator/export-png.ts
//
// Handler for diagram_generator_export_png.
//
// Accepts either:
//   { mermaid: string }            — render this Mermaid code directly
//   { sessionId: string (UUID) }   — look up current_code from DiagramSessions
//
// Rendering is delegated to Kroki (kroki.io or self-hosted KROKI_URL env var),
// same strategy as app/api/diagram-generator/render-png/route.ts.
//
// The handler returns a data-URI (data:image/png;base64,...) because MCP
// callers cannot receive raw binary. Callers wanting a URL should store the
// data-URI client-side or POST it to a blob-storage endpoint separately.
//
// No RLS on DiagramSessions — access scoped by user_id filter.

import { z } from "zod";
import {
  rsmThemeVariables,
  rsmThemeCss,
  RSM_FONT_FAMILY,
  type RsmPaletteMode,
} from "@/features/diagram-generator/lib/rsm-palette";
import { getSessionById } from "@/shared/lib/db/diagram-generator-client";
import { McpError } from "@/shared/lib/mcp/scope/errors";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

const InputSchema = z.union([
  z.object({ mermaid: z.string().min(1) }),
  z.object({ sessionId: z.string().uuid() }),
]);

type Bg = "light" | "dark" | "transparent";

function wrapWithTheme(code: string, bg: Bg): string {
  // Skip if the user already declared front-matter
  if (/^\s*---\s*\n/.test(code)) {
    return code;
  }

  const mode: RsmPaletteMode = bg;
  const themeVars = rsmThemeVariables(mode);
  const themeVarBlock = Object.entries(themeVars)
    .map(([k, v]) => `    ${k}: '${v}'`)
    .join("\n");

  const themeCss = rsmThemeCss(mode).replace(/'/g, "''");

  return `---
config:
  theme: base
  themeCSS: '${themeCss}'
  themeVariables:
${themeVarBlock}
    fontFamily: "${RSM_FONT_FAMILY.replace(/"/g, '\\"')}"
    fontSize: '16px'
  flowchart:
    useMaxWidth: false
    htmlLabels: true
    padding: 14
    nodeSpacing: 50
    rankSpacing: 60
  sequence:
    useMaxWidth: false
    actorMargin: 60
---
${code}`;
}

export async function exportPng(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);

  let mermaidCode: string;

  if ("sessionId" in input) {
    // Resolve mermaid code from the session (owner or public access)
    const session = await getSessionById(input.sessionId, ctx.userId);
    if (!session) {
      throw new McpError(
        "not_found",
        `Diagram session '${input.sessionId}' not found or access denied.`,
      );
    }
    mermaidCode = session.current_code;
    if (!mermaidCode) {
      throw new McpError(
        "not_found",
        `Session '${input.sessionId}' has no diagram code yet.`,
      );
    }
  } else {
    mermaidCode = input.mermaid;
  }

  const bg: Bg = "light";
  const themed = wrapWithTheme(mermaidCode, bg);

  const krokiUrl = process.env.KROKI_URL ?? "https://kroki.io";

  let pngBuffer: ArrayBuffer;
  try {
    const krokiRes = await fetch(`${krokiUrl}/mermaid/png`, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=utf-8",
        Accept: "image/png",
      },
      body: themed,
      signal: AbortSignal.timeout(45_000),
    });

    if (!krokiRes.ok) {
      const errText = await krokiRes.text().catch(() => "");
      throw new McpError(
        "generation_failed",
        `Kroki render failed (${krokiRes.status}): ${errText.slice(0, 400) || "(empty body)"}`,
      );
    }

    pngBuffer = await krokiRes.arrayBuffer();
  } catch (e) {
    if (e instanceof McpError) throw e;
    throw new McpError(
      "generation_failed",
      `PNG export failed: ${e instanceof Error ? e.message : String(e)}`,
    );
  }

  // Convert to base64 data-URI for transport over JSON/MCP
  const base64 = Buffer.from(pngBuffer).toString("base64");
  const dataUri = `data:image/png;base64,${base64}`;

  return {
    dataUri,
    sizeBytes: pngBuffer.byteLength,
    mimeType: "image/png",
  };
}
