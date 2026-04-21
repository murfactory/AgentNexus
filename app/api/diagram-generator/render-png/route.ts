import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import fs from "node:fs";
import path from "node:path";

// Build the path literally — webpack rewrites `require.resolve` to a module-id
// number, which fs.readFileSync then tries to treat as a file descriptor and
// fails with EBADF. The file itself is copied into the standalone output by
// `outputFileTracingIncludes` in next.config.ts.
const MERMAID_SCRIPT_PATH = path.join(process.cwd(), "node_modules", "mermaid", "dist", "mermaid.min.js");

export const runtime = "nodejs";
export const maxDuration = 60;

type Bg = "light" | "dark" | "transparent";

function escapeHtml(s: string): string {
    return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c));
}

function buildHtml(code: string, bg: Bg, mermaidScript: string): string {
    const theme = bg === "light" ? "default" : "dark";
    const bgColor = bg === "dark" ? "#0B1120" : bg === "light" ? "#ffffff" : "transparent";
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
    html, body { margin: 0; padding: 24px; background: ${bgColor}; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
    .mermaid { display: inline-block; }
    svg { display: block; max-width: none !important; height: auto !important; }
</style>
</head>
<body>
<div class="mermaid">${escapeHtml(code)}</div>
<script>${mermaidScript}</script>
<script>
    window.__mermaidReady = false;
    window.mermaid.initialize({
        startOnLoad: false,
        theme: ${JSON.stringify(theme)},
        securityLevel: "loose",
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        flowchart: { useMaxWidth: false },
        sequence: { useMaxWidth: false },
        class: { useMaxWidth: false },
        gantt: { useMaxWidth: false }
    });
    window.mermaid.run({ querySelector: ".mermaid" }).then(() => {
        window.__mermaidReady = true;
    }).catch((err) => {
        window.__mermaidError = err?.message || String(err);
    });
</script>
</body>
</html>`;
}

/**
 * Launch a headless browser. On Linux (Azure App Service / Docker containers
 * / CI) we use @sparticuz/chromium which ships a self-contained Chromium
 * binary — no global install needed. On local dev (Windows / macOS) we fall
 * back to full `puppeteer` which brings its own Chromium during npm install.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function launchBrowser(): Promise<any> {
    const isLinux = process.platform === "linux";
    if (isLinux) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const chromium = (await import("@sparticuz/chromium")).default as any;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const puppeteerCore = (await import("puppeteer-core")).default as any;
        return await puppeteerCore.launch({
            args: [
                ...chromium.args,
                "--no-sandbox",
                "--disable-setuid-sandbox",
                "--disable-dev-shm-usage",
                "--disable-gpu",
            ],
            executablePath: await chromium.executablePath(),
            headless: true,
        });
    }
    // local dev fallback
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const puppeteer = (await import("puppeteer")).default as any;
    return await puppeteer.launch({
        headless: true,
        args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
}

export async function POST(req: NextRequest) {
    try {
        const denied = await requireTileAccess("diagram-generator");
        if (denied) return denied;
        const session = await auth();
        if (!session?.user?.email) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const body = (await req.json().catch(() => ({}))) as { code?: string; bg?: Bg; scale?: number };
        const code = (body.code ?? "").trim();
        if (!code) return NextResponse.json({ error: "code required" }, { status: 400 });

        const bg: Bg = body.bg === "dark" || body.bg === "transparent" ? body.bg : "light";
        const scale = Math.min(4, Math.max(1, body.scale ?? 3));

        let mermaidScript: string;
        try {
            mermaidScript = fs.readFileSync(MERMAID_SCRIPT_PATH, "utf-8");
        } catch (e) {
            return NextResponse.json(
                { error: `mermaid.min.js not found at ${MERMAID_SCRIPT_PATH}: ${(e as Error).message}` },
                { status: 500 },
            );
        }

        let browser;
        try {
            browser = await launchBrowser();
        } catch (e) {
            return NextResponse.json(
                { error: `Browser launch failed: ${(e as Error).message}` },
                { status: 500 },
            );
        }

        try {
            const page = await browser.newPage();
            await page.setViewport({ width: 2400, height: 2400, deviceScaleFactor: scale });
            await page.setContent(buildHtml(code, bg, mermaidScript), { waitUntil: "domcontentloaded", timeout: 20000 });

            await page.waitForFunction("window.__mermaidReady === true || !!window.__mermaidError", { timeout: 25000 });
            const mermaidErr = await page.evaluate(() => (window as unknown as { __mermaidError?: string }).__mermaidError);
            if (mermaidErr) {
                return NextResponse.json({ error: `Mermaid-Render-Fehler: ${mermaidErr}` }, { status: 422 });
            }

            const svgHandle = await page.$("svg");
            if (!svgHandle) {
                return NextResponse.json({ error: "Kein SVG gerendert" }, { status: 500 });
            }

            const buffer = await svgHandle.screenshot({
                type: "png",
                omitBackground: bg === "transparent",
            });

            return new NextResponse(buffer as unknown as BodyInit, {
                status: 200,
                headers: {
                    "Content-Type": "image/png",
                    "Cache-Control": "no-store",
                    "Content-Disposition": "inline",
                },
            });
        } finally {
            try {
                await browser.close();
            } catch {
                // ignore
            }
        }
    } catch (e) {
        return NextResponse.json(
            { error: `Unhandled: ${(e as Error).message || "Render failed"}` },
            { status: 500 },
        );
    }
}
