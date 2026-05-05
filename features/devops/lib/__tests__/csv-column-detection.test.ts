import { describe, it, expect } from "vitest";
import { detectColumnMapping } from "../csv-column-detection";

describe("detectColumnMapping", () => {
    it("matches the DARCO header verbatim (canonical golden case)", () => {
        const header = [
            "Test Case ID", "Title", "Area", "Process", "Preconditions",
            "Step No.", "Action (Business Central)", "Expected Result",
            "Expected Outcome", "Source",
        ];
        expect(detectColumnMapping(header)).toEqual({
            testCaseId: "Test Case ID",
            title: "Title",
            area: "Area",
            process: "Process",
            preconditions: "Preconditions",
            stepNo: "Step No.",
            action: "Action (Business Central)",
            expected: "Expected Result",
            outcome: "Expected Outcome",
            source: "Source",
        });
    });

    it("is case-insensitive and tolerates underscores/spaces", () => {
        const header = ["test_case_id", "TITLE", "step no", "action", "expected"];
        const m = detectColumnMapping(header);
        expect(m.testCaseId).toBe("test_case_id");
        expect(m.title).toBe("TITLE");
        expect(m.stepNo).toBe("step no");
        expect(m.action).toBe("action");
        expect(m.expected).toBe("expected");
    });

    it("matches synonyms for action and expected", () => {
        const header = ["TC ID", "Name", "Schritt", "Aktion", "Erwartetes Ergebnis"];
        const m = detectColumnMapping(header);
        expect(m.testCaseId).toBe("TC ID");
        expect(m.title).toBe("Name");
        expect(m.stepNo).toBe("Schritt");
        expect(m.action).toBe("Aktion");
        expect(m.expected).toBe("Erwartetes Ergebnis");
    });

    it("returns undefined for unmappable canonical fields rather than guessing", () => {
        const header = ["foo", "bar", "baz"];
        const m = detectColumnMapping(header);
        expect(m.title).toBeUndefined();
        expect(m.action).toBeUndefined();
    });
});
