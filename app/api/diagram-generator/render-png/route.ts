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
    const theme = bg === "light" ? "default" : bg === "dark" ? "dark" : "default";
    const bgVar =
        bg === "dark" ? "'#0B1120'" :
        bg === "light" ? "'#ffffff'" :
        "'transparent'";

    // Skip if the user already declared front-matter
    if (/^\s*---\s*\n/.test(code)) {
        return code;
    }

    return `---
config:
  theme: ${theme}
  themeVariables:
    background: ${bgVar}
    fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif'
  flowchart:
    useMaxWidth: false
  sequence:
    useMaxWidth: false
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

        const krokiRes = await fetch(`${KROKI_URL}/mermaid/png`, {
            method: "POST",
            headers: {
                "Content-Type": "text/plain;charset=utf-8",
                Accept: "image/png",
            },
            body: themed,
            signal: AbortSignal.timeout(30000),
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
