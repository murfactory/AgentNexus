import { describe, it, expect } from "vitest";
import { buildStepsXml } from "../test-steps-xml";

describe("buildStepsXml", () => {
    it("produces empty wrapper for zero steps", () => {
        expect(buildStepsXml([])).toBe(`<steps id="0" last="0"/>`);
    });

    it("wraps action and expected in <P> tags inside parameterizedString", () => {
        const xml = buildStepsXml([{ action: "Open BC", expected: "BC opens" }]);
        expect(xml).toContain(`<step id="1" type="ActionStep">`);
        expect(xml).toContain(`<parameterizedString isformatted="true">&lt;P&gt;Open BC&lt;/P&gt;</parameterizedString>`);
        expect(xml).toContain(`<parameterizedString isformatted="true">&lt;P&gt;BC opens&lt;/P&gt;</parameterizedString>`);
        expect(xml).toContain(`<description/>`);
        expect(xml.startsWith(`<steps id="0" last="1">`)).toBe(true);
    });

    it("escapes XML special characters in action and expected", () => {
        const xml = buildStepsXml([{ action: `Click "OK" & wait <1s>`, expected: "It's fine" }]);
        expect(xml).toContain("&amp;");
        expect(xml).toContain("&quot;");
        expect(xml).toContain("&lt;");
        expect(xml).toContain("&gt;");
        expect(xml).toContain("&apos;");
    });

    it("numbers steps starting at 1, increments per item, sets last attribute", () => {
        const xml = buildStepsXml([
            { action: "a1", expected: "e1" },
            { action: "a2", expected: "e2" },
            { action: "a3", expected: "e3" },
        ]);
        expect(xml).toContain(`<step id="1" type="ActionStep">`);
        expect(xml).toContain(`<step id="2" type="ActionStep">`);
        expect(xml).toContain(`<step id="3" type="ActionStep">`);
        expect(xml.startsWith(`<steps id="0" last="3">`)).toBe(true);
    });
});
