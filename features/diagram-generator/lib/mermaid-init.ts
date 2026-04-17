"use client";

import mermaid from "mermaid";

let initialized = false;

/**
 * Idempotent mermaid.initialize call shared by preview + export.
 * htmlLabels:false ensures SVG text elements (not foreignObject) so
 * PNG/canvas export works (foreignObject taints the canvas).
 */
export function ensureMermaidInitialized(): void {
    if (initialized) return;
    mermaid.initialize({
        startOnLoad: false,
        theme: "dark",
        securityLevel: "loose",
        flowchart: { htmlLabels: false, useMaxWidth: false },
        sequence: { useMaxWidth: false },
        class: { useMaxWidth: false },
        gantt: { useMaxWidth: false },
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
    });
    initialized = true;
}
