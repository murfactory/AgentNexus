import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";

export const runtime = "nodejs";
export const maxDuration = 60;

type Bg = "light" | "dark" | "transparent";

/**
 * Render mermaid to PNG via Kroki.
 *
 * We originally tried puppeteer / @sparticuz/chromium here, but Next.js
 * content-hashes the package into a new folder name at build time — the
 * chromium binary's own __dirname lookup for its bin/ tarballs then fails
 * ("The input directory ... does not exist"). Rather than fight the
 * bundler, we delegate rendering to kroki.io, which runs mermaid-cli
 * behind an HTTP endpoint and returns a perfectly-rendered PNG.
 *
 * Privacy note: diagram source (the mermaid text) is sent to the public
 * kroki.io instance. For most business process flows this is fine; if a
 * workspace ever needs air-gapped rendering, replace KROKI_URL with a
 * self-hosted Kroki Docker container.
 */
const KROKI_URL = process.env.KROKI_URL || "https://kroki.io";

function wrapWithTheme(code: string, bg: Bg): string {
    // Skip if the user already declared front-matter
    if (/^\s*---\s*\n/.test(code)) {
        return code;
    }

    // Palette tuned for strong contrast in both themes.
    // Light: pure white bg, crisp slate borders, white-filled boxes, dark text.
    // Dark: app-theme bg, mid-slate borders, dark boxes, near-white text.
    // edgeLabelBackground matches the page so arrow labels don't get a
    // box-within-a-box look.
    const palette =
        bg === "dark"
            ? {
                  background: "'#0B1120'",
                  primaryColor: "'#1e293b'",
                  primaryBorderColor: "'#94a3b8'",
                  primaryTextColor: "'#f8fafc'",
                  secondaryColor: "'#334155'",
                  secondaryBorderColor: "'#cbd5e1'",
                  tertiaryColor: "'#0f172a'",
                  lineColor: "'#cbd5e1'",
                  textColor: "'#f1f5f9'",
                  nodeBorder: "'#94a3b8'",
                  edgeLabelBackground: "'#0B1120'",
                  clusterBkg: "'#1e293b'",
                  clusterBorder: "'#94a3b8'",
              }
            : bg === "transparent"
            ? {
                  background: "'transparent'",
                  primaryColor: "'#ffffff'",
                  primaryBorderColor: "'#334155'",
                  primaryTextColor: "'#0f172a'",
                  secondaryColor: "'#f1f5f9'",
                  secondaryBorderColor: "'#1e293b'",
                  tertiaryColor: "'#ffffff'",
                  lineColor: "'#1e293b'",
                  textColor: "'#0f172a'",
                  nodeBorder: "'#334155'",
                  edgeLabelBackground: "'#ffffff'",
                  clusterBkg: "'#f8fafc'",
                  clusterBorder: "'#334155'",
              }
            : {
                  background: "'#ffffff'",
                  primaryColor: "'#ffffff'",
                  primaryBorderColor: "'#334155'",
                  primaryTextColor: "'#0f172a'",
                  secondaryColor: "'#f1f5f9'",
                  secondaryBorderColor: "'#1e293b'",
                  tertiaryColor: "'#ffffff'",
                  lineColor: "'#1e293b'",
                  textColor: "'#0f172a'",
                  nodeBorder: "'#334155'",
                  edgeLabelBackground: "'#ffffff'",
                  clusterBkg: "'#f8fafc'",
                  clusterBorder: "'#334155'",
              };

    const themeVarBlock = Object.entries(palette)
        .map(([k, v]) => `    ${k}: ${v}`)
        .join("\n");

    return `---
config:
  theme: base
  themeVariables:
${themeVarBlock}
    fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif'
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

export async function POST(req: NextRequest) {
    try {
        const denied = await requireTileAccess("diagram-generator");
        if (denied) return denied;
        const session = await auth();
        if (!session?.user?.email) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const body = (await req.json().catch(() => ({}))) as { code?: string; bg?: Bg };
        const code = (body.code ?? "").trim();
        if (!code) return NextResponse.json({ error: "code required" }, { status: 400 });

        const bg: Bg = body.bg === "dark" || body.bg === "transparent" ? body.bg : "light";
        const themed = wrapWithTheme(code, bg);

        // Use Kroki's built-in PNG output. Tried resvg-js for 3× scale-up
        // but Mermaid v11 emits <foreignObject> for edge labels even with
        // htmlLabels:false — resvg can't rasterize foreignObject and
        // produced empty boxes. Kroki internally uses puppeteer/chromium,
        // which *does* render foreignObject, so its 1× PNG is the truthful
        // render. Resolution trade-off accepted: users can always download
        // SVG for crisp vector graphics.
        const krokiRes = await fetch(`${KROKI_URL}/mermaid/png`, {
            method: "POST",
            headers: {
                "Content-Type": "text/plain;charset=utf-8",
                Accept: "image/png",
            },
            body: themed,
            signal: AbortSignal.timeout(45000),
        });

        if (!krokiRes.ok) {
            const errText = await krokiRes.text().catch(() => "");
            return NextResponse.json(
                {
                    error: `Kroki render failed (${krokiRes.status}): ${errText.slice(0, 400) || "(empty body)"}`,
                },
                { status: 502 },
            );
        }

        const buffer = await krokiRes.arrayBuffer();
        return new NextResponse(buffer as unknown as BodyInit, {
            status: 200,
            headers: {
                "Content-Type": "image/png",
                "Cache-Control": "no-store",
                "Content-Disposition": "inline",
            },
        });
    } catch (e) {
        return NextResponse.json(
            { error: `Unhandled: ${(e as Error).message || "Render failed"}` },
            { status: 500 },
        );
    }
}
