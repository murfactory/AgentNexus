import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";

/**
 * Extracts placeholder keys from a .docx file buffer.
 *
 * Recognizes:
 *   - simple: {name}
 *   - loop open: {#items} / close: {/items} / inverted: {^items}
 *
 * Returns de-duplicated, alphabetically sorted keys.
 * Throws if the buffer is not a valid .docx.
 */
export function extractPlaceholderKeys(docxBuffer: Buffer): string[] {
    const zip = new PizZip(docxBuffer);
    const doc = new Docxtemplater(zip, {
        paragraphLoop: true,
        linebreaks: true,
    });

    const fullText = doc.getFullText();

    const regex = /\{[#/^]?([a-zA-Z_][a-zA-Z0-9_]*)\}/g;
    const keys = new Set<string>();
    let match: RegExpExecArray | null;
    while ((match = regex.exec(fullText)) !== null) {
        keys.add(match[1]);
    }

    return [...keys].sort();
}
