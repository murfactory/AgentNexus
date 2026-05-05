import { describe, it, expect } from "vitest";
import { parseCsvBuffer, groupRowsToTestCases } from "../csv-test-case-parser";

const SEMI_HEADER = "Test Case ID;Title;Step No.;Action (Business Central);Expected Result;Area;Process";
const SEMI_ROWS = [
    "AP-001;Create PO;1;Open Purchasing;Form opens;Finance;Purchasing",
    "AP-001;Create PO;2;Add line;Line added;Finance;Purchasing",
    "AP-002;Post invoice;1;Open invoice;Form opens;Finance;Purchasing",
];

describe("parseCsvBuffer", () => {
    it("auto-detects semicolon delimiter and returns header + rows", () => {
        const buffer = Buffer.from([SEMI_HEADER, ...SEMI_ROWS].join("\n"), "utf-8");
        const result = parseCsvBuffer(buffer);
        expect(result.delimiter).toBe(";");
        expect(result.header).toEqual([
            "Test Case ID", "Title", "Step No.", "Action (Business Central)",
            "Expected Result", "Area", "Process",
        ]);
        expect(result.rows).toHaveLength(3);
        expect(result.rows[0]["Test Case ID"]).toBe("AP-001");
    });

    it("auto-detects comma delimiter", () => {
        const buffer = Buffer.from("a,b,c\n1,2,3\n", "utf-8");
        const result = parseCsvBuffer(buffer);
        expect(result.delimiter).toBe(",");
        expect(result.rows[0]).toEqual({ a: "1", b: "2", c: "3" });
    });

    it("strips UTF-8 BOM from header", () => {
        const buffer = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("a;b\n1;2\n", "utf-8")]);
        const result = parseCsvBuffer(buffer);
        expect(result.header).toEqual(["a", "b"]);
    });

    it("decodes CP1252-encoded non-UTF8 bytes when UTF-8 fails to round-trip", () => {
        // German umlauts in CP1252 (single bytes 0xE4 0xF6 0xFC = ä ö ü)
        const headerCp = Buffer.concat([Buffer.from("Aktion;"), Buffer.from([0xc4]), Buffer.from("nderung\n")]);
        const rowCp = Buffer.concat([Buffer.from("Klick;"), Buffer.from([0xfc]), Buffer.from("bernahme\n")]);
        const buffer = Buffer.concat([headerCp, rowCp]);
        const result = parseCsvBuffer(buffer);
        expect(result.encoding).toBe("cp1252");
        expect(result.header[1]).toContain("Änderung");
    });
});

describe("groupRowsToTestCases", () => {
    it("groups rows with same Test Case ID into one test case ordered by Step No.", () => {
        const rows = [
            { "Test Case ID": "AP-001", "Title": "Create PO", "Step No.": "2", "Action (Business Central)": "Add line", "Expected Result": "Line added" },
            { "Test Case ID": "AP-001", "Title": "Create PO", "Step No.": "1", "Action (Business Central)": "Open Purchasing", "Expected Result": "Form opens" },
            { "Test Case ID": "AP-002", "Title": "Post invoice", "Step No.": "1", "Action (Business Central)": "Open invoice", "Expected Result": "Form opens" },
        ];
        const mapping = {
            testCaseId: "Test Case ID",
            title: "Title",
            stepNo: "Step No.",
            action: "Action (Business Central)",
            expected: "Expected Result",
        };
        const tcs = groupRowsToTestCases(rows, mapping);
        expect(tcs).toHaveLength(2);
        expect(tcs[0].testCaseId).toBe("AP-001");
        expect(tcs[0].steps).toHaveLength(2);
        expect(tcs[0].steps[0].action).toBe("Open Purchasing"); // sorted by stepNo
        expect(tcs[0].steps[1].action).toBe("Add line");
    });

    it("auto-generates testCaseId TC-001/TC-002 for rows without testCaseId mapping (decision #3)", () => {
        const rows = [
            { Title: "First TC", Step: "1", Act: "a", Exp: "e" },
            { Title: "First TC", Step: "2", Act: "b", Exp: "e2" },
            { Title: "Second TC", Step: "1", Act: "c", Exp: "e3" },
        ];
        const mapping = { title: "Title", stepNo: "Step", action: "Act", expected: "Exp" };
        const tcs = groupRowsToTestCases(rows, mapping);
        expect(tcs).toHaveLength(2);
        expect(tcs[0].testCaseId).toBe("TC-001");
        expect(tcs[1].testCaseId).toBe("TC-002");
    });

    it("skips rows missing required action or expected without throwing", () => {
        const rows = [
            { ID: "X-1", Title: "T", N: "1", A: "ok", E: "ok" },
            { ID: "X-1", Title: "T", N: "2", A: "", E: "missing action" },
            { ID: "X-1", Title: "T", N: "3", A: "ok2", E: "ok2" },
        ];
        const mapping = { testCaseId: "ID", title: "Title", stepNo: "N", action: "A", expected: "E" };
        const tcs = groupRowsToTestCases(rows, mapping);
        expect(tcs[0].steps).toHaveLength(2);
    });
});
