import { describe, it, expect, beforeEach } from "vitest";
import {
    createEmptyRegistry,
    getOrAssignId,
    getOrAssignFieldId,
    resolveDefaultIdStart,
} from "../id-registry";
import type { IdRegistry, ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

// ─────────────────────────────────────────────────────────────
// 1. createEmptyRegistry
// ─────────────────────────────────────────────────────────────
describe("createEmptyRegistry", () => {
    it("sets nextId to the given start value", () => {
        const reg = createEmptyRegistry(50100);
        expect(reg.nextId).toBe(50100);
    });

    it("starts with all buckets empty", () => {
        const reg = createEmptyRegistry(50100);
        expect(Object.keys(reg.tables)).toHaveLength(0);
        expect(Object.keys(reg.pages)).toHaveLength(0);
        expect(Object.keys(reg.codeunits)).toHaveLength(0);
        expect(Object.keys(reg.enums)).toHaveLength(0);
        expect(Object.keys(reg.fields)).toHaveLength(0);
    });

    it("works with a custom start value other than 50100", () => {
        const reg = createEmptyRegistry(60000);
        expect(reg.nextId).toBe(60000);
    });
});

// ─────────────────────────────────────────────────────────────
// 2. getOrAssignId — same key returns same ID
// ─────────────────────────────────────────────────────────────
describe("getOrAssignId", () => {
    let reg: IdRegistry;

    beforeEach(() => {
        reg = createEmptyRegistry(50100);
    });

    it("returns the same ID for the same key called twice", () => {
        const id1 = getOrAssignId(reg, "tables", "Customer");
        const id2 = getOrAssignId(reg, "tables", "Customer");
        expect(id1).toBe(id2);
    });

    it("assigns a new ID for a different key", () => {
        const id1 = getOrAssignId(reg, "tables", "Customer");
        const id2 = getOrAssignId(reg, "tables", "Vendor");
        expect(id2).not.toBe(id1);
    });

    it("increments nextId after each new assignment", () => {
        const startId = reg.nextId;
        getOrAssignId(reg, "tables", "TableA");
        expect(reg.nextId).toBe(startId + 1);
        getOrAssignId(reg, "tables", "TableB");
        expect(reg.nextId).toBe(startId + 2);
    });

    it("does not increment nextId on a repeat call for existing key", () => {
        getOrAssignId(reg, "tables", "Customer");
        const nextIdAfterFirst = reg.nextId;
        getOrAssignId(reg, "tables", "Customer");
        expect(reg.nextId).toBe(nextIdAfterFirst);
    });

    it("assigns IDs in separate buckets for different kinds", () => {
        // Both start from nextId so they'll get sequential IDs, not the same
        const tableId = getOrAssignId(reg, "tables", "Customer");
        const pageId = getOrAssignId(reg, "pages", "Customer");
        // The IDs are from the same counter so they will be different
        expect(tableId).not.toBe(pageId);
    });
});

// ─────────────────────────────────────────────────────────────
// 3. getOrAssignFieldId — counts 1..N per table
// ─────────────────────────────────────────────────────────────
describe("getOrAssignFieldId", () => {
    let reg: IdRegistry;

    beforeEach(() => {
        reg = createEmptyRegistry(50100);
    });

    it("assigns field IDs starting from 1 for the first field in a table", () => {
        const id = getOrAssignFieldId(reg, "MyTable", "Code", 0);
        expect(id).toBe(1);
    });

    it("assigns sequential IDs for multiple fields in the same table", () => {
        const id1 = getOrAssignFieldId(reg, "MyTable", "Code", 0);
        const id2 = getOrAssignFieldId(reg, "MyTable", "Name", 1);
        const id3 = getOrAssignFieldId(reg, "MyTable", "Amount", 2);
        expect(id1).toBe(1);
        expect(id2).toBe(2);
        expect(id3).toBe(3);
    });

    // ─────────────────────────────────────────────────────────────
    // 4. getOrAssignFieldId — reuses existing assignment
    // ─────────────────────────────────────────────────────────────
    it("reuses the existing ID for an already-assigned field", () => {
        const id1 = getOrAssignFieldId(reg, "MyTable", "Code", 0);
        // Call again with same table + field — should return same ID
        const id2 = getOrAssignFieldId(reg, "MyTable", "Code", 0);
        expect(id1).toBe(id2);
    });

    it("stores the assignment under 'TableName.FieldName' key", () => {
        getOrAssignFieldId(reg, "MyTable", "Code", 0);
        expect(reg.fields["MyTable.Code"]).toBe(1);
    });

    it("field IDs are scoped per table (same field name in different tables gets id 1 in both)", () => {
        const id1 = getOrAssignFieldId(reg, "TableA", "Code", 0);
        const id2 = getOrAssignFieldId(reg, "TableB", "Code", 0);
        expect(id1).toBe(1);
        expect(id2).toBe(1); // Both are first field of their respective table
    });
});

// ─────────────────────────────────────────────────────────────
// 5. resolveDefaultIdStart — priority chain
// ─────────────────────────────────────────────────────────────
describe("resolveDefaultIdStart", () => {
    function makeBp(idRangeFrom?: number): ProposalBlueprint {
        return {
            title: "Test",
            description: "",
            tables: [],
            pages: [],
            enums: [],
            codeunits: [],
            ...(idRangeFrom !== undefined
                ? { appManifest: { id: "x", name: "x", publisher: "x", version: "1.0", idRange: { from: idRangeFrom } } as any }
                : {}),
        };
    }

    it("returns manifest idRange.from when set", () => {
        const bp = makeBp(55000);
        const result = resolveDefaultIdStart(bp);
        expect(result).toBe(55000);
    });

    it("falls back to default 50100 when no manifest idRange and no env var", () => {
        // AL_DEFAULT_ID_START env var is not set in test env → falls back to 50100
        const bp = makeBp();
        const result = resolveDefaultIdStart(bp);
        // The env fallback is ENV_DEFAULT_START = Number(process.env.AL_DEFAULT_ID_START) || 50100
        // In test env, AL_DEFAULT_ID_START is typically not set
        const expected = Number(process.env.AL_DEFAULT_ID_START) || 50100;
        expect(result).toBe(expected);
    });

    it("manifest idRange.from takes priority even if env var is set", () => {
        // Temporarily set env var and confirm manifest wins
        const originalEnv = process.env.AL_DEFAULT_ID_START;
        process.env.AL_DEFAULT_ID_START = "52000";
        try {
            // Note: the module caches ENV_DEFAULT_START at import time,
            // so this test verifies that manifest.idRange.from always wins when present.
            const bp = makeBp(55000);
            const result = resolveDefaultIdStart(bp);
            expect(result).toBe(55000);
        } finally {
            if (originalEnv === undefined) delete process.env.AL_DEFAULT_ID_START;
            else process.env.AL_DEFAULT_ID_START = originalEnv;
        }
    });
});
