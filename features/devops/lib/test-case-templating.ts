import type { TestCase } from "./test-case-types";

export const DEFAULT_TITLE_TEMPLATE = "{testCaseId} - {title}";

export const DEFAULT_DESCRIPTION_TEMPLATE = `<div>
  {testCaseIdLine}
  {areaLine}
  {processLine}
  {preconditionsLine}
  {outcomeLine}
  {sourceLine}
</div>`;

function escapeHtml(s: string): string {
    return s
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function fieldValue(tc: TestCase, key: string): string {
    const v = (tc as unknown as Record<string, string | undefined>)[key];
    return v ?? "";
}

/**
 * Resolve {placeholder} tokens against a TestCase. Unknown tokens are
 * replaced with empty string. Result is whitespace-collapsed and trimmed.
 */
export function renderTitle(template: string, tc: TestCase): string {
    const out = template.replace(/\{(\w+)\}/g, (_, key) => fieldValue(tc, key));
    // Collapse any whitespace runs (incl. newlines) into a single space, then
    // strip stray "- " left over when an empty token sat between separators.
    return out.replace(/\s+/g, " ").replace(/^\s*[-–|/]\s*|\s*[-–|/]\s*$/g, "").trim();
}

/**
 * Resolve description-template lines. Each `{xxxLine}` placeholder expands
 * to a `<p>` paragraph if the underlying field is set, or to "" if not.
 * All field values are HTML-escaped.
 */
export function renderDescription(template: string, tc: TestCase): string {
    const optional = (label: string, value: string | undefined): string =>
        value ? `<p><b>${label}:</b> ${escapeHtml(value)}</p>` : "";
    const lines: Record<string, string> = {
        testCaseIdLine: optional("Test Case ID", tc.testCaseId),
        areaLine: optional("Area", tc.area),
        processLine: optional("Process", tc.process),
        preconditionsLine: optional("Preconditions", tc.preconditions),
        outcomeLine: optional("Expected Outcome", tc.outcome),
        sourceLine: tc.source ? `<p><i>Source: ${escapeHtml(tc.source)}</i></p>` : "",
    };
    let out = template.replace(/\{(\w+)\}/g, (_, key) => lines[key] ?? "");
    // Drop blank lines created by removed sections.
    out = out.replace(/\n\s*\n/g, "\n").replace(/\s+\n/g, "\n");
    return out;
}
