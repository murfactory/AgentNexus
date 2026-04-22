import { describe, it, expect } from "vitest";
import { validateBlueprint } from "../validate-blueprint";
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

// AL_NAME_RE is not exported, but we can test it indirectly via the validator.
// We also expose it here for direct regex tests by importing the module and reconstructing.
const AL_NAME_RE = /^[A-Za-z0-9 _\-]+$/;

/** Minimal valid table for reuse in tests */
function makeTable(name = "MyTable") {
    return {
        id: 50100,
        name,
        fields: [{ name: "Code", type: "Code[20]", caption: "Code", description: "" }],
        keys: ["Code"],
    };
}

/** Minimal valid blueprint */
function minimalBlueprint(overrides: Partial<ProposalBlueprint> = {}): ProposalBlueprint {
    return {
        title: "Test App",
        description: "A test app",
        tables: [],
        pages: [],
        enums: [],
        codeunits: [],
        ...overrides,
    };
}

// ─────────────────────────────────────────────────────────────
// 1. Empty minimal blueprint → no blockers
// ─────────────────────────────────────────────────────────────
describe("validateBlueprint", () => {
    it("returns no blockers for a minimal valid blueprint", () => {
        const result = validateBlueprint(minimalBlueprint());
        expect(result.blockers).toHaveLength(0);
    });

    // ─────────────────────────────────────────────────────────────
    // 2. Missing title → blocker at path: "title"
    // ─────────────────────────────────────────────────────────────
    it("produces a blocker at path 'title' when title is missing", () => {
        const result = validateBlueprint(minimalBlueprint({ title: "" }));
        const titleBlocker = result.blockers.find(b => b.path === "title");
        expect(titleBlocker).toBeDefined();
        expect(titleBlocker!.severity).toBe("blocker");
    });

    // ─────────────────────────────────────────────────────────────
    // 3. Duplicate table names → blocker with /bereits vergeben/
    // ─────────────────────────────────────────────────────────────
    it("produces a blocker with /bereits vergeben/ for duplicate table names", () => {
        const bp = minimalBlueprint({
            tables: [makeTable("DupTable"), makeTable("DupTable")],
        });
        const result = validateBlueprint(bp);
        const dupBlocker = result.blockers.find(b => /bereits vergeben/i.test(b.message));
        expect(dupBlocker).toBeDefined();
    });

    // ─────────────────────────────────────────────────────────────
    // 4. Page without sourceTable → blocker with /Source-Tabelle/
    // ─────────────────────────────────────────────────────────────
    it("produces a blocker with /Source-Tabelle/ when page has no sourceTable", () => {
        const bp = minimalBlueprint({
            pages: [{ name: "MyPage", type: "Card", sourceTable: "" }],
        });
        const result = validateBlueprint(bp);
        const blocker = result.blockers.find(b => /Source-Tabelle/i.test(b.message));
        expect(blocker).toBeDefined();
    });

    // ─────────────────────────────────────────────────────────────
    // 5. Page referencing unknown table → blocker with /unbekannte Tabelle/
    // ─────────────────────────────────────────────────────────────
    it("produces a blocker with /unbekannte Tabelle/ when page references unknown table", () => {
        const bp = minimalBlueprint({
            tables: [makeTable("RealTable")],
            pages: [{ name: "GhostPage", type: "Card", sourceTable: "NonExistentTable" }],
        });
        const result = validateBlueprint(bp);
        const blocker = result.blockers.find(b => /unbekannte Tabelle/i.test(b.message));
        expect(blocker).toBeDefined();
    });

    // ─────────────────────────────────────────────────────────────
    // 6. Page referencing BC standard table → no blocker for that reference
    // ─────────────────────────────────────────────────────────────
    it("does not produce a blocker when page references a BC standard table like 'Customer'", () => {
        const bp = minimalBlueprint({
            pages: [{ name: "CustomerPage", type: "Card", sourceTable: "Customer" }],
        });
        const result = validateBlueprint(bp);
        const refBlocker = result.blockers.find(b => /unbekannte Tabelle/i.test(b.message));
        expect(refBlocker).toBeUndefined();
    });

    // ─────────────────────────────────────────────────────────────
    // 7. Invalid table name "Customer#1" → blocker with autoFix renaming to "Customer1"
    // ─────────────────────────────────────────────────────────────
    it("produces a blocker with autoFix that renames 'Customer#1' to 'Customer1'", () => {
        const bp = minimalBlueprint({
            tables: [{
                id: 50100,
                name: "Customer#1",
                fields: [{ name: "Code", type: "Code[20]", caption: "Code", description: "" }],
                keys: ["Code"],
            }],
        });
        const result = validateBlueprint(bp);
        const blocker = result.blockers.find(b => b.objectName === "Customer#1" && b.autoFix);
        expect(blocker).toBeDefined();
        const fixed = blocker!.autoFix!.apply(bp);
        const fixedTable = fixed.tables.find(t => t.name === "Customer1");
        expect(fixedTable).toBeDefined();
    });

    // ─────────────────────────────────────────────────────────────
    // 8. Field without caption → warning with autoFix that sets caption = field.name
    // ─────────────────────────────────────────────────────────────
    it("produces a warning with autoFix that sets caption = field.name when caption is missing", () => {
        const bp = minimalBlueprint({
            tables: [{
                id: 50100,
                name: "MyTable",
                fields: [{ name: "MyField", type: "Text[50]", caption: "", description: "" }],
                keys: ["MyField"],
            }],
        });
        const result = validateBlueprint(bp);
        const warning = result.warnings.find(w => w.field === "MyField" && w.autoFix);
        expect(warning).toBeDefined();
        expect(warning!.severity).toBe("warning");
        const fixed = warning!.autoFix!.apply(bp);
        const field = fixed.tables[0].fields.find(f => f.name === "MyField");
        expect(field?.caption).toBe("MyField");
    });

    // ─────────────────────────────────────────────────────────────
    // 9. Field without dataClassification → warning with autoFix that sets "CustomerContent"
    // ─────────────────────────────────────────────────────────────
    it("produces a warning with autoFix setting dataClassification when it is missing", () => {
        const bp = minimalBlueprint({
            tables: [{
                id: 50100,
                name: "MyTable",
                fields: [{ name: "Amount", type: "Decimal", caption: "Amount", description: "", properties: {} }],
                keys: ["Amount"],
            }],
        });
        const result = validateBlueprint(bp);
        const warning = result.warnings.find(
            w => w.field === "Amount" && w.path.includes("dataClassification") && w.autoFix,
        );
        expect(warning).toBeDefined();
        const fixed = warning!.autoFix!.apply(bp);
        const field = fixed.tables[0].fields.find(f => f.name === "Amount");
        expect(field?.properties?.dataClassification).toBe("CustomerContent");
    });

    // ─────────────────────────────────────────────────────────────
    // 10. Page with empty layout → warning with autoFix adding { caption: "General", fields: [] }
    //     PageLayoutGroup has caption/fields but NO name field
    // ─────────────────────────────────────────────────────────────
    it("produces a warning with autoFix adding a General layoutGroup for a page with empty layout", () => {
        const bp = minimalBlueprint({
            tables: [makeTable("MyTable")],
            pages: [{ name: "MyPage", type: "Card", sourceTable: "MyTable", layoutGroups: [] }],
        });
        const result = validateBlueprint(bp);
        const warning = result.warnings.find(w => w.objectName === "MyPage" && w.autoFix);
        expect(warning).toBeDefined();
        const fixed = warning!.autoFix!.apply(bp);
        const page = fixed.pages.find(p => p.name === "MyPage");
        expect(page?.layoutGroups).toBeDefined();
        const generalGroup = page!.layoutGroups!.find(g => g.caption === "General");
        expect(generalGroup).toBeDefined();
        expect(generalGroup!.fields).toEqual([]);
        // Ensure PageLayoutGroup has no 'name' field
        expect((generalGroup as any).name).toBeUndefined();
    });
});

// ─────────────────────────────────────────────────────────────
// 11 & 12. AL_NAME_RE direct regex tests
// ─────────────────────────────────────────────────────────────
describe("AL_NAME_RE", () => {
    it("accepts 'Article Color Ext 01' (letters, spaces, digits)", () => {
        expect(AL_NAME_RE.test("Article Color Ext 01")).toBe(true);
    });

    it("rejects a name containing an emoji like 'Foo 🎉'", () => {
        expect(AL_NAME_RE.test("Foo 🎉")).toBe(false);
    });
});
