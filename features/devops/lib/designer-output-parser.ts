import { parse as parsePartial, Allow } from "partial-json";
import { TestCaseSchema, type TestCase } from "./test-case-types";

const OPEN = "<test-cases>";
const CLOSE = "</test-cases>";

/**
 * Extract the JSON payload between <test-cases>...</test-cases>. If the
 * closing tag isn't there yet (streaming), return the partial payload from
 * after the opening tag to the end of input.
 */
export function extractTestCasesBlock(text: string): string | null {
    const start = text.indexOf(OPEN);
    if (start < 0) return null;
    const inner = text.slice(start + OPEN.length);
    const end = inner.indexOf(CLOSE);
    return end >= 0 ? inner.slice(0, end) : inner;
}

/**
 * Best-effort parse of a (possibly partial) JSON array of TestCase objects.
 * Returns only entries that pass schema validation. Used both for streaming
 * partials and for final parses — same code path either way.
 */
export function parsePartialTestCases(json: string): TestCase[] {
    let raw: unknown;
    try {
        raw = parsePartial(json, Allow.ALL);
    } catch {
        return [];
    }
    if (!Array.isArray(raw)) return [];
    const out: TestCase[] = [];
    for (const item of raw) {
        const parsed = TestCaseSchema.safeParse(item);
        if (parsed.success) out.push(parsed.data);
    }
    return out;
}
