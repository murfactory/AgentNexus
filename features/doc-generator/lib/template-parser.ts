import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";

export interface DetectedLoop {
    key: string;
    columns: string[];
}

export interface ParsedTemplate {
    topLevelKeys: string[];
    loops: DetectedLoop[];
}

/**
 * Regex for any docxtemplater-style token: {key}, {#key}, {/key}, {^key}
 * group 1 = marker (# / / ^ or empty), group 2 = key
 */
const TOKEN_REGEX = /\{([#/^]?)([a-zA-Z_][a-zA-Z0-9_]*)\}/g;

/**
 * Extracts placeholder keys from a .docx file buffer (flat, deduplicated, sorted).
 * Kept for backwards compatibility. Prefer `parseTemplate` for structured output.
 */
export function extractPlaceholderKeys(docxBuffer: Buffer): string[] {
    const fullText = readFullText(docxBuffer);
    const keys = new Set<string>();
    let match: RegExpExecArray | null;
    TOKEN_REGEX.lastIndex = 0;
    while ((match = TOKEN_REGEX.exec(fullText)) !== null) {
        keys.add(match[2]);
    }
    return [...keys].sort();
}

/**
 * Parses a .docx into a structured placeholder schema:
 *   - topLevelKeys: keys that appear outside any loop/section
 *   - loops: keys that open a {#loop}...{/loop} block, plus the inner placeholder keys as columns
 *
 * Nested loops are flattened to their outermost loop. Inverted sections ({^key})
 * are treated like loops for scoping purposes but their inner keys are still
 * collected as columns.
 */
export function parseTemplate(docxBuffer: Buffer): ParsedTemplate {
    const fullText = readFullText(docxBuffer);

    const topLevel = new Set<string>();
    const loops = new Map<string, Set<string>>();
    const loopStack: string[] = [];

    let match: RegExpExecArray | null;
    TOKEN_REGEX.lastIndex = 0;
    while ((match = TOKEN_REGEX.exec(fullText)) !== null) {
        const marker = match[1];
        const key = match[2];

        if (marker === "#" || marker === "^") {
            // Opening a loop or inverted section
            if (loopStack.length === 0 && !loops.has(key)) {
                loops.set(key, new Set<string>());
            }
            loopStack.push(key);
        } else if (marker === "/") {
            // Closing — pop only if it matches the top of the stack
            if (loopStack[loopStack.length - 1] === key) {
                loopStack.pop();
            }
        } else {
            // Plain placeholder
            if (loopStack.length > 0) {
                const outermost = loopStack[0];
                const cols = loops.get(outermost);
                if (cols) cols.add(key);
            } else {
                topLevel.add(key);
            }
        }
    }

    return {
        topLevelKeys: [...topLevel].sort(),
        loops: [...loops.entries()]
            .map(([key, cols]) => ({ key, columns: [...cols].sort() }))
            .sort((a, b) => a.key.localeCompare(b.key)),
    };
}

function readFullText(docxBuffer: Buffer): string {
    const zip = new PizZip(docxBuffer);
    const doc = new Docxtemplater(zip, { paragraphLoop: true, linebreaks: true });
    return doc.getFullText();
}
