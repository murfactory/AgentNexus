import { describe, it, expect } from "vitest";
import { migrateBlueprint } from "../blueprint-migration";
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

function emptyBlueprint(): ProposalBlueprint {
    return {
        title: "Test App",
        description: "A test",
        tables: [],
        pages: [],
        enums: [],
        codeunits: [],
    };
}

function blueprintWithTable(id: number, name: string): ProposalBlueprint {
    return {
        ...emptyBlueprint(),
        tables: [{
            id,
            name,
            fields: [
                { name: "Code", type: "Code[20]", caption: "Code", description: "" },
                { name: "Description", type: "Text[100]", caption: "Description", description: "" },
            ],
            keys: ["Code"],
        }],
    };
}

// ─────────────────────────────────────────────────────────────
// 1. Idempotency: migrateBlueprint(migrateBlueprint(bp)) equals migrateBlueprint(bp)
// ─────────────────────────────────────────────────────────────
describe("migrateBlueprint", () => {
    it("is idempotent: double-migrating gives the same result as single-migrating", () => {
        const bp = blueprintWithTable(50100, "OrderHeader");
        const once = migrateBlueprint(bp);
        const twice = migrateBlueprint(once);
        expect(twice).toEqual(once);
    });

    // ─────────────────────────────────────────────────────────────
    // 2. Legacy flat layout[] converts to layoutGroups[]
    // ─────────────────────────────────────────────────────────────
    it("converts legacy flat layout[] to layoutGroups with fields populated", () => {
        const bp: ProposalBlueprint = {
            ...emptyBlueprint(),
            tables: [blueprintWithTable(50100, "MyTable").tables[0]],
            pages: [{
                name: "MyPage",
                type: "Card",
                sourceTable: "MyTable",
                layout: [
                    { name: "Code", type: "Field", caption: "Code" },
                    { name: "Description", type: "Field", caption: "Description" },
                ],
            }],
        };
        const migrated = migrateBlueprint(bp);
        const page = migrated.pages[0];
        expect(page.layoutGroups).toBeDefined();
        expect(page.layoutGroups!).toHaveLength(1);
        expect(page.layoutGroups![0].caption).toBe("General");
        // Both Field-type items should appear in fields
        expect(page.layoutGroups![0].fields).toHaveLength(2);
        expect(page.layoutGroups![0].fields[0].name).toBe("Code");
        expect(page.layoutGroups![0].fields[1].name).toBe("Description");
    });

    it("only maps layout items with type === 'Field' into layoutGroups", () => {
        const bp: ProposalBlueprint = {
            ...emptyBlueprint(),
            tables: [blueprintWithTable(50100, "MyTable").tables[0]],
            pages: [{
                name: "MyPage",
                type: "Card",
                sourceTable: "MyTable",
                layout: [
                    { name: "Code", type: "Field", caption: "Code" },
                    { name: "GroupHeader", type: "Group", caption: "Details" }, // should be excluded
                ],
            }],
        };
        const migrated = migrateBlueprint(bp);
        const page = migrated.pages[0];
        expect(page.layoutGroups![0].fields).toHaveLength(1);
        expect(page.layoutGroups![0].fields[0].name).toBe("Code");
    });

    it("does not overwrite existing layoutGroups with legacy layout", () => {
        const bp: ProposalBlueprint = {
            ...emptyBlueprint(),
            tables: [blueprintWithTable(50100, "MyTable").tables[0]],
            pages: [{
                name: "MyPage",
                type: "Card",
                sourceTable: "MyTable",
                layout: [{ name: "Code", type: "Field", caption: "Code" }],
                layoutGroups: [{ caption: "Existing", fields: [{ name: "Description" }] }],
            }],
        };
        const migrated = migrateBlueprint(bp);
        const page = migrated.pages[0];
        // layoutGroups already set → layout migration should NOT run
        expect(page.layoutGroups).toHaveLength(1);
        expect(page.layoutGroups![0].caption).toBe("Existing");
    });

    // ─────────────────────────────────────────────────────────────
    // 3. Missing idRegistry reconstructed from existing object IDs;
    //    nextId > max existing ID
    // ─────────────────────────────────────────────────────────────
    it("builds idRegistry when missing, recording existing table IDs", () => {
        const bp = blueprintWithTable(50250, "Article");
        // Ensure no pre-existing registry
        delete (bp as any).idRegistry;
        const migrated = migrateBlueprint(bp);
        expect(migrated.idRegistry).toBeDefined();
        expect(migrated.idRegistry!.tables["Article"]).toBe(50250);
    });

    it("sets nextId strictly greater than the max existing object ID", () => {
        const bp = blueprintWithTable(50300, "Article");
        delete (bp as any).idRegistry;
        const migrated = migrateBlueprint(bp);
        expect(migrated.idRegistry!.nextId).toBeGreaterThan(50300);
    });

    it("also records existing codeunit IDs when building registry", () => {
        const bp: ProposalBlueprint = {
            ...emptyBlueprint(),
            codeunits: [{ id: 50500, name: "MyMgmt", type: "Codeunit", description: "Test" }],
        };
        delete (bp as any).idRegistry;
        const migrated = migrateBlueprint(bp);
        expect(migrated.idRegistry!.codeunits["MyMgmt"]).toBe(50500);
        expect(migrated.idRegistry!.nextId).toBeGreaterThan(50500);
    });

    it("does not overwrite an existing idRegistry", () => {
        const bp = blueprintWithTable(50100, "Article");
        bp.idRegistry = { tables: { Article: 50100 }, pages: {}, codeunits: {}, enums: {}, fields: {}, nextId: 50200 };
        const migrated = migrateBlueprint(bp);
        // idRegistry was already present, migration should leave it as-is
        expect(migrated.idRegistry!.nextId).toBe(50200);
    });

    // ─────────────────────────────────────────────────────────────
    // 4. tableType default set to "Normal" when missing
    // ─────────────────────────────────────────────────────────────
    it("sets tableType to 'Normal' when it is not already set", () => {
        const bp = blueprintWithTable(50100, "MyTable");
        // Remove tableType
        delete (bp.tables[0] as any).tableType;
        const migrated = migrateBlueprint(bp);
        expect(migrated.tables[0].tableType).toBe("Normal");
    });

    it("does not overwrite an already-set tableType", () => {
        const bp = blueprintWithTable(50100, "TempTable");
        bp.tables[0].tableType = "Temporary";
        const migrated = migrateBlueprint(bp);
        expect(migrated.tables[0].tableType).toBe("Temporary");
    });

    // ─────────────────────────────────────────────────────────────
    // 5. Empty blueprint (no tables/pages) migrates without throwing
    // ─────────────────────────────────────────────────────────────
    it("migrates an empty blueprint (no tables, no pages) without throwing", () => {
        const bp = emptyBlueprint();
        expect(() => migrateBlueprint(bp)).not.toThrow();
    });

    it("migrated empty blueprint has an idRegistry with nextId >= 50100", () => {
        const bp = emptyBlueprint();
        const migrated = migrateBlueprint(bp);
        expect(migrated.idRegistry).toBeDefined();
        expect(migrated.idRegistry!.nextId).toBeGreaterThanOrEqual(50100);
    });
});
