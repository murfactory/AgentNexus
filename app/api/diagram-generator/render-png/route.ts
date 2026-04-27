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

    // Strong-contrast palette tuned for all Mermaid diagram types.
    // The *-specific vars (taskBkgColor, attributeBkgColor etc.) override
    // Mermaid's hardcoded light-grey defaults — especially important for
    // Gantt (tasks stroke hsl(0,0%,90%) by default = invisible on white)
    // and ER (relationship lines fade into the page).
    const p =
        bg === "dark"
            ? {
                  bg: "#0B1120",
                  nodeFill: "#1e293b",
                  border: "#cbd5e1",
                  text: "#f8fafc",
                  line: "#e2e8f0",
                  edgeLabelBg: "#0B1120",
                  sectionAlt: "#1a2333",
              }
            : {
                  bg: bg === "transparent" ? "transparent" : "#ffffff",
                  nodeFill: "#ffffff",
                  border: "#1e293b",
                  text: "#0f172a",
                  line: "#0f172a",
                  edgeLabelBg: bg === "transparent" ? "transparent" : "#ffffff",
                  sectionAlt: "#f1f5f9",
              };

    const palette = {
        // core
        background: `'${p.bg}'`,
        primaryColor: `'${p.nodeFill}'`,
        primaryBorderColor: `'${p.border}'`,
        primaryTextColor: `'${p.text}'`,
        secondaryColor: `'${p.sectionAlt}'`,
        secondaryBorderColor: `'${p.border}'`,
        tertiaryColor: `'${p.nodeFill}'`,
        tertiaryBorderColor: `'${p.border}'`,
        lineColor: `'${p.line}'`,
        textColor: `'${p.text}'`,
        nodeBorder: `'${p.border}'`,
        edgeLabelBackground: `'${p.edgeLabelBg}'`,
        clusterBkg: `'${p.sectionAlt}'`,
        clusterBorder: `'${p.border}'`,
        // gantt — overrides for task bars, grid, sections
        taskBkgColor: `'${p.nodeFill}'`,
        taskBorderColor: `'${p.border}'`,
        taskTextColor: `'${p.text}'`,
        taskTextOutsideColor: `'${p.text}'`,
        taskTextLightColor: `'${p.text}'`,
        activeTaskBkgColor: `'${p.sectionAlt}'`,
        activeTaskBorderColor: `'${p.border}'`,
        doneTaskBkgColor: `'${p.sectionAlt}'`,
        doneTaskBorderColor: `'${p.border}'`,
        sectionBkgColor: `'${p.bg}'`,
        altSectionBkgColor: `'${p.sectionAlt}'`,
        sectionBkgColor2: `'${p.bg}'`,
        gridColor: `'${p.border}'`,
        // ER
        attributeBackgroundColorOdd: `'${p.nodeFill}'`,
        attributeBackgroundColorEven: `'${p.sectionAlt}'`,
        // Sequence
        actorBkg: `'${p.nodeFill}'`,
        actorBorder: `'${p.border}'`,
        actorTextColor: `'${p.text}'`,
        actorLineColor: `'${p.line}'`,
        signalColor: `'${p.line}'`,
        signalTextColor: `'${p.text}'`,
        labelBoxBkgColor: `'${p.nodeFill}'`,
        labelBoxBorderColor: `'${p.border}'`,
        labelTextColor: `'${p.text}'`,
        loopTextColor: `'${p.text}'`,
        noteBkgColor: `'${p.sectionAlt}'`,
        noteBorderColor: `'${p.border}'`,
        noteTextColor: `'${p.text}'`,
    };

    const themeVarBlock = Object.entries(palette)
        .map(([k, v]) => `    ${k}: ${v}`)
        .join("\n");

    // themeVariables alone don't reach every Mermaid v11 marker. The arrowhead
    // markers in flowchart/state/class diagrams keep their default mid-grey
    // fill, and edge strokes default to ~1.5px — both fade out at Kroki's 1×
    // PNG output. Inject targeted CSS overrides via themeCSS so:
    //   - all marker bodies pick up the lineColor (fill + stroke)
    //   - edge paths render at 2.25px instead of the default thin stroke
    //   - sequence-diagram message lines and ER relationship lines match
    // Kroki runs Mermaid with securityLevel:'loose' so themeCSS is honored.
    const themeCss = [
        `.marker, .marker *, .arrowheadPath { fill: ${p.line} !important; stroke: ${p.line} !important; }`,
        `.edgePath path, .flowchart-link, path.flowchart-link { stroke: ${p.line} !important; stroke-width: 2.25px !important; }`,
        `.messageLine0, .messageLine1, line.messageLine0, line.messageLine1 { stroke: ${p.line} !important; stroke-width: 2.25px !important; }`,
        `.relationshipLine, .er.relationshipLabelBox { stroke: ${p.line} !important; stroke-width: 2px !important; }`,
        `.actor, .node rect, .node circle, .node polygon, .node ellipse { stroke-width: 1.75px !important; }`,
    ].join(' ');

    return `---
config:
  theme: base
  themeCSS: '${themeCss.replace(/'/g, "''")}'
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
