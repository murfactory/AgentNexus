import { describe, it, expect } from "vitest";
import {
    renderTitle,
    renderDescription,
    DEFAULT_TITLE_TEMPLATE,
    DEFAULT_DESCRIPTION_TEMPLATE,
} from "../test-case-templating";
import type { TestCase } from "../test-case-types";

const TC: TestCase = {
    testCaseId: "AP-001",
    title: "Create & Post Purchase Invoice",
    area: "Finance",
    process: "Purchasing",
    preconditions: "Vendor exists",
    outcome: "Invoice posts",
    source: "Workshop",
    steps: [{ action: "open", expected: "ok" }],
};

describe("renderTitle", () => {
    it("uses DARCO default `{testCaseId} - {title}`", () => {
        expect(renderTitle(DEFAULT_TITLE_TEMPLATE, TC)).toBe("AP-001 - Create & Post Purchase Invoice");
    });

    it("falls back to title-only when testCaseId is missing and template references it", () => {
        const tc = { ...TC, testCaseId: undefined };
        expect(renderTitle(DEFAULT_TITLE_TEMPLATE, tc)).toBe("Create & Post Purchase Invoice");
    });

    it("trims surrounding whitespace and collapses double spaces", () => {
        expect(renderTitle("  {testCaseId}   -   {title}  ", TC)).toBe("AP-001 - Create & Post Purchase Invoice");
    });
});

describe("renderDescription", () => {
    it("renders DARCO default HTML with all fields populated", () => {
        const html = renderDescription(DEFAULT_DESCRIPTION_TEMPLATE, TC);
        expect(html).toContain("<b>Test Case ID:</b> AP-001");
        expect(html).toContain("<b>Area:</b> Finance");
        expect(html).toContain("<b>Process:</b> Purchasing");
        expect(html).toContain("<b>Preconditions:</b> Vendor exists");
        expect(html).toContain("<b>Expected Outcome:</b> Invoice posts");
        expect(html).toContain("<i>Source: Workshop</i>");
    });

    it("omits sections whose source field is empty (no orphan labels)", () => {
        const tc = { ...TC, area: undefined, source: undefined };
        const html = renderDescription(DEFAULT_DESCRIPTION_TEMPLATE, tc);
        expect(html).not.toContain("Area:");
        expect(html).not.toContain("Source:");
        expect(html).toContain("<b>Process:</b> Purchasing");
    });

    it("escapes HTML in field values to prevent injection", () => {
        const tc = { ...TC, preconditions: "<script>alert(1)</script>" };
        const html = renderDescription(DEFAULT_DESCRIPTION_TEMPLATE, tc);
        expect(html).not.toContain("<script>");
        expect(html).toContain("&lt;script&gt;");
    });
});
