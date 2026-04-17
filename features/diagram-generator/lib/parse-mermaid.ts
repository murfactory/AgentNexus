import type { DiagramType } from "./types";

/**
 * Extracts the first ```mermaid fenced code block from an AI response.
 * Returns the trimmed code or null if no block is present.
 */
export function extractMermaidBlock(text: string): string | null {
    const match = text.match(/```mermaid\s*\n([\s\S]*?)```/i);
    if (!match) return null;
    const body = match[1].trim();
    return body.length ? body : null;
}

/**
 * Infers the diagram type from the first non-whitespace keyword.
 */
export function detectDiagramType(code: string): DiagramType {
    const firstToken = code
        .trim()
        .split(/\s|\n/)[0]
        ?.toLowerCase() ?? "";

    if (firstToken.startsWith("flowchart") || firstToken === "graph") return "flowchart";
    if (firstToken.startsWith("sequencediagram")) return "sequence";
    if (firstToken.startsWith("classdiagram")) return "class";
    if (firstToken.startsWith("statediagram")) return "state";
    if (firstToken.startsWith("erdiagram")) return "er";
    if (firstToken.startsWith("gantt")) return "gantt";
    if (firstToken.startsWith("pie")) return "pie";
    if (firstToken.startsWith("journey")) return "journey";
    if (firstToken.startsWith("mindmap")) return "mindmap";
    return "other";
}
