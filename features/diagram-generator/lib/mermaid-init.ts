"use client";

import mermaid from "mermaid";
import { rsmThemeVariables, rsmThemeCss, RSM_FONT_FAMILY } from "./rsm-palette";

let initialized = false;

/**
 * Idempotent mermaid.initialize call shared by preview + export.
 * htmlLabels:false ensures SVG text elements (not foreignObject) so
 * PNG/canvas export works (foreignObject taints the canvas).
 *
 * Theme: RSM Ebner Stolz corporate palette (dark mode in the preview —
 * Midnight Blue background, RSM Blue accents). The export pipeline
 * re-renders with a matching light palette for PNG/SVG output (#161).
 */
export function ensureMermaidInitialized(): void {
    if (initialized) return;
    mermaid.initialize({
        startOnLoad: false,
        theme: "base",
        themeVariables: {
            ...rsmThemeVariables("dark"),
            fontFamily: RSM_FONT_FAMILY,
            fontSize: "16px",
        },
        themeCSS: rsmThemeCss("dark"),
        securityLevel: "loose",
        flowchart: { htmlLabels: false, useMaxWidth: false },
        sequence: { useMaxWidth: false },
        class: { useMaxWidth: false },
        gantt: { useMaxWidth: false },
        fontFamily: RSM_FONT_FAMILY,
    });
    initialized = true;
}
