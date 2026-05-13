/**
 * RSM Ebner Stolz Corporate Colors for Mermaid theming.
 * See ~/.claude/skills/rsm-ui-design/SKILL.md for the full design system.
 *
 * Dark theme: Midnight Blue background, RSM Blue accents, white text.
 * Light theme: White background, RSM Blue accents, Font Grey text.
 *
 * `transparent` shares the light palette but drops the page-background fill,
 * so screenshots overlay cleanly onto any Office/Confluence slide.
 */

export type RsmPaletteMode = "dark" | "light" | "transparent";

export interface RsmMermaidPalette {
    bg: string;
    nodeFill: string;
    border: string;
    text: string;
    line: string;
    edgeLabelBg: string;
    sectionAlt: string;
}

const RSM = {
    blue: "#009cde",
    blueContrast: "#007eb4",
    blue80: "#33b0e5",
    blue40: "#99d7f2",
    blue20: "#ccebf8",
    green: "#3f9c35",
    midnightBlue: "#00153d",
    fontGrey: "#3b3b3b",
    darkGrey20: "#e0e0e1",
    white: "#ffffff",
} as const;

export function rsmMermaidPalette(mode: RsmPaletteMode): RsmMermaidPalette {
    if (mode === "dark") {
        return {
            bg: RSM.midnightBlue,
            nodeFill: "#001f5c",
            border: RSM.blue80,
            text: RSM.white,
            line: RSM.blue40,
            edgeLabelBg: RSM.midnightBlue,
            sectionAlt: "#001a4f",
        };
    }
    return {
        bg: mode === "transparent" ? "transparent" : RSM.white,
        nodeFill: RSM.white,
        border: RSM.blue,
        text: RSM.fontGrey,
        line: RSM.blueContrast,
        edgeLabelBg: mode === "transparent" ? "transparent" : RSM.white,
        sectionAlt: RSM.blue20,
    };
}

/**
 * Builds the `themeVariables` block passed to `mermaid.initialize` /
 * the front-matter `config:` injected before export. Same shape both
 * in the browser preview and on the Kroki PNG render path so the
 * diagram looks identical wherever it shows up.
 */
export function rsmThemeVariables(mode: RsmPaletteMode): Record<string, string> {
    const p = rsmMermaidPalette(mode);
    return {
        background: p.bg,
        primaryColor: p.nodeFill,
        primaryBorderColor: p.border,
        primaryTextColor: p.text,
        secondaryColor: p.sectionAlt,
        secondaryBorderColor: p.border,
        tertiaryColor: p.nodeFill,
        tertiaryBorderColor: p.border,
        lineColor: p.line,
        textColor: p.text,
        nodeBorder: p.border,
        edgeLabelBackground: p.edgeLabelBg,
        clusterBkg: p.sectionAlt,
        clusterBorder: p.border,
        // gantt — overrides for task bars, grid, sections
        taskBkgColor: p.nodeFill,
        taskBorderColor: p.border,
        taskTextColor: p.text,
        taskTextOutsideColor: p.text,
        taskTextLightColor: p.text,
        activeTaskBkgColor: p.sectionAlt,
        activeTaskBorderColor: p.border,
        doneTaskBkgColor: p.sectionAlt,
        doneTaskBorderColor: p.border,
        sectionBkgColor: p.bg,
        altSectionBkgColor: p.sectionAlt,
        sectionBkgColor2: p.bg,
        gridColor: p.border,
        // ER
        attributeBackgroundColorOdd: p.nodeFill,
        attributeBackgroundColorEven: p.sectionAlt,
        // Sequence
        actorBkg: p.nodeFill,
        actorBorder: p.border,
        actorTextColor: p.text,
        actorLineColor: p.line,
        signalColor: p.line,
        signalTextColor: p.text,
        labelBoxBkgColor: p.nodeFill,
        labelBoxBorderColor: p.border,
        labelTextColor: p.text,
        loopTextColor: p.text,
        noteBkgColor: p.sectionAlt,
        noteBorderColor: p.border,
        noteTextColor: p.text,
    };
}

/**
 * Bolder marker fills + thicker edge strokes — same trick as the legacy
 * palette used so RSM-colored lines don't fade out at 1× PNG output.
 */
export function rsmThemeCss(mode: RsmPaletteMode): string {
    const p = rsmMermaidPalette(mode);
    return [
        `.marker, .marker *, .arrowheadPath { fill: ${p.line} !important; stroke: ${p.line} !important; }`,
        `.edgePath path, .flowchart-link, path.flowchart-link { stroke: ${p.line} !important; stroke-width: 2.25px !important; }`,
        `.messageLine0, .messageLine1, line.messageLine0, line.messageLine1 { stroke: ${p.line} !important; stroke-width: 2.25px !important; }`,
        `.relationshipLine, .er.relationshipLabelBox { stroke: ${p.line} !important; stroke-width: 2px !important; }`,
        `.actor, .node rect, .node circle, .node polygon, .node ellipse { stroke-width: 1.75px !important; }`,
    ].join(' ');
}

/**
 * RSM corporate font stack. Prelo Book is the brand typeface; we fall
 * back to Arial (RSM's documented Office fallback) before generic
 * sans-serif, which matches every other RSM-branded export in the app.
 */
export const RSM_FONT_FAMILY = `'Prelo Book', 'Prelo', Arial, 'Segoe UI', system-ui, sans-serif`;
