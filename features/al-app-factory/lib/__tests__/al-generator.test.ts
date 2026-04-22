import { describe, it, expect } from "vitest";
import { ALGenerator } from "../al-generator";
import { createEmptyRegistry } from "../id-registry";
import type { ProposalBlueprint, IdRegistry } from "@/features/al-app-factory/types/blueprint";

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────
function makeField(name: string) {
    return { name, type: "Text[50]", caption: name, description: "" };
}

function makeTable(name: string, fieldNames: string[] = ["Code"]) {
    return {
        id: 0, // generator will assign
        name,
        fields: fieldNames.map(makeField),
        keys: [fieldNames[0]],
    };
}

function simpleBlueprintWith(tableName: string, fieldNames = ["Code", "Description"]): ProposalBlueprint {
    return {
        title: "My Test App",
        description: "A simple test blueprint",
        tables: [makeTable(tableName, fieldNames)],
        pages: [],
        enums: [],
        codeunits: [],
    };
}

// ─────────────────────────────────────────────────────────────
// 1. generate(bp) produces file with path "app.json"
//    and the parsed name matches blueprint.title
// ─────────────────────────────────────────────────────────────
describe("ALGenerator.generate", () => {
    it("produces a file with path 'app.json'", () => {
        const bp = simpleBlueprintWith("Article");
        const { files } = ALGenerator.generate(bp);
        const appJson = files.find(f => f.path === "app.json");
        expect(appJson).toBeDefined();
    });

    it("app.json name matches blueprint title (non-alnum chars stripped)", () => {
        const bp = simpleBlueprintWith("Article");
        const { files } = ALGenerator.generate(bp);
        const appJson = files.find(f => f.path === "app.json")!;
        const parsed = JSON.parse(appJson.content);
        // Generator: manifest.name || title.replace(/[^a-zA-Z0-9 ]/g, '').trim()
        const expectedName = bp.title.replace(/[^a-zA-Z0-9 ]/g, "").trim();
        expect(parsed.name).toBe(expectedName);
    });

    it("app.json name uses appManifest.name when provided", () => {
        const bp: ProposalBlueprint = {
            ...simpleBlueprintWith("Article"),
            appManifest: { id: "abc", name: "Custom App Name", publisher: "RSM", version: "2.0" },
        };
        const { files } = ALGenerator.generate(bp);
        const parsed = JSON.parse(files.find(f => f.path === "app.json")!.content);
        expect(parsed.name).toBe("Custom App Name");
    });

    // ─────────────────────────────────────────────────────────────
    // 2. generate(bp) produces a table AL file containing table name
    //    and all field names
    // ─────────────────────────────────────────────────────────────
    it("produces a table AL file with the correct path pattern", () => {
        const bp = simpleBlueprintWith("Article", ["Code", "Description"]);
        const { files } = ALGenerator.generate(bp);
        const tableFile = files.find(f => f.path.includes("Article") && f.path.endsWith(".Table.al"));
        expect(tableFile).toBeDefined();
    });

    it("table AL file content includes the table name", () => {
        const bp = simpleBlueprintWith("Article", ["Code", "Description"]);
        const { files } = ALGenerator.generate(bp);
        const tableFile = files.find(f => f.path.endsWith("Article.Table.al"))!;
        expect(tableFile.content).toContain('"Article"');
    });

    it("table AL file content includes all field names", () => {
        const bp = simpleBlueprintWith("Article", ["Code", "Description", "UnitPrice"]);
        const { files } = ALGenerator.generate(bp);
        const tableFile = files.find(f => f.path.endsWith("Article.Table.al"))!;
        expect(tableFile.content).toContain('"Code"');
        expect(tableFile.content).toContain('"Description"');
        expect(tableFile.content).toContain('"UnitPrice"');
    });

    // ─────────────────────────────────────────────────────────────
    // 3. ID preservation: generate(bp, registry) twice → same table ID
    // ─────────────────────────────────────────────────────────────
    it("preserves table ID when the same registry is passed to a second generate call", () => {
        const bp = simpleBlueprintWith("Article");
        const reg1 = createEmptyRegistry(50100);
        const { registry: reg2 } = ALGenerator.generate(bp, reg1);
        const tableId1 = reg2.tables["Article"];

        // Call again with the registry returned from the first call
        const { registry: reg3 } = ALGenerator.generate(bp, reg2);
        const tableId2 = reg3.tables["Article"];

        expect(tableId1).toBeDefined();
        expect(tableId2).toBe(tableId1);
    });

    // ─────────────────────────────────────────────────────────────
    // 4. ID preservation: add new table → existing table ID unchanged,
    //    new table gets a new (higher) ID
    // ─────────────────────────────────────────────────────────────
    it("keeps existing table ID unchanged when a new table is added", () => {
        const bp1 = simpleBlueprintWith("Article");
        const { registry: reg1 } = ALGenerator.generate(bp1);
        const articleId = reg1.tables["Article"];

        // Add a second table to blueprint and regenerate with existing registry
        const bp2: ProposalBlueprint = {
            ...bp1,
            tables: [
                ...bp1.tables,
                makeTable("Customer", ["No", "Name"]),
            ],
        };
        const { registry: reg2 } = ALGenerator.generate(bp2, reg1);

        expect(reg2.tables["Article"]).toBe(articleId); // unchanged
        expect(reg2.tables["Customer"]).toBeDefined();
        expect(reg2.tables["Customer"]).not.toBe(articleId); // different ID
    });

    it("new table gets an ID greater than the existing table's ID", () => {
        const bp1 = simpleBlueprintWith("Article");
        const { registry: reg1 } = ALGenerator.generate(bp1);

        const bp2: ProposalBlueprint = {
            ...bp1,
            tables: [...bp1.tables, makeTable("NewTable", ["Key"])],
        };
        const { registry: reg2 } = ALGenerator.generate(bp2, reg1);

        expect(reg2.tables["NewTable"]).toBeGreaterThan(reg2.tables["Article"]);
    });

    // ─────────────────────────────────────────────────────────────
    // 5. generateSpec(bp) returns markdown with title and table name
    // ─────────────────────────────────────────────────────────────
    it("generateSpec returns a string containing the blueprint title", () => {
        const bp = simpleBlueprintWith("Article");
        const spec = ALGenerator.generateSpec(bp);
        expect(typeof spec).toBe("string");
        expect(spec).toContain(bp.title);
    });

    it("generateSpec markdown contains at least one table name", () => {
        const bp = simpleBlueprintWith("Article");
        const spec = ALGenerator.generateSpec(bp);
        expect(spec).toContain("Article");
    });

    it("generateSpec markdown contains section headers", () => {
        const bp = simpleBlueprintWith("Article");
        const spec = ALGenerator.generateSpec(bp);
        expect(spec).toMatch(/^#\s/m); // At least one H1 line
    });

    // Edge case: blueprint with no tables produces no table section but doesn't throw
    it("generateSpec does not throw on a blueprint with no tables", () => {
        const bp: ProposalBlueprint = {
            title: "Empty App",
            description: "No tables",
            tables: [],
            pages: [],
            enums: [],
            codeunits: [],
        };
        expect(() => ALGenerator.generateSpec(bp)).not.toThrow();
        const spec = ALGenerator.generateSpec(bp);
        expect(spec).toContain("Empty App");
    });
});
