import { describe, it, expect } from "vitest";
import { buildTags, slugify } from "../test-case-tags";
import type { TestCase } from "../test-case-types";

describe("slugify", () => {
    it("lowercases, replaces spaces with hyphens, strips diacritics", () => {
        expect(slugify("Finance & Banking")).toBe("finance-banking");
        expect(slugify("Änderung übernehmen")).toBe("anderung-ubernehmen");
        expect(slugify("AP-001")).toBe("ap-001");
    });
});

describe("buildTags", () => {
    const tc: TestCase = {
        testCaseId: "AP-001",
        title: "T",
        area: "Finance",
        process: "Purchasing",
        source: "Transcribed workshop",
        steps: [{ action: "a", expected: "e" }],
    };

    it("builds the DARCO-style tag list joined by semicolons", () => {
        const tags = buildTags(tc, { customerSlug: "darco-uk", domainTag: "finance-bc" });
        expect(tags).toEqual([
            "darco-uk",
            "finance-bc",
            "ap",                    // ID prefix
            "finance",
            "purchasing",
            "transcribed-workshop",
        ]);
    });

    it("dedupes and skips empty values", () => {
        const minimal: TestCase = { title: "x", steps: [{ action: "a", expected: "e" }] };
        const tags = buildTags(minimal, { customerSlug: "acme" });
        expect(tags).toEqual(["acme"]);
    });
});
