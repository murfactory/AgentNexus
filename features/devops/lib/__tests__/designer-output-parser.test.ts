import { describe, it, expect } from "vitest";
import { extractTestCasesBlock, parsePartialTestCases } from "../designer-output-parser";

describe("extractTestCasesBlock", () => {
    it("extracts JSON between <test-cases> tags", () => {
        const text = `Hier sind 2 Test Cases:\n<test-cases>[{"testCaseId":"X","title":"X","steps":[{"action":"a","expected":"e"}]}]</test-cases>\nFertig.`;
        expect(extractTestCasesBlock(text)).toBe(`[{"testCaseId":"X","title":"X","steps":[{"action":"a","expected":"e"}]}]`);
    });

    it("returns null when no block present", () => {
        expect(extractTestCasesBlock("nur prosa")).toBeNull();
    });

    it("returns the inner content even when block is unclosed (streaming partial)", () => {
        const text = `Prosa\n<test-cases>[{"title":"`;
        expect(extractTestCasesBlock(text)).toBe(`[{"title":"`);
    });
});

describe("parsePartialTestCases", () => {
    it("parses a complete valid array", () => {
        const json = `[{"title":"T","steps":[{"action":"a","expected":"e"}]}]`;
        const result = parsePartialTestCases(json);
        expect(result).toHaveLength(1);
        expect(result[0].title).toBe("T");
    });

    it("returns partially-parsed entries from a half-streamed array", () => {
        const json = `[{"title":"T","steps":[{"action":"a","expected":"e"}]},{"title":"T2","steps":[{"action":"b`;
        const result = parsePartialTestCases(json);
        expect(result.length).toBeGreaterThanOrEqual(1);
        expect(result[0].title).toBe("T");
    });

    it("drops entries that don't pass schema validation", () => {
        const json = `[{"title":"valid","steps":[{"action":"a","expected":"e"}]},{"title":"missing-steps"}]`;
        const result = parsePartialTestCases(json);
        expect(result).toHaveLength(1);
        expect(result[0].title).toBe("valid");
    });
});
