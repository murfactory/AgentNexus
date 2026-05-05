# DevOps Test Case Import + AI-Designer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add two new tabs to `/devops` that produce **only Test Case work items** in Azure DevOps: (1) deterministic bulk CSV import with column mapping + idempotent push, (2) AI-Designer chat with Microsoft-Learn grounding that drafts Test Cases and pushes through the same flow.

**Architecture:** Shared canonical `TestCase[]` schema feeds a reusable `DevOpsPushFlow` component (Targets → Preview → Streaming Push → Summary). CSV tab builds the array via parsing + templating. AI tab builds it via `streamText` + `partial-json` from a chat session persisted in new SQL tables. Idempotency via per-title WIQL query. Steps written as `Microsoft.VSTS.TCM.Steps` XML (`ActionStep`, double-quote attributes — REST path).

**Tech Stack:** Next.js 15 App Router, TypeScript, Vercel AI SDK (`streamText`, `stepCountIs`, `tool`), `mssql` (Azure SQL), `papaparse` (NEW), `partial-json`, Radix UI, Tailwind, next-intl (de/en), Vitest.

**Two milestones, each independently shippable:**
- **M1 — CSV Import** (Tasks 1–19): No DB migration needed; ships as a usable bulk-import tab.
- **M2 — AI-Designer** (Tasks 20–30): Adds migration 042 (040+041 already taken by merged Swarm-V3 PRs #250/#251), persisted chat sessions, reuses M1's `DevOpsPushFlow`.

---

## File Structure

**M1 — CSV Import**

```
features/devops/
  components/
    from-csv/
      from-csv-tab.tsx               # State machine: upload → map → targets → templates → push
      csv-upload-block.tsx           # Drag&drop + parse + preview head
      column-mapping-block.tsx       # Canonical-field ↔ CSV-column dropdowns
      targets-block.tsx              # Project / AreaPath / IterationPath / Assignee
      template-config-block.tsx      # Title / Description / Tags templates with live preview
    shared/
      devops-push-flow.tsx           # Preview list → idempotency check → streaming push → summary
      test-case-preview-card.tsx     # One card: title / description / tags / steps table / status badge
  lib/
    test-case-types.ts               # Zod schemas: TestCase, TestCaseStep
    test-steps-xml.ts                # buildStepsXml(steps) — REST-style double-quote ActionStep
    csv-test-case-parser.ts          # CSV string + mapping → TestCase[]
    csv-column-detection.ts          # Header → canonical-field smart defaults
    test-case-templating.ts          # Resolve {placeholder} in title/description/tags
    test-case-tags.ts                # buildTagSlug(...) — slug/dedup/join with semicolons
    __tests__/
      test-steps-xml.test.ts
      csv-test-case-parser.test.ts
      csv-column-detection.test.ts
      test-case-templating.test.ts
      test-case-tags.test.ts

app/api/devops/from-csv/
  template/route.ts                  # GET — sends template CSV
  preview/route.ts                   # POST — CSV+mapping → TestCase[] + WIQL existence
  create/route.ts                    # POST — NDJSON stream: created/skipped/failed/done

shared/lib/services/
  azure-devops-service.ts            # MODIFY: add public findTestCaseIdsByTitles(projectId, areaPath, titles)
```

**M2 — AI-Designer**

```
features/devops/
  components/
    designer/
      designer-tab.tsx               # 3-col layout: sessions / chat / live preview
      designer-sessions-sidebar.tsx
      designer-chat-panel.tsx        # Adapted from features/diagram-generator/components/chat-panel.tsx
      designer-preview-panel.tsx     # Live partial-json render of <test-cases>; edit/discard cards; push button
  lib/
    designer-prompts.ts              # System prompt + few-shot example
    designer-output-parser.ts        # Extract <test-cases>...</test-cases> JSON; partial parse
    designer-types.ts                # DesignerSession / DesignerMessage TS types
    __tests__/
      designer-output-parser.test.ts

shared/lib/db/
  migrations/042_devops_test_designer.sql       # DevOpsTestDesignerSessions + Messages
  devops-test-designer-client.ts                # CRUD: sessions, messages

app/api/devops/test-designer/
  sessions/route.ts                  # GET list, POST create
  sessions/[id]/route.ts             # GET one, DELETE
  sessions/[id]/messages/route.ts    # GET history, POST (streamText + msLearnTools)

messages/
  de.json                            # MODIFY — DevOps.fromCsv.* + DevOps.designer.*
  en.json                            # MODIFY
```

**Modified existing files (both milestones):**

- `features/devops/components/devops-dashboard.tsx` — TabsList grid `grid-cols-2` → `grid-cols-4`, add `from-csv` and `designer` tabs

---

# Milestone 1 — CSV Import

## Task 1: Add papaparse dependency and scaffold folders

**Files:**
- Modify: `package.json`
- Create: `features/devops/components/from-csv/.gitkeep`
- Create: `features/devops/components/shared/.gitkeep`
- Create: `features/devops/lib/__tests__/.gitkeep`

- [ ] **Step 1: Install papaparse**

```bash
npm install papaparse
npm install -D @types/papaparse
```

- [ ] **Step 2: Verify install**

```bash
npm ls papaparse
```

Expected: shows `papaparse@5.x` (or current major).

- [ ] **Step 3: Create empty folders**

```bash
mkdir -p features/devops/components/from-csv features/devops/components/shared features/devops/lib/__tests__
touch features/devops/components/from-csv/.gitkeep features/devops/components/shared/.gitkeep features/devops/lib/__tests__/.gitkeep
```

- [ ] **Step 4: Commit**

```bash
git add package.json package-lock.json features/devops/components/from-csv/.gitkeep features/devops/components/shared/.gitkeep features/devops/lib/__tests__/.gitkeep
git commit -m "chore(devops): add papaparse + scaffold from-csv folders"
```

---

## Task 2: Canonical TestCase Zod schema

**Files:**
- Create: `features/devops/lib/test-case-types.ts`

- [ ] **Step 1: Write the file**

```typescript
import { z } from "zod";

export const TestCaseStepSchema = z.object({
    action: z.string().min(1),
    expected: z.string().min(1),
});

export const TestCaseSchema = z.object({
    testCaseId: z.string().optional(),
    title: z.string().min(1),
    area: z.string().optional(),
    process: z.string().optional(),
    preconditions: z.string().optional(),
    outcome: z.string().optional(),
    source: z.string().optional(),
    steps: z.array(TestCaseStepSchema).min(1),
    tags: z.array(z.string()).optional(),
});

export type TestCase = z.infer<typeof TestCaseSchema>;
export type TestCaseStep = z.infer<typeof TestCaseStepSchema>;

export const CANONICAL_FIELDS = [
    "testCaseId",
    "title",
    "area",
    "process",
    "preconditions",
    "outcome",
    "source",
    "stepNo",
    "action",
    "expected",
] as const;

export type CanonicalField = (typeof CANONICAL_FIELDS)[number];

export const REQUIRED_FIELDS: CanonicalField[] = ["title", "stepNo", "action", "expected"];
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit features/devops/lib/test-case-types.ts
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add features/devops/lib/test-case-types.ts
git commit -m "feat(devops): add canonical TestCase zod schema"
```

---

## Task 3: Steps-XML builder (TDD)

**Files:**
- Create: `features/devops/lib/__tests__/test-steps-xml.test.ts`
- Create: `features/devops/lib/test-steps-xml.ts`

- [ ] **Step 1: Write the failing test**

```typescript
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
```

- [ ] **Step 2: Run test, verify it fails**

```bash
npx vitest run features/devops/lib/__tests__/test-steps-xml.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```typescript
import type { TestCaseStep } from "./test-case-types";

function escapeXml(s: string): string {
    return s.replace(/[<>&'"]/g, (c) => ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        "'": "&apos;",
        "\"": "&quot;",
    }[c]!));
}

/**
 * Build Microsoft.VSTS.TCM.Steps XML for a Test Case.
 *
 * Steps are id=1..N with type=ActionStep. Action goes in the first
 * parameterizedString, Expected in the second. Both wrapped in <P>...</P>
 * (XML-escaped) so DevOps renders them as paragraphs.
 *
 * Use this on the REST path — double-quote attributes are accepted there.
 * (Single-quotes are needed only on the CLI path; we don't use the CLI.)
 */
export function buildStepsXml(steps: TestCaseStep[]): string {
    if (steps.length === 0) return `<steps id="0" last="0"/>`;
    const items = steps
        .map(
            (s, i) => `<step id="${i + 1}" type="ActionStep"><parameterizedString isformatted="true">&lt;P&gt;${escapeXml(s.action)}&lt;/P&gt;</parameterizedString><parameterizedString isformatted="true">&lt;P&gt;${escapeXml(s.expected)}&lt;/P&gt;</parameterizedString><description/></step>`,
        )
        .join("");
    return `<steps id="0" last="${steps.length}">${items}</steps>`;
}
```

- [ ] **Step 4: Run test, verify it passes**

```bash
npx vitest run features/devops/lib/__tests__/test-steps-xml.test.ts
```

Expected: PASS — all 4 tests.

- [ ] **Step 5: Commit**

```bash
git add features/devops/lib/test-steps-xml.ts features/devops/lib/__tests__/test-steps-xml.test.ts
git commit -m "feat(devops): add buildStepsXml for Test Case Microsoft.VSTS.TCM.Steps"
```

---

## Task 4: CSV parser with delimiter + encoding sniffing (TDD)

**Files:**
- Create: `features/devops/lib/__tests__/csv-test-case-parser.test.ts`
- Create: `features/devops/lib/csv-test-case-parser.ts`

- [ ] **Step 1: Write the failing test**

```typescript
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
```

- [ ] **Step 2: Run test, verify it fails**

```bash
npx vitest run features/devops/lib/__tests__/csv-test-case-parser.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```typescript
import Papa from "papaparse";
import type { TestCase, CanonicalField } from "./test-case-types";

export type ColumnMapping = Partial<Record<CanonicalField, string>>;

export interface ParsedCsv {
    header: string[];
    rows: Record<string, string>[];
    delimiter: string;
    encoding: "utf-8" | "cp1252";
}

const STRIP_BOM = (s: string) => s.replace(/^﻿/, "");

function decodeBuffer(buf: Buffer): { text: string; encoding: "utf-8" | "cp1252" } {
    // Try UTF-8 strict (TextDecoder fatal flag rejects malformed sequences).
    try {
        const text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
        return { text, encoding: "utf-8" };
    } catch {
        // Fallback: Windows-1252 (covers most legacy German exports from Excel).
        const text = new TextDecoder("windows-1252").decode(buf);
        return { text, encoding: "cp1252" };
    }
}

export function parseCsvBuffer(buffer: Buffer): ParsedCsv {
    const { text, encoding } = decodeBuffer(buffer);
    const cleanText = STRIP_BOM(text);
    // Papaparse auto-detects delimiter when delimiter:"" and skipEmptyLines.
    const result = Papa.parse<Record<string, string>>(cleanText, {
        header: true,
        skipEmptyLines: true,
        delimiter: "",
        transformHeader: (h) => h.trim(),
    });
    const header = result.meta.fields ?? [];
    const rows = result.data.map((row) => {
        const out: Record<string, string> = {};
        for (const k of Object.keys(row)) out[k] = (row[k] ?? "").toString();
        return out;
    });
    return {
        header,
        rows,
        delimiter: result.meta.delimiter || ",",
        encoding,
    };
}

function pad3(n: number): string {
    return n.toString().padStart(3, "0");
}

/**
 * Group rows by testCaseId (or auto-generate TC-001..TC-NNN when no mapping).
 * Within each group, rows are ordered by numeric stepNo and become Test Case
 * steps. Rows missing action OR expected are skipped silently.
 */
export function groupRowsToTestCases(
    rows: Record<string, string>[],
    mapping: ColumnMapping,
): TestCase[] {
    const groups = new Map<string, { firstRow: Record<string, string>; rows: Record<string, string>[] }>();
    let autoCounter = 0;
    let lastTitle = "";
    let lastAutoId = "";

    for (const row of rows) {
        let id: string;
        if (mapping.testCaseId && row[mapping.testCaseId]?.trim()) {
            id = row[mapping.testCaseId].trim();
        } else {
            // Auto-generate per decision #3: group consecutive rows with same title.
            const title = (mapping.title && row[mapping.title]?.trim()) || "(untitled)";
            if (title !== lastTitle) {
                autoCounter += 1;
                lastAutoId = `TC-${pad3(autoCounter)}`;
                lastTitle = title;
            }
            id = lastAutoId;
        }
        const bucket = groups.get(id) ?? { firstRow: row, rows: [] };
        bucket.rows.push(row);
        groups.set(id, bucket);
    }

    const result: TestCase[] = [];
    for (const [id, { firstRow, rows: groupRows }] of groups) {
        const sorted = [...groupRows].sort((a, b) => {
            const an = mapping.stepNo ? Number(a[mapping.stepNo]) || 0 : 0;
            const bn = mapping.stepNo ? Number(b[mapping.stepNo]) || 0 : 0;
            return an - bn;
        });
        const steps = sorted
            .map((r) => ({
                action: mapping.action ? r[mapping.action]?.trim() ?? "" : "",
                expected: mapping.expected ? r[mapping.expected]?.trim() ?? "" : "",
            }))
            .filter((s) => s.action && s.expected);
        if (steps.length === 0) continue;
        result.push({
            testCaseId: id,
            title: (mapping.title ? firstRow[mapping.title]?.trim() : "") || "(untitled)",
            area: mapping.area ? firstRow[mapping.area]?.trim() || undefined : undefined,
            process: mapping.process ? firstRow[mapping.process]?.trim() || undefined : undefined,
            preconditions: mapping.preconditions ? firstRow[mapping.preconditions]?.trim() || undefined : undefined,
            outcome: mapping.outcome ? firstRow[mapping.outcome]?.trim() || undefined : undefined,
            source: mapping.source ? firstRow[mapping.source]?.trim() || undefined : undefined,
            steps,
        });
    }
    return result;
}
```

- [ ] **Step 4: Run test, verify it passes**

```bash
npx vitest run features/devops/lib/__tests__/csv-test-case-parser.test.ts
```

Expected: PASS — all tests.

- [ ] **Step 5: Commit**

```bash
git add features/devops/lib/csv-test-case-parser.ts features/devops/lib/__tests__/csv-test-case-parser.test.ts
git commit -m "feat(devops): parse CSV with delimiter+encoding sniffing and group rows to test cases"
```

---

## Task 5: Smart column-detection (TDD)

**Files:**
- Create: `features/devops/lib/__tests__/csv-column-detection.test.ts`
- Create: `features/devops/lib/csv-column-detection.ts`

- [ ] **Step 1: Write the failing test**

```typescript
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
```

- [ ] **Step 2: Run test, verify it fails**

```bash
npx vitest run features/devops/lib/__tests__/csv-column-detection.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```typescript
import type { ColumnMapping } from "./csv-test-case-parser";
import type { CanonicalField } from "./test-case-types";

/**
 * Per-canonical-field synonym list. Match is case-insensitive and ignores
 * non-alphanumeric characters (so "Step No." matches "step_no" and "stepno").
 * Order within a list is priority — first match wins.
 */
const SYNONYMS: Record<CanonicalField, string[]> = {
    testCaseId: ["testcaseid", "tcid", "tcnr", "id", "caseid", "tcnumber"],
    title: ["title", "name", "testcasetitle", "testname", "scenario"],
    area: ["area", "fachbereich", "domain", "module"],
    process: ["process", "prozess", "subprocess", "subprozess"],
    preconditions: ["preconditions", "vorbedingungen", "precondition", "voraussetzungen", "setup"],
    outcome: ["expectedoutcome", "outcome", "gesamterwartet", "endergebnis"],
    source: ["source", "quelle", "origin", "reference"],
    stepNo: ["stepno", "stepnumber", "step", "schritt", "schrittnr", "nr", "sequence"],
    action: ["actionbusinesscentral", "action", "aktion", "do", "userdoes", "handlung"],
    expected: ["expectedresult", "expected", "erwartetesergebnis", "erwartet", "result", "ergebnis"],
};

function normalize(s: string): string {
    return s.toLowerCase().replace(/[^a-z0-9]+/gi, "");
}

export function detectColumnMapping(header: string[]): ColumnMapping {
    const normalized = header.map((h) => ({ raw: h, norm: normalize(h) }));
    const mapping: ColumnMapping = {};

    for (const field of Object.keys(SYNONYMS) as CanonicalField[]) {
        const syns = SYNONYMS[field];
        for (const syn of syns) {
            const hit = normalized.find((h) => h.norm === syn);
            if (hit) {
                mapping[field] = hit.raw;
                break;
            }
        }
        if (mapping[field]) continue;
        // Substring fallback: any column whose normalized form contains the
        // first synonym wins (covers "actionbusinesscentral" inside a longer header).
        const partial = normalized.find((h) => h.norm.includes(syns[0]));
        if (partial) mapping[field] = partial.raw;
    }
    return mapping;
}
```

- [ ] **Step 4: Run test, verify it passes**

```bash
npx vitest run features/devops/lib/__tests__/csv-column-detection.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add features/devops/lib/csv-column-detection.ts features/devops/lib/__tests__/csv-column-detection.test.ts
git commit -m "feat(devops): smart column detection for CSV → canonical field mapping"
```

---

## Task 6: Title / Description / Tags template renderer (TDD)

**Files:**
- Create: `features/devops/lib/__tests__/test-case-templating.test.ts`
- Create: `features/devops/lib/test-case-templating.ts`

- [ ] **Step 1: Write the failing test**

```typescript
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
```

- [ ] **Step 2: Run test, verify it fails**

```bash
npx vitest run features/devops/lib/__tests__/test-case-templating.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Implement**

```typescript
import type { TestCase } from "./test-case-types";

export const DEFAULT_TITLE_TEMPLATE = "{testCaseId} - {title}";

export const DEFAULT_DESCRIPTION_TEMPLATE = `<div>
  {testCaseIdLine}
  {areaLine}
  {processLine}
  {preconditionsLine}
  {outcomeLine}
  {sourceLine}
</div>`;

function escapeHtml(s: string): string {
    return s
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function fieldValue(tc: TestCase, key: string): string {
    const v = (tc as unknown as Record<string, string | undefined>)[key];
    return v ?? "";
}

/**
 * Resolve {placeholder} tokens against a TestCase. Unknown tokens are
 * replaced with empty string. Result is whitespace-collapsed and trimmed.
 */
export function renderTitle(template: string, tc: TestCase): string {
    const out = template.replace(/\{(\w+)\}/g, (_, key) => fieldValue(tc, key));
    // Collapse any whitespace runs (incl. newlines) into a single space, then
    // strip stray "- " left over when an empty token sat between separators.
    return out.replace(/\s+/g, " ").replace(/^\s*[-–|/]\s*|\s*[-–|/]\s*$/g, "").trim();
}

/**
 * Resolve description-template lines. Each `{xxxLine}` placeholder expands
 * to a `<p>` paragraph if the underlying field is set, or to "" if not.
 * All field values are HTML-escaped.
 */
export function renderDescription(template: string, tc: TestCase): string {
    const optional = (label: string, value: string | undefined): string =>
        value ? `<p><b>${label}:</b> ${escapeHtml(value)}</p>` : "";
    const lines: Record<string, string> = {
        testCaseIdLine: optional("Test Case ID", tc.testCaseId),
        areaLine: optional("Area", tc.area),
        processLine: optional("Process", tc.process),
        preconditionsLine: optional("Preconditions", tc.preconditions),
        outcomeLine: optional("Expected Outcome", tc.outcome),
        sourceLine: tc.source ? `<p><i>Source: ${escapeHtml(tc.source)}</i></p>` : "",
    };
    let out = template.replace(/\{(\w+)\}/g, (_, key) => lines[key] ?? "");
    // Drop blank lines created by removed sections.
    out = out.replace(/\n\s*\n/g, "\n").replace(/\s+\n/g, "\n");
    return out;
}
```

- [ ] **Step 4: Run test, verify it passes**

```bash
npx vitest run features/devops/lib/__tests__/test-case-templating.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add features/devops/lib/test-case-templating.ts features/devops/lib/__tests__/test-case-templating.test.ts
git commit -m "feat(devops): title and description templating with {placeholder} resolution"
```

---

## Task 7: Tag-slug builder (TDD)

**Files:**
- Create: `features/devops/lib/__tests__/test-case-tags.test.ts`
- Create: `features/devops/lib/test-case-tags.ts`

- [ ] **Step 1: Write the failing test**

```typescript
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
```

- [ ] **Step 2: Run test, verify it fails**

```bash
npx vitest run features/devops/lib/__tests__/test-case-tags.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Implement**

```typescript
import type { TestCase } from "./test-case-types";

export function slugify(s: string): string {
    return s
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

export interface TagsConfig {
    customerSlug?: string;
    domainTag?: string;
}

/**
 * Build the DARCO-style tag list:
 *   [customerSlug, domainTag, idPrefix, areaSlug, processSlug, sourceSlug]
 * Empty entries are dropped, duplicates removed, all values slugified.
 */
export function buildTags(tc: TestCase, cfg: TagsConfig): string[] {
    const idPrefix = tc.testCaseId?.split("-")[0]?.toLowerCase() ?? "";
    const candidates = [
        cfg.customerSlug,
        cfg.domainTag,
        idPrefix,
        tc.area && slugify(tc.area),
        tc.process && slugify(tc.process),
        tc.source && slugify(tc.source),
    ];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const c of candidates) {
        if (!c) continue;
        const slug = slugify(c);
        if (!slug || seen.has(slug)) continue;
        seen.add(slug);
        out.push(slug);
    }
    return out;
}
```

- [ ] **Step 4: Run test, verify it passes**

```bash
npx vitest run features/devops/lib/__tests__/test-case-tags.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add features/devops/lib/test-case-tags.ts features/devops/lib/__tests__/test-case-tags.test.ts
git commit -m "feat(devops): build DARCO-style tag list with slugification and dedup"
```

---

## Task 8: WIQL existence helper on AzureDevOpsService

**Files:**
- Modify: `shared/lib/services/azure-devops-service.ts` (add new public method, no signature changes to existing methods)

- [ ] **Step 1: Add the method**

Insert after the existing `createWorkItem` method (around line 144):

```typescript
    /**
     * Find existing Test Case work items in `projectId` under `areaPath` whose
     * System.Title matches any of `titles`. Returns a Map<title, id>. Used for
     * idempotency — if a title already exists, we skip the create.
     *
     * Implementation note: WIQL "IN" clause is supported but each title must
     * be single-quote-escaped (DevOps quirk: SQL'-style escaping = double the
     * apostrophe). We chunk to 50 titles per query to keep WIQL under the
     * 32k char limit.
     */
    async findTestCaseIdsByTitles(
        projectId: string,
        areaPath: string,
        titles: string[],
    ): Promise<Map<string, number>> {
        const out = new Map<string, number>();
        if (titles.length === 0) return out;
        const chunks: string[][] = [];
        for (let i = 0; i < titles.length; i += 50) chunks.push(titles.slice(i, i + 50));

        for (const chunk of chunks) {
            const inList = chunk.map((t) => `'${t.replace(/'/g, "''")}'`).join(", ");
            const wiql = {
                query: `SELECT [System.Id], [System.Title] FROM WorkItems
                        WHERE [System.WorkItemType] = 'Test Case'
                          AND [System.AreaPath] UNDER '${areaPath.replace(/'/g, "''")}'
                          AND [System.Title] IN (${inList})`,
            };
            const queryRes = await this.fetch(
                `${projectId}/_apis/wit/wiql?api-version=${ADO_API_VERSION}`,
                { method: "POST", body: JSON.stringify(wiql) },
            ) as { workItems?: { id: number }[] };
            const ids = (queryRes.workItems ?? []).map((w) => w.id);
            if (ids.length === 0) continue;
            // Get titles back so we can map id → title
            const detail = await this.fetch(
                `${projectId}/_apis/wit/workitems?ids=${ids.join(",")}&fields=System.Id,System.Title&api-version=${ADO_API_VERSION}`,
            ) as { value: { id: number; fields: { "System.Title": string } }[] };
            for (const item of detail.value) {
                out.set(item.fields["System.Title"], item.id);
            }
        }
        return out;
    }
```

- [ ] **Step 2: Verify type-check passes**

```bash
npx tsc --noEmit
```

Expected: no new errors (existing baseline may have warnings from elsewhere — focus on this file).

- [ ] **Step 3: Commit**

```bash
git add shared/lib/services/azure-devops-service.ts
git commit -m "feat(devops): add findTestCaseIdsByTitles for idempotency check via WIQL IN"
```

---

## Task 9: GET /api/devops/from-csv/template

**Files:**
- Create: `app/api/devops/from-csv/template/route.ts`

- [ ] **Step 1: Write the route**

```typescript
import { requireTileAccess } from "@/shared/lib/auth/tile-access";

export const runtime = "nodejs";

const TEMPLATE_CSV = `Test Case ID;Title;Area;Process;Preconditions;Step No.;Action (Business Central);Expected Result;Expected Outcome;Source
AP-001;Create & Post Purchase Invoice;Finance;Purchasing;Vendor exists; G/L accounts available;1;Open the Purchase Invoice list;The list opens;Invoice posts successfully;Workshop transcript
AP-001;Create & Post Purchase Invoice;Finance;Purchasing;Vendor exists; G/L accounts available;2;Click "+ New" and select vendor;A new invoice draft is created;Invoice posts successfully;Workshop transcript
AP-001;Create & Post Purchase Invoice;Finance;Purchasing;Vendor exists; G/L accounts available;3;Add G/L line, then Post;Posting confirmation appears;Invoice posts successfully;Workshop transcript
`;

export async function GET() {
    const denied = await requireTileAccess("devops");
    if (denied) return denied;
    return new Response(TEMPLATE_CSV, {
        headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="test-cases-template.csv"`,
            "Cache-Control": "no-store",
        },
    });
}
```

- [ ] **Step 2: Smoke-test (optional, dev server)**

If the dev server is running:
```bash
curl -I http://localhost:3000/api/devops/from-csv/template
```
Expected: 401/403 if unauthenticated; 200 with `Content-Disposition: attachment` if logged in as admin.

- [ ] **Step 3: Commit**

```bash
git add app/api/devops/from-csv/template/route.ts
git commit -m "feat(devops): add /api/devops/from-csv/template CSV download"
```

---

## Task 10: POST /api/devops/from-csv/preview

**Files:**
- Create: `app/api/devops/from-csv/preview/route.ts`

- [ ] **Step 1: Write the route**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedDevOpsService, isErrorResponse } from "@/shared/lib/services/devops-auth";
import { parseCsvBuffer, groupRowsToTestCases } from "@/features/devops/lib/csv-test-case-parser";
import { TestCaseSchema } from "@/features/devops/lib/test-case-types";
import { renderTitle, renderDescription } from "@/features/devops/lib/test-case-templating";
import { buildTags } from "@/features/devops/lib/test-case-tags";

export const runtime = "nodejs";
export const maxDuration = 300;

const PreviewBody = z.object({
    csvBase64: z.string().min(1),
    mapping: z.record(z.string(), z.string()),
    titleTemplate: z.string().min(1),
    descriptionTemplate: z.string().min(1),
    customerSlug: z.string().optional(),
    domainTag: z.string().optional(),
    targets: z.object({
        projectId: z.string().min(1),
        areaPath: z.string().min(1),
    }),
});

export async function POST(req: NextRequest) {
    const result = await getAuthenticatedDevOpsService();
    if (isErrorResponse(result)) return result;
    const { service: svc } = result;

    const body = await req.json().catch(() => null);
    const parsed = PreviewBody.safeParse(body);
    if (!parsed.success) {
        return NextResponse.json({ error: "Invalid body", details: parsed.error.issues }, { status: 400 });
    }
    const { csvBase64, mapping, titleTemplate, descriptionTemplate, customerSlug, domainTag, targets } = parsed.data;

    const buffer = Buffer.from(csvBase64, "base64");
    const csv = parseCsvBuffer(buffer);
    const rawTcs = groupRowsToTestCases(csv.rows, mapping);

    // Resolve title/description/tags so the UI can render the final preview.
    const resolved = rawTcs.map((tc) => {
        const title = renderTitle(titleTemplate, tc);
        const description = renderDescription(descriptionTemplate, tc);
        const tags = buildTags(tc, { customerSlug, domainTag });
        return { ...tc, title, description, tags };
    });

    // Validate (titles, steps non-empty)
    const validTcs = resolved.filter((tc) => TestCaseSchema.safeParse(tc).success);

    // Idempotency: WIQL lookup
    const titles = validTcs.map((tc) => tc.title);
    let existing = new Map<string, number>();
    try {
        existing = await svc.findTestCaseIdsByTitles(targets.projectId, targets.areaPath, titles);
    } catch (e) {
        return NextResponse.json(
            { error: `WIQL existence check failed: ${(e as Error).message}` },
            { status: 502 },
        );
    }

    const enriched = validTcs.map((tc) => ({
        ...tc,
        existingId: existing.get(tc.title) ?? null,
    }));

    return NextResponse.json({
        csvMeta: { delimiter: csv.delimiter, encoding: csv.encoding, rowCount: csv.rows.length },
        testCases: enriched,
        skippedCount: rawTcs.length - validTcs.length,
        existingCount: enriched.filter((tc) => tc.existingId !== null).length,
        newCount: enriched.filter((tc) => tc.existingId === null).length,
    });
}
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add app/api/devops/from-csv/preview/route.ts
git commit -m "feat(devops): add /api/devops/from-csv/preview with WIQL idempotency check"
```

---

## Task 11: POST /api/devops/from-csv/create (NDJSON streaming + idempotent)

**Files:**
- Create: `app/api/devops/from-csv/create/route.ts`

- [ ] **Step 1: Write the route**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedDevOpsService, isErrorResponse } from "@/shared/lib/services/devops-auth";
import { TestCaseSchema, type TestCase } from "@/features/devops/lib/test-case-types";
import { buildStepsXml } from "@/features/devops/lib/test-steps-xml";

export const runtime = "nodejs";
export const maxDuration = 600;

const CreateBody = z.object({
    targets: z.object({
        projectId: z.string().min(1),
        areaPath: z.string().min(1),
        iterationPath: z.string().min(1),
        assignee: z.string().optional(),
    }),
    testCases: z.array(z.unknown()),
});

interface ResolvedTestCase extends TestCase {
    description: string;
    tags: string[];
    existingId: number | null;
}

export async function POST(req: NextRequest) {
    const auth = await getAuthenticatedDevOpsService();
    if (isErrorResponse(auth)) return auth;
    const { service: svc } = auth;

    const body = await req.json().catch(() => null);
    const parsed = CreateBody.safeParse(body);
    if (!parsed.success) {
        return NextResponse.json({ error: "Invalid body", details: parsed.error.issues }, { status: 400 });
    }
    const { targets, testCases } = parsed.data;

    const validTcs: ResolvedTestCase[] = [];
    for (const raw of testCases) {
        const r = (raw ?? {}) as Record<string, unknown>;
        const baseParse = TestCaseSchema.safeParse(r);
        if (!baseParse.success) continue;
        validTcs.push({
            ...baseParse.data,
            description: typeof r.description === "string" ? r.description : "",
            tags: Array.isArray(r.tags) ? (r.tags as string[]) : [],
            existingId: typeof r.existingId === "number" ? r.existingId : null,
        });
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
        async start(controller) {
            const send = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
            send({ type: "start", total: validTcs.length });

            // Re-verify idempotency at create time (race-safe)
            let existing = new Map<string, number>();
            try {
                existing = await svc.findTestCaseIdsByTitles(
                    targets.projectId,
                    targets.areaPath,
                    validTcs.map((tc) => tc.title),
                );
            } catch (e) {
                send({ type: "error", message: `WIQL pre-check failed: ${(e as Error).message}` });
                send({ type: "done", created: 0, skipped: 0, failed: validTcs.length });
                controller.close();
                return;
            }

            let created = 0;
            let skipped = 0;
            let failed = 0;
            const createdLinks: { id: number; title: string }[] = [];

            for (const tc of validTcs) {
                const existingId = existing.get(tc.title) ?? tc.existingId ?? null;
                if (existingId !== null) {
                    skipped += 1;
                    send({ type: "skipped", title: tc.title, existingId });
                    continue;
                }

                try {
                    const fields: Record<string, unknown> = {
                        "System.Title": tc.title,
                        "System.AreaPath": targets.areaPath,
                        "System.IterationPath": targets.iterationPath,
                        "System.State": "Design",
                        "System.Description": tc.description,
                        "Microsoft.VSTS.TCM.Steps": buildStepsXml(tc.steps),
                    };
                    if (tc.tags.length > 0) {
                        fields["System.Tags"] = tc.tags.join("; ");
                    }
                    if (targets.assignee) {
                        fields["System.AssignedTo"] = targets.assignee;
                    }

                    const wi = await svc.createWorkItem(targets.projectId, "Test Case", fields);
                    const id = (wi as { id: number }).id;
                    created += 1;
                    createdLinks.push({ id, title: tc.title });
                    send({ type: "created", title: tc.title, id });
                } catch (e) {
                    failed += 1;
                    send({ type: "failed", title: tc.title, error: (e as Error).message });
                }
            }

            send({ type: "done", created, skipped, failed, createdLinks });
            controller.close();
        },
    });

    return new Response(stream, {
        headers: {
            "Content-Type": "application/x-ndjson; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
        },
    });
}
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add app/api/devops/from-csv/create/route.ts
git commit -m "feat(devops): NDJSON-streaming create endpoint with idempotent skip + step XML"
```

---

## Task 12: i18n strings for from-csv

**Files:**
- Modify: `messages/de.json`
- Modify: `messages/en.json`

- [ ] **Step 1: Add German strings**

Find the existing `"DevOps"` key in `messages/de.json` and add the `fromCsv` sub-tree (preserve existing keys around it):

```json
"DevOps": {
  "...existing keys...": "...",
  "fromCsv": {
    "tabLabel": "Test Cases aus CSV",
    "noticeTitle": "Nur Work-Item-Typ \"Test Case\"",
    "noticeBody": "Dieser Tab erzeugt ausschließlich Test Cases mit Steps. Für Hierarchien (Epic/Feature/Story) nutze \"Aus Dokument anlegen\".",
    "step1Title": "1. CSV hochladen",
    "step1Drop": "Datei hier ablegen oder klicken",
    "step1Template": "Vorlage herunterladen",
    "step1Detected": "Erkannt: {delimiter} als Trenner, Encoding {encoding}, {rows} Zeilen",
    "step2Title": "2. Spalten zuordnen",
    "step2Required": "Pflichtfeld — bitte zuordnen",
    "step3Title": "3. Ziele in Azure DevOps",
    "step3Project": "Projekt",
    "step3Area": "Area Path",
    "step3Iteration": "Iteration Path",
    "step3Assignee": "Assignee (Email, optional)",
    "step4Title": "4. Templates",
    "step4TitleTemplate": "Titel-Template",
    "step4DescriptionTemplate": "Description-Template (HTML)",
    "step4CustomerSlug": "Customer-Slug (für Tags)",
    "step4DomainTag": "Domain-Tag (z.B. finance-bc)",
    "step5Title": "5. Vorschau & Push",
    "step5Reviewed": "Ich habe die Vorschau geprüft",
    "step5PushButton": "Test Cases anlegen ({newCount} neu, {existingCount} existieren bereits)",
    "step5Existing": "Wird übersprungen — existiert bereits als #{id}",
    "step5StepsHeader": "Schritt | Aktion | Erwartetes Ergebnis",
    "step6Created": "Erstellt: #{id}",
    "step6Failed": "Fehlgeschlagen: {error}",
    "step6Skipped": "Übersprungen — #{id}",
    "step7Title": "Fertig",
    "step7Summary": "{created} erstellt, {skipped} übersprungen, {failed} fehlgeschlagen",
    "step7Reset": "Neue CSV importieren"
  }
}
```

- [ ] **Step 2: Add English strings**

Mirror the same keys in `messages/en.json` (translate values to English; keep placeholders intact).

- [ ] **Step 3: Verify JSON parses**

```bash
node -e "JSON.parse(require('fs').readFileSync('messages/de.json','utf8')); JSON.parse(require('fs').readFileSync('messages/en.json','utf8')); console.log('OK')"
```

Expected: `OK`.

- [ ] **Step 4: Commit**

```bash
git add messages/de.json messages/en.json
git commit -m "i18n(devops): add fromCsv strings de+en"
```

---

## Task 13: Shared <TestCasePreviewCard /> component

**Files:**
- Create: `features/devops/components/shared/test-case-preview-card.tsx`

- [ ] **Step 1: Write the component**

```typescript
"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, CheckCircle2, AlertTriangle, Loader2 } from "lucide-react";
import type { TestCase } from "../../lib/test-case-types";

export type CardStatus =
    | { kind: "pending" }
    | { kind: "skipped"; existingId: number }
    | { kind: "creating" }
    | { kind: "created"; id: number }
    | { kind: "failed"; error: string };

export interface TestCasePreviewCardProps {
    testCase: TestCase & { description?: string; tags?: string[] };
    status: CardStatus;
    workItemUrl?: (id: number) => string;
}

export function TestCasePreviewCard({ testCase, status, workItemUrl }: TestCasePreviewCardProps) {
    const [open, setOpen] = useState(false);

    const isSkipped = status.kind === "skipped";
    const opacity = isSkipped ? "opacity-60" : "opacity-100";

    return (
        <div className={`rounded-md border border-[#2d3136] bg-[#111827] p-3 text-sm ${opacity}`}>
            <div className="flex items-start justify-between gap-3">
                <button
                    onClick={() => setOpen((v) => !v)}
                    className="flex flex-1 items-start gap-2 text-left"
                >
                    {open ? (
                        <ChevronDown className="mt-0.5 h-4 w-4 text-slate-400" />
                    ) : (
                        <ChevronRight className="mt-0.5 h-4 w-4 text-slate-400" />
                    )}
                    <div className="flex-1">
                        <div className="font-medium text-white">{testCase.title}</div>
                        <div className="text-xs text-slate-500">
                            {testCase.steps.length} Schritte
                            {testCase.tags && testCase.tags.length > 0 && ` · ${testCase.tags.join("; ")}`}
                        </div>
                    </div>
                </button>
                <StatusBadge status={status} workItemUrl={workItemUrl} />
            </div>

            {open && (
                <div className="mt-3 space-y-3 border-t border-[#2d3136] pt-3">
                    {testCase.description && (
                        <div className="prose prose-invert prose-sm max-w-none rounded bg-[#0B1120] p-2 text-slate-300"
                             dangerouslySetInnerHTML={{ __html: testCase.description }} />
                    )}
                    <table className="w-full text-xs">
                        <thead className="text-slate-500">
                            <tr>
                                <th className="w-8 text-left">#</th>
                                <th className="text-left">Aktion</th>
                                <th className="text-left">Erwartetes Ergebnis</th>
                            </tr>
                        </thead>
                        <tbody className="text-slate-200">
                            {testCase.steps.map((s, i) => (
                                <tr key={i} className="border-t border-[#2d3136]">
                                    <td className="py-1 align-top">{i + 1}</td>
                                    <td className="py-1 align-top">{s.action}</td>
                                    <td className="py-1 align-top">{s.expected}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}

function StatusBadge({ status, workItemUrl }: { status: CardStatus; workItemUrl?: (id: number) => string }) {
    if (status.kind === "skipped") {
        const href = workItemUrl?.(status.existingId);
        const inner = (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-200">
                Existiert · #{status.existingId}
            </span>
        );
        return href ? <a href={href} target="_blank" rel="noreferrer">{inner}</a> : inner;
    }
    if (status.kind === "creating") {
        return (
            <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/10 px-2 py-0.5 text-xs text-cyan-200">
                <Loader2 className="h-3 w-3 animate-spin" />
                Erstelle…
            </span>
        );
    }
    if (status.kind === "created") {
        const href = workItemUrl?.(status.id);
        const inner = (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-200">
                <CheckCircle2 className="h-3 w-3" />
                Erstellt · #{status.id}
            </span>
        );
        return href ? <a href={href} target="_blank" rel="noreferrer">{inner}</a> : inner;
    }
    if (status.kind === "failed") {
        return (
            <span title={status.error} className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-xs text-rose-200">
                <AlertTriangle className="h-3 w-3" />
                Fehler
            </span>
        );
    }
    return (
        <span className="inline-flex items-center gap-1 rounded-full border border-slate-600 bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
            Bereit
        </span>
    );
}
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add features/devops/components/shared/test-case-preview-card.tsx
git commit -m "feat(devops): TestCasePreviewCard with status badge + steps table"
```

---

## Task 14: Shared <DevOpsPushFlow /> component (Targets + Preview + Push + Summary)

**Files:**
- Create: `features/devops/components/shared/devops-push-flow.tsx`

- [ ] **Step 1: Write the component**

```typescript
"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Send } from "lucide-react";
import type { TestCase } from "../../lib/test-case-types";
import { TestCasePreviewCard, type CardStatus } from "./test-case-preview-card";

type EnrichedTestCase = TestCase & {
    description?: string;
    tags?: string[];
    existingId?: number | null;
};

export interface DevOpsTargets {
    projectId: string;
    areaPath: string;
    iterationPath: string;
    assignee?: string;
}

interface ProjectOption { id: string; name: string }
interface AreaNode { name: string; path: string; children?: AreaNode[] }

export interface DevOpsPushFlowProps {
    testCases: EnrichedTestCase[];
    /** Org slug for building work-item URLs (`https://dev.azure.com/{org}/{project}/_workitems/edit/{id}`). */
    orgUrlSlug?: string;
    /** Called once a successful push completes so the parent can reset its state. */
    onPushComplete?: (summary: { created: number; skipped: number; failed: number }) => void;
}

interface PushEvent {
    type: "start" | "skipped" | "creating" | "created" | "failed" | "error" | "done";
    title?: string;
    id?: number;
    existingId?: number;
    error?: string;
    message?: string;
    created?: number;
    skipped?: number;
    failed?: number;
    total?: number;
}

export function DevOpsPushFlow({ testCases, orgUrlSlug, onPushComplete }: DevOpsPushFlowProps) {
    const [projects, setProjects] = useState<ProjectOption[]>([]);
    const [areas, setAreas] = useState<AreaNode[]>([]);
    const [iterations, setIterations] = useState<AreaNode[]>([]);
    const [targets, setTargets] = useState<DevOpsTargets>({
        projectId: "",
        areaPath: "",
        iterationPath: "",
        assignee: "",
    });
    const [reviewed, setReviewed] = useState(false);
    const [pushing, setPushing] = useState(false);
    const [statuses, setStatuses] = useState<Record<string, CardStatus>>({});
    const [summary, setSummary] = useState<{ created: number; skipped: number; failed: number } | null>(null);

    useEffect(() => {
        fetch("/api/devops/projects").then((r) => r.json()).then(setProjects).catch(console.error);
    }, []);

    useEffect(() => {
        if (!targets.projectId) return;
        fetch(`/api/devops/areas?projectId=${targets.projectId}`).then((r) => r.json()).then(setAreas).catch(console.error);
        fetch(`/api/devops/iterations?projectId=${targets.projectId}`).then((r) => r.json()).then(setIterations).catch(console.error);
    }, [targets.projectId]);

    const flatNodes = (nodes: AreaNode[]): AreaNode[] => nodes.flatMap((n) => [n, ...flatNodes(n.children ?? [])]);

    const workItemUrl = useMemo(() => {
        if (!orgUrlSlug || !targets.projectId) return undefined;
        const project = projects.find((p) => p.id === targets.projectId);
        return (id: number) =>
            `https://dev.azure.com/${orgUrlSlug}/${encodeURIComponent(project?.name ?? "")}/_workitems/edit/${id}`;
    }, [orgUrlSlug, targets.projectId, projects]);

    const newCount = testCases.filter((tc) => !tc.existingId).length;
    const existingCount = testCases.filter((tc) => tc.existingId).length;
    const canPush = !pushing && reviewed && targets.projectId && targets.areaPath && targets.iterationPath && newCount > 0;

    async function handlePush() {
        setPushing(true);
        setStatuses({});
        setSummary(null);

        const resp = await fetch("/api/devops/from-csv/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ targets, testCases }),
        });
        if (!resp.ok || !resp.body) {
            alert(`Push fehlgeschlagen: HTTP ${resp.status}`);
            setPushing(false);
            return;
        }
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";
            for (const line of lines) {
                if (!line.trim()) continue;
                try {
                    const evt = JSON.parse(line) as PushEvent;
                    if (evt.type === "skipped" && evt.title && evt.existingId !== undefined) {
                        setStatuses((s) => ({ ...s, [evt.title!]: { kind: "skipped", existingId: evt.existingId! } }));
                    } else if (evt.type === "created" && evt.title && evt.id !== undefined) {
                        setStatuses((s) => ({ ...s, [evt.title!]: { kind: "created", id: evt.id! } }));
                    } else if (evt.type === "failed" && evt.title) {
                        setStatuses((s) => ({ ...s, [evt.title!]: { kind: "failed", error: evt.error ?? "Unbekannt" } }));
                    } else if (evt.type === "done") {
                        const sum = { created: evt.created ?? 0, skipped: evt.skipped ?? 0, failed: evt.failed ?? 0 };
                        setSummary(sum);
                        onPushComplete?.(sum);
                    }
                } catch {
                    /* skip malformed line */
                }
            }
        }
        setPushing(false);
    }

    return (
        <div className="space-y-6">
            <section className="rounded-md border border-[#2d3136] bg-[#0B1120] p-4">
                <h3 className="mb-3 text-sm font-medium text-slate-200">Ziele in Azure DevOps</h3>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <label className="flex flex-col gap-1 text-xs">
                        <span className="text-slate-400">Projekt</span>
                        <select
                            value={targets.projectId}
                            onChange={(e) => setTargets((t) => ({ ...t, projectId: e.target.value, areaPath: "", iterationPath: "" }))}
                            className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 text-white"
                        >
                            <option value="">— wählen —</option>
                            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                        <span className="text-slate-400">Area Path</span>
                        <select
                            value={targets.areaPath}
                            onChange={(e) => setTargets((t) => ({ ...t, areaPath: e.target.value }))}
                            disabled={!targets.projectId}
                            className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 text-white disabled:opacity-50"
                        >
                            <option value="">— wählen —</option>
                            {flatNodes(areas).map((n) => <option key={n.path} value={n.path}>{n.path}</option>)}
                        </select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                        <span className="text-slate-400">Iteration Path</span>
                        <select
                            value={targets.iterationPath}
                            onChange={(e) => setTargets((t) => ({ ...t, iterationPath: e.target.value }))}
                            disabled={!targets.projectId}
                            className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 text-white disabled:opacity-50"
                        >
                            <option value="">— wählen —</option>
                            {flatNodes(iterations).map((n) => <option key={n.path} value={n.path}>{n.path}</option>)}
                        </select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                        <span className="text-slate-400">Assignee (Email, optional)</span>
                        <input
                            value={targets.assignee ?? ""}
                            onChange={(e) => setTargets((t) => ({ ...t, assignee: e.target.value }))}
                            placeholder="vorname.nachname@firma.de"
                            className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 text-white"
                        />
                    </label>
                </div>
            </section>

            <section>
                <h3 className="mb-3 text-sm font-medium text-slate-200">
                    Vorschau ({newCount} neu, {existingCount} existieren bereits)
                </h3>
                <div className="space-y-2">
                    {testCases.map((tc, i) => {
                        const status: CardStatus =
                            statuses[tc.title] ??
                            (tc.existingId ? { kind: "skipped", existingId: tc.existingId } : { kind: "pending" });
                        return (
                            <TestCasePreviewCard
                                key={`${tc.title}-${i}`}
                                testCase={tc}
                                status={status}
                                workItemUrl={workItemUrl}
                            />
                        );
                    })}
                </div>
            </section>

            <section className="sticky bottom-0 -mx-4 border-t border-[#2d3136] bg-[#0B1120] p-4">
                <label className="mb-3 flex cursor-pointer items-center gap-2 text-sm text-slate-200">
                    <input
                        type="checkbox"
                        checked={reviewed}
                        onChange={(e) => setReviewed(e.target.checked)}
                        className="accent-cyan-500"
                    />
                    Ich habe die Vorschau geprüft
                </label>
                <button
                    onClick={handlePush}
                    disabled={!canPush}
                    className="inline-flex items-center gap-2 rounded-md bg-cyan-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-cyan-500 disabled:opacity-40"
                >
                    {pushing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    Test Cases anlegen ({newCount} neu, {existingCount} existieren bereits)
                </button>
                {summary && (
                    <div className="mt-3 rounded border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-sm text-emerald-200">
                        Fertig: {summary.created} erstellt, {summary.skipped} übersprungen, {summary.failed} fehlgeschlagen.
                    </div>
                )}
            </section>
        </div>
    );
}
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add features/devops/components/shared/devops-push-flow.tsx
git commit -m "feat(devops): shared DevOpsPushFlow with sticky review-gate + NDJSON streaming"
```

---

## Task 15: <FromCsvTab /> orchestrator + sub-blocks

**Files:**
- Create: `features/devops/components/from-csv/csv-upload-block.tsx`
- Create: `features/devops/components/from-csv/column-mapping-block.tsx`
- Create: `features/devops/components/from-csv/template-config-block.tsx`
- Create: `features/devops/components/from-csv/from-csv-tab.tsx`

- [ ] **Step 1: Write csv-upload-block.tsx**

```typescript
"use client";

import { useRef, useState } from "react";
import { Upload, FileText, Download } from "lucide-react";
import { parseCsvBuffer, type ParsedCsv } from "../../lib/csv-test-case-parser";

export interface CsvUploadBlockProps {
    onParsed: (parsed: ParsedCsv, base64: string, filename: string) => void;
}

export function CsvUploadBlock({ onParsed }: CsvUploadBlockProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [filename, setFilename] = useState<string | null>(null);
    const [meta, setMeta] = useState<{ delimiter: string; encoding: string; rows: number } | null>(null);

    async function handleFile(file: File) {
        const buf = Buffer.from(await file.arrayBuffer());
        const parsed = parseCsvBuffer(buf);
        const base64 = buf.toString("base64");
        setFilename(file.name);
        setMeta({ delimiter: parsed.delimiter, encoding: parsed.encoding, rows: parsed.rows.length });
        onParsed(parsed, base64, file.name);
    }

    return (
        <section className="rounded-md border border-[#2d3136] bg-[#0B1120] p-4">
            <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-medium text-slate-200">1. CSV hochladen</h3>
                <a
                    href="/api/devops/from-csv/template"
                    download
                    className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300"
                >
                    <Download className="h-3 w-3" /> Vorlage herunterladen
                </a>
            </div>
            <button
                onClick={() => inputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); }}
                onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files[0];
                    if (file) handleFile(file);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-md border-2 border-dashed border-[#2d3136] bg-[#111827] px-4 py-8 text-sm text-slate-400 transition hover:border-cyan-500 hover:text-cyan-300"
            >
                {filename ? <FileText className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
                {filename ?? "Datei hier ablegen oder klicken"}
            </button>
            <input
                ref={inputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
            />
            {meta && (
                <div className="mt-2 text-xs text-slate-500">
                    Erkannt: <span className="text-slate-300">"{meta.delimiter}"</span> als Trenner,
                    Encoding <span className="text-slate-300">{meta.encoding}</span>,
                    <span className="text-slate-300"> {meta.rows}</span> Zeilen.
                </div>
            )}
        </section>
    );
}
```

- [ ] **Step 2: Write column-mapping-block.tsx**

```typescript
"use client";

import { CANONICAL_FIELDS, REQUIRED_FIELDS, type CanonicalField } from "../../lib/test-case-types";
import type { ColumnMapping } from "../../lib/csv-test-case-parser";

export interface ColumnMappingBlockProps {
    header: string[];
    mapping: ColumnMapping;
    onChange: (m: ColumnMapping) => void;
}

const FIELD_LABELS: Record<CanonicalField, string> = {
    testCaseId: "Test Case ID (optional)",
    title: "Title",
    area: "Area (optional)",
    process: "Process (optional)",
    preconditions: "Preconditions (optional)",
    outcome: "Expected Outcome (optional)",
    source: "Source (optional)",
    stepNo: "Step Nr.",
    action: "Aktion",
    expected: "Erwartetes Ergebnis",
};

export function ColumnMappingBlock({ header, mapping, onChange }: ColumnMappingBlockProps) {
    return (
        <section className="rounded-md border border-[#2d3136] bg-[#0B1120] p-4">
            <h3 className="mb-3 text-sm font-medium text-slate-200">2. Spalten zuordnen</h3>
            <div className="space-y-2">
                {CANONICAL_FIELDS.map((field) => {
                    const required = REQUIRED_FIELDS.includes(field);
                    const value = mapping[field] ?? "";
                    const missing = required && !value;
                    return (
                        <div key={field} className="grid grid-cols-2 items-center gap-3">
                            <label className={`text-xs ${missing ? "text-rose-300" : "text-slate-300"}`}>
                                {FIELD_LABELS[field]}
                                {required && <span className="ml-1 text-rose-400">*</span>}
                            </label>
                            <select
                                value={value}
                                onChange={(e) => onChange({ ...mapping, [field]: e.target.value || undefined })}
                                className={`rounded border bg-[#111827] px-2 py-1 text-xs text-white ${missing ? "border-rose-500/50" : "border-[#2d3136]"}`}
                            >
                                <option value="">— nicht zuordnen —</option>
                                {header.map((h) => <option key={h} value={h}>{h}</option>)}
                            </select>
                        </div>
                    );
                })}
            </div>
        </section>
    );
}
```

- [ ] **Step 3: Write template-config-block.tsx**

```typescript
"use client";

import { DEFAULT_TITLE_TEMPLATE, DEFAULT_DESCRIPTION_TEMPLATE, renderTitle } from "../../lib/test-case-templating";
import type { TestCase } from "../../lib/test-case-types";

export interface TemplateConfig {
    titleTemplate: string;
    descriptionTemplate: string;
    customerSlug: string;
    domainTag: string;
}

export const DEFAULT_TEMPLATE_CONFIG: TemplateConfig = {
    titleTemplate: DEFAULT_TITLE_TEMPLATE,
    descriptionTemplate: DEFAULT_DESCRIPTION_TEMPLATE,
    customerSlug: "",
    domainTag: "",
};

export interface TemplateConfigBlockProps {
    config: TemplateConfig;
    sampleTestCase: TestCase | null;
    onChange: (c: TemplateConfig) => void;
}

export function TemplateConfigBlock({ config, sampleTestCase, onChange }: TemplateConfigBlockProps) {
    const livePreview = sampleTestCase ? renderTitle(config.titleTemplate, sampleTestCase) : "";
    return (
        <section className="rounded-md border border-[#2d3136] bg-[#0B1120] p-4">
            <h3 className="mb-3 text-sm font-medium text-slate-200">4. Templates</h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs">
                    <span className="text-slate-400">Titel-Template</span>
                    <input
                        value={config.titleTemplate}
                        onChange={(e) => onChange({ ...config, titleTemplate: e.target.value })}
                        className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 text-white"
                    />
                    {livePreview && <span className="text-[10px] text-slate-500">Beispiel: <span className="text-slate-300">{livePreview}</span></span>}
                </label>
                <label className="flex flex-col gap-1 text-xs">
                    <span className="text-slate-400">Customer-Slug</span>
                    <input
                        value={config.customerSlug}
                        onChange={(e) => onChange({ ...config, customerSlug: e.target.value })}
                        placeholder="darco-uk"
                        className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 text-white"
                    />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                    <span className="text-slate-400">Domain-Tag</span>
                    <input
                        value={config.domainTag}
                        onChange={(e) => onChange({ ...config, domainTag: e.target.value })}
                        placeholder="finance-bc"
                        className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 text-white"
                    />
                </label>
                <label className="md:col-span-2 flex flex-col gap-1 text-xs">
                    <span className="text-slate-400">Description-Template (HTML)</span>
                    <textarea
                        value={config.descriptionTemplate}
                        onChange={(e) => onChange({ ...config, descriptionTemplate: e.target.value })}
                        rows={6}
                        className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 font-mono text-[11px] text-white"
                    />
                </label>
            </div>
        </section>
    );
}
```

- [ ] **Step 4: Write from-csv-tab.tsx**

```typescript
"use client";

import { useState } from "react";
import { Loader2, AlertCircle } from "lucide-react";
import { CsvUploadBlock } from "./csv-upload-block";
import { ColumnMappingBlock } from "./column-mapping-block";
import { TemplateConfigBlock, DEFAULT_TEMPLATE_CONFIG, type TemplateConfig } from "./template-config-block";
import { DevOpsPushFlow } from "../shared/devops-push-flow";
import { detectColumnMapping } from "../../lib/csv-column-detection";
import type { ColumnMapping, ParsedCsv } from "../../lib/csv-test-case-parser";
import type { TestCase } from "../../lib/test-case-types";
import { REQUIRED_FIELDS } from "../../lib/test-case-types";

type EnrichedTC = TestCase & { description: string; tags: string[]; existingId: number | null };

export function FromCsvTab() {
    const [csv, setCsv] = useState<ParsedCsv | null>(null);
    const [csvBase64, setCsvBase64] = useState<string>("");
    const [mapping, setMapping] = useState<ColumnMapping>({});
    const [templateConfig, setTemplateConfig] = useState<TemplateConfig>(DEFAULT_TEMPLATE_CONFIG);
    const [previewProjectId, setPreviewProjectId] = useState("");
    const [previewAreaPath, setPreviewAreaPath] = useState("");
    const [enriched, setEnriched] = useState<EnrichedTC[] | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function onCsvParsed(parsed: ParsedCsv, base64: string) {
        setCsv(parsed);
        setCsvBase64(base64);
        setMapping(detectColumnMapping(parsed.header));
        setEnriched(null);
        setError(null);
    }

    const requiredOk = REQUIRED_FIELDS.every((f) => mapping[f]);
    const canPreview = !!csv && requiredOk && !!previewProjectId && !!previewAreaPath && !loading;

    async function handlePreview() {
        if (!csv) return;
        setLoading(true);
        setError(null);
        try {
            const resp = await fetch("/api/devops/from-csv/preview", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    csvBase64,
                    mapping,
                    titleTemplate: templateConfig.titleTemplate,
                    descriptionTemplate: templateConfig.descriptionTemplate,
                    customerSlug: templateConfig.customerSlug || undefined,
                    domainTag: templateConfig.domainTag || undefined,
                    targets: { projectId: previewProjectId, areaPath: previewAreaPath },
                }),
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error ?? `HTTP ${resp.status}`);
            setEnriched(data.testCases as EnrichedTC[]);
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="space-y-4">
            <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-100">
                <strong>Nur Work-Item-Typ "Test Case".</strong> Dieser Tab erzeugt ausschließlich Test Cases mit Steps —
                keine Epics/Features/Stories. Für Hierarchien nutze "Aus Dokument anlegen".
            </div>

            <CsvUploadBlock onParsed={onCsvParsed} />

            {csv && (
                <>
                    <ColumnMappingBlock header={csv.header} mapping={mapping} onChange={setMapping} />

                    <section className="rounded-md border border-[#2d3136] bg-[#0B1120] p-4">
                        <h3 className="mb-3 text-sm font-medium text-slate-200">3. Ziele für Idempotenz-Vorab-Check</h3>
                        <p className="mb-2 text-xs text-slate-500">
                            Brauchen wir um zu prüfen welche Test Cases bereits existieren. Wir wählen sie
                            unten in der Push-Phase nochmal final.
                        </p>
                        <div className="grid grid-cols-2 gap-3">
                            <input
                                placeholder="Project-ID"
                                value={previewProjectId}
                                onChange={(e) => setPreviewProjectId(e.target.value)}
                                className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 text-xs text-white"
                            />
                            <input
                                placeholder="Area-Path z.B. ProjectName\\Finance"
                                value={previewAreaPath}
                                onChange={(e) => setPreviewAreaPath(e.target.value)}
                                className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 text-xs text-white"
                            />
                        </div>
                    </section>

                    <TemplateConfigBlock
                        config={templateConfig}
                        sampleTestCase={null}
                        onChange={setTemplateConfig}
                    />

                    <button
                        onClick={handlePreview}
                        disabled={!canPreview}
                        className="inline-flex items-center gap-2 rounded-md bg-cyan-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-cyan-500 disabled:opacity-40"
                    >
                        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        Vorschau aufbauen
                    </button>

                    {error && (
                        <div className="flex items-start gap-2 rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
                            <AlertCircle className="mt-0.5 h-4 w-4" />
                            {error}
                        </div>
                    )}

                    {enriched && (
                        <DevOpsPushFlow
                            testCases={enriched}
                            orgUrlSlug={process.env.NEXT_PUBLIC_AZURE_DEVOPS_ORG}
                        />
                    )}
                </>
            )}
        </div>
    );
}
```

- [ ] **Step 5: Type-check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add features/devops/components/from-csv/
git commit -m "feat(devops): FromCsvTab orchestrating upload, mapping, templates, preview, push"
```

---

## Task 16: Add CSV tab to DevOpsDashboard

**Files:**
- Modify: `features/devops/components/devops-dashboard.tsx`

- [ ] **Step 1: Update the file**

Replace the file contents with:

```typescript
"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { CopyProjectTab } from "./copy-project-tab";
import { FromDocumentTab } from "./from-document/from-document-tab";
import { FromCsvTab } from "./from-csv/from-csv-tab";
import { usePageTitle } from "@/shared/components/page-title";

export function DevOpsDashboard() {
  usePageTitle("Azure DevOps");
  return (
    <div className="p-6">
      <Tabs defaultValue="copy" className="w-full">
        <TabsList className="grid w-full max-w-3xl grid-cols-3 bg-slate-800 text-slate-400 p-1">
          <TabsTrigger value="copy" className="data-[state=active]:bg-cyan-600 data-[state=active]:text-white">
            Projekt kopieren
          </TabsTrigger>
          <TabsTrigger value="from-document" className="data-[state=active]:bg-cyan-600 data-[state=active]:text-white">
            Aus Dokument anlegen
          </TabsTrigger>
          <TabsTrigger value="from-csv" className="data-[state=active]:bg-cyan-600 data-[state=active]:text-white">
            Test Cases aus CSV
          </TabsTrigger>
        </TabsList>
        <TabsContent value="copy" className="mt-6">
          <CopyProjectTab />
        </TabsContent>
        <TabsContent value="from-document" className="mt-6">
          <FromDocumentTab />
        </TabsContent>
        <TabsContent value="from-csv" className="mt-6">
          <FromCsvTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
```

(Note: M1 ships with 3 tabs; M2 adds the 4th `designer` tab and bumps to `grid-cols-4`.)

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add features/devops/components/devops-dashboard.tsx
git commit -m "feat(devops): wire FromCsvTab into DevOps dashboard (3 tabs)"
```

---

## Task 17: Run full test suite and manual E2E with DARCO CSV

**Files:** none — verification only.

- [ ] **Step 1: Run all unit tests**

```bash
npx vitest run features/devops/lib/__tests__/
```

Expected: all 4 test files pass (steps-xml, csv-parser, column-detection, templating, tags).

- [ ] **Step 2: Start dev server (if not running)**

```bash
npm run dev
```

Wait for "Ready in".

- [ ] **Step 3: Manual smoke test against DARCO CSV**

1. Open `http://localhost:3000/de/devops` (login as admin or with `SKIP_AUTH=true`)
2. Switch to "Test Cases aus CSV" tab
3. Drag `c:\Users\37761\Desktop\Entwicklung\Customers\DarcoUK\Darco_BC_Finance_DevOps_TestCases_Split.csv` onto the upload area
4. Verify column mapping auto-detects all 10 fields
5. Set Project-ID (look up via DevOps UI for `Darco UK`) and Area-Path
6. Click "Vorschau aufbauen" — expect 33 test cases, all with badge "Existiert · #7892..#7924" because they were already created in the prior session
7. Tick "Ich habe die Vorschau geprüft" — push button should remain in skip-only state (newCount=0)
8. ✅ Pipeline = solid

- [ ] **Step 4: If any test case shows as "neu" (would re-create duplicates)**

This is a bug. Investigate WIQL query (`findTestCaseIdsByTitles`) — likely a title-rendering mismatch (e.g. extra whitespace, missing prefix, double dash). Compare exact rendered title against DevOps UI.

- [ ] **Step 5: Commit any fixes from step 4 (if needed) then push the branch + open PR**

```bash
git push -u origin feature/devops-testcase-import-and-designer
gh pr create --title "feat(devops): CSV Test Case Import (M1)" --body "$(cat <<'EOF'
## Summary
- New "Test Cases aus CSV" tab in /devops
- Deterministic bulk import with column mapping, smart defaults, template-based title/description/tags
- Idempotent push via WIQL (skip existing by title under area path)
- NDJSON streaming progress
- Verified end-to-end with DARCO CSV (33 cases all marked as existing — idempotency confirmed)

## Test plan
- [x] Vitest unit tests pass for parser, column detection, templating, tags, steps XML
- [x] DARCO CSV idempotency check returns 33 skipped, 0 created on second run
- [ ] First-time user creates new test cases successfully (manual on staging/prod)
- [ ] Template CSV download works

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

---

# Milestone 2 — AI-Designer

## Task 18: Migration 042 — DevOpsTestDesignerSessions + Messages

> Note: 040 + 041 are already taken by merged Swarm-V3 PRs (`040_swarm_v3_mcp_seeds.sql` from #250, `041_swarm_v3_github_mcp_app_auth.sql` from #251). Pick the next free number — **042** at time of writing. Before committing, double-check no other in-flight branch is also using 042 with `git log --all --name-only -- 'shared/lib/db/migrations/042_*'`.

**Files:**
- Create: `shared/lib/db/migrations/042_devops_test_designer.sql`

- [ ] **Step 1: Write the migration**

```sql
-- =============================================
-- 042: DevOps Test Designer (AI chat sessions for designing Test Cases)
-- Mirror of DiagramSessions/DiagramMessages structure but with parsed_test_cases
-- column on assistant messages so we can resume a session and re-render the
-- last preview without re-parsing the prose.
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('DevOpsTestDesignerSessions') AND type = 'U')
BEGIN
    CREATE TABLE DevOpsTestDesignerSessions (
        id          UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
        user_id     INT NOT NULL,
        title       NVARCHAR(500) NOT NULL DEFAULT N'Neue Designer-Session',
        model       NVARCHAR(200) NOT NULL DEFAULT N'',
        created_at  DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        updated_at  DATETIME2 NOT NULL DEFAULT GETUTCDATE()
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DevOpsTestDesignerSessions_user' AND object_id = OBJECT_ID('DevOpsTestDesignerSessions'))
    CREATE INDEX IX_DevOpsTestDesignerSessions_user ON DevOpsTestDesignerSessions(user_id, updated_at DESC);
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('DevOpsTestDesignerMessages') AND type = 'U')
BEGIN
    CREATE TABLE DevOpsTestDesignerMessages (
        id                  UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
        session_id          UNIQUEIDENTIFIER NOT NULL,
        role                NVARCHAR(20) NOT NULL,
        content             NVARCHAR(MAX) NOT NULL,
        parsed_test_cases   NVARCHAR(MAX) NULL,
        created_at          DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_DevOpsTestDesignerMessages_Session FOREIGN KEY (session_id)
            REFERENCES DevOpsTestDesignerSessions(id) ON DELETE CASCADE
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DevOpsTestDesignerMessages_session' AND object_id = OBJECT_ID('DevOpsTestDesignerMessages'))
    CREATE INDEX IX_DevOpsTestDesignerMessages_session ON DevOpsTestDesignerMessages(session_id, created_at ASC);
GO
```

- [ ] **Step 2: Run migration against prod via /api/migrate**

Per `feedback_migrate_autonomously.md` and `feedback_deploy_prod_directly.md`: skip staging, run directly on prod after the deploy. Hold this step until after merge — the migration runs *after* PR is merged + deployed. Note in PR description.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/db/migrations/042_devops_test_designer.sql
git commit -m "feat(devops): migration 042 — DevOpsTestDesigner sessions+messages tables"
```

---

## Task 19: DB client `devops-test-designer-client.ts`

**Files:**
- Create: `shared/lib/db/devops-test-designer-client.ts`

- [ ] **Step 1: Write the client**

```typescript
import sql from "mssql";
import { getPool } from "./sql-client";

export interface DesignerSession {
    id: string;
    user_id: number;
    title: string;
    model: string;
    created_at: string;
    updated_at: string;
}

export interface DesignerMessage {
    id: string;
    session_id: string;
    role: "user" | "assistant";
    content: string;
    parsed_test_cases: string | null;
    created_at: string;
}

function mapSession(row: Record<string, unknown>): DesignerSession {
    return {
        id: String(row.id),
        user_id: Number(row.user_id),
        title: String(row.title),
        model: String(row.model ?? ""),
        created_at: new Date(row.created_at as string | Date).toISOString(),
        updated_at: new Date(row.updated_at as string | Date).toISOString(),
    };
}

function mapMessage(row: Record<string, unknown>): DesignerMessage {
    return {
        id: String(row.id),
        session_id: String(row.session_id),
        role: row.role === "assistant" ? "assistant" : "user",
        content: String(row.content ?? ""),
        parsed_test_cases: row.parsed_test_cases == null ? null : String(row.parsed_test_cases),
        created_at: new Date(row.created_at as string | Date).toISOString(),
    };
}

export async function listDesignerSessions(userId: number, limit = 200): Promise<DesignerSession[]> {
    const pool = await getPool();
    const res = await pool.request()
        .input("userId", sql.Int, userId)
        .input("lim", sql.Int, limit)
        .query(`SELECT TOP (@lim) * FROM DevOpsTestDesignerSessions WHERE user_id = @userId ORDER BY updated_at DESC`);
    return res.recordset.map(mapSession);
}

export async function createDesignerSession(userId: number, title: string, model: string): Promise<DesignerSession> {
    const pool = await getPool();
    const res = await pool.request()
        .input("userId", sql.Int, userId)
        .input("title", sql.NVarChar, title)
        .input("model", sql.NVarChar, model)
        .query(`INSERT INTO DevOpsTestDesignerSessions (user_id, title, model)
                OUTPUT INSERTED.* VALUES (@userId, @title, @model)`);
    return mapSession(res.recordset[0]);
}

export async function getDesignerSession(id: string, userId: number): Promise<DesignerSession | null> {
    const pool = await getPool();
    const res = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .input("userId", sql.Int, userId)
        .query(`SELECT TOP 1 * FROM DevOpsTestDesignerSessions WHERE id = @id AND user_id = @userId`);
    return res.recordset.length ? mapSession(res.recordset[0]) : null;
}

export async function updateDesignerSession(
    id: string,
    userId: number,
    patch: { title?: string; model?: string },
): Promise<DesignerSession | null> {
    const pool = await getPool();
    const sets: string[] = ["updated_at = GETUTCDATE()"];
    const request = pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .input("userId", sql.Int, userId);
    if (patch.title !== undefined) { sets.push("title = @title"); request.input("title", sql.NVarChar, patch.title); }
    if (patch.model !== undefined) { sets.push("model = @model"); request.input("model", sql.NVarChar, patch.model); }
    const res = await request.query(`UPDATE DevOpsTestDesignerSessions SET ${sets.join(", ")}
                                     OUTPUT INSERTED.* WHERE id = @id AND user_id = @userId`);
    return res.recordset.length ? mapSession(res.recordset[0]) : null;
}

export async function deleteDesignerSession(id: string, userId: number): Promise<boolean> {
    const pool = await getPool();
    const res = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .input("userId", sql.Int, userId)
        .query(`DELETE FROM DevOpsTestDesignerSessions WHERE id = @id AND user_id = @userId`);
    return (res.rowsAffected?.[0] ?? 0) > 0;
}

export async function listDesignerMessages(sessionId: string): Promise<DesignerMessage[]> {
    const pool = await getPool();
    const res = await pool.request()
        .input("sessionId", sql.UniqueIdentifier, sessionId)
        .query(`SELECT * FROM DevOpsTestDesignerMessages WHERE session_id = @sessionId ORDER BY created_at ASC`);
    return res.recordset.map(mapMessage);
}

export async function insertDesignerMessage(
    sessionId: string,
    role: "user" | "assistant",
    content: string,
    parsedTestCases: string | null = null,
): Promise<DesignerMessage> {
    const pool = await getPool();
    const res = await pool.request()
        .input("sessionId", sql.UniqueIdentifier, sessionId)
        .input("role", sql.NVarChar, role)
        .input("content", sql.NVarChar, content)
        .input("parsedTestCases", sql.NVarChar, parsedTestCases)
        .query(`INSERT INTO DevOpsTestDesignerMessages (session_id, role, content, parsed_test_cases)
                OUTPUT INSERTED.* VALUES (@sessionId, @role, @content, @parsedTestCases)`);
    return mapMessage(res.recordset[0]);
}
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/db/devops-test-designer-client.ts
git commit -m "feat(devops): db client for DevOpsTestDesigner sessions+messages"
```

---

## Task 20: Add 'devops' route mapping to tile-access (already maps — verify only)

**Files:** verification only (`shared/lib/auth/tile-access.ts` already maps `/api/devops` → `devops`).

- [ ] **Step 1: Verify mapping**

```bash
grep -n "devops" shared/lib/auth/tile-access.ts
```

Expected: line `"/api/devops": "devops"` exists. The new `/api/devops/test-designer` and `/api/devops/from-csv` routes are auto-covered by the prefix match.

- [ ] **Step 2: No commit needed** (read-only check).

---

## Task 21: Designer prompts + output parser (TDD parser)

**Files:**
- Create: `features/devops/lib/designer-prompts.ts`
- Create: `features/devops/lib/__tests__/designer-output-parser.test.ts`
- Create: `features/devops/lib/designer-output-parser.ts`

- [ ] **Step 1: Write designer-prompts.ts**

```typescript
export const DESIGNER_SYSTEM_PROMPT = `Du bist ein erfahrener Test-Case-Designer für Microsoft Business Central, Dynamics 365 und Azure-Lösungen.

Deine Aufgabe: Aus einer Prozessbeschreibung des Users konkrete, ausführbare Test Cases entwerfen — *ausschließlich* Work-Item-Typ "Test Case", keine Epics/Features/Stories.

Output-Konvention (STRENG einhalten):
- Schreibe optional einleitenden Prosa-Text (max. 3 Sätze).
- Danach genau einen Block:

<test-cases>
[
  {
    "testCaseId": "PO-001",
    "title": "PO-001 - Create Purchase Order",
    "area": "Finance",
    "process": "Purchasing",
    "preconditions": "Vendor exists; G/L accounts available",
    "outcome": "Purchase order is saved as draft",
    "source": "AI-Designer",
    "steps": [
      { "action": "Open the Purchase Orders list", "expected": "List opens with existing orders" },
      { "action": "Click '+ New' and select vendor", "expected": "New PO draft opens with vendor populated" },
      { "action": "Add a G/L line and save", "expected": "PO is saved as draft" }
    ]
  }
]
</test-cases>

- title-Konvention: '{IDPräfix}-{Nr} - {Beschreibung}', z.B. 'PO-001 - Create Purchase Order'.
- Sprache: nutze die Sprache, die der User verwendet (Deutsch ODER Englisch — keine Übersetzung).
- Wenn der User MS-Produkte erwähnt: rufe ZUERST searchMicrosoftLearn mit gut gewählten *englischen* Stichworten auf, lese ggf. einen Treffer mit fetchMicrosoftLearn nach, und nutze die offiziellen Begriffe und Prozessschritte.

Antworte nur mit gültigem JSON innerhalb von <test-cases>...</test-cases> — kein Markdown-Codeblock, keine Kommentare im JSON.`;

export const TITLE_GENERATION_PROMPT = `Generiere einen kurzen prägnanten Titel (max 60 Zeichen) für eine Test-Designer-Session basierend auf dieser ersten User-Anfrage. Antworte nur mit dem Titel, ohne Anführungszeichen.`;
```

- [ ] **Step 2: Write the failing test**

```typescript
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
```

- [ ] **Step 3: Run test, verify it fails**

```bash
npx vitest run features/devops/lib/__tests__/designer-output-parser.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 4: Implement designer-output-parser.ts**

```typescript
import { parse as parsePartial, Allow } from "partial-json";
import { TestCaseSchema, type TestCase } from "./test-case-types";

const OPEN = "<test-cases>";
const CLOSE = "</test-cases>";

/**
 * Extract the JSON payload between <test-cases>...</test-cases>. If the
 * closing tag isn't there yet (streaming), return the partial payload from
 * after the opening tag to the end of input.
 */
export function extractTestCasesBlock(text: string): string | null {
    const start = text.indexOf(OPEN);
    if (start < 0) return null;
    const inner = text.slice(start + OPEN.length);
    const end = inner.indexOf(CLOSE);
    return end >= 0 ? inner.slice(0, end) : inner;
}

/**
 * Best-effort parse of a (possibly partial) JSON array of TestCase objects.
 * Returns only entries that pass schema validation. Used both for streaming
 * partials and for final parses — same code path either way.
 */
export function parsePartialTestCases(json: string): TestCase[] {
    let raw: unknown;
    try {
        raw = parsePartial(json, Allow.ALL);
    } catch {
        return [];
    }
    if (!Array.isArray(raw)) return [];
    const out: TestCase[] = [];
    for (const item of raw) {
        const parsed = TestCaseSchema.safeParse(item);
        if (parsed.success) out.push(parsed.data);
    }
    return out;
}
```

- [ ] **Step 5: Run test, verify it passes**

```bash
npx vitest run features/devops/lib/__tests__/designer-output-parser.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add features/devops/lib/designer-prompts.ts features/devops/lib/designer-output-parser.ts features/devops/lib/__tests__/designer-output-parser.test.ts
git commit -m "feat(devops): designer system prompt + tolerant <test-cases> JSON parser"
```

---

## Task 22: Sessions API — list/create + get/delete

**Files:**
- Create: `app/api/devops/test-designer/sessions/route.ts`
- Create: `app/api/devops/test-designer/sessions/[id]/route.ts`

- [ ] **Step 1: Write sessions/route.ts**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { listDesignerSessions, createDesignerSession } from "@/shared/lib/db/devops-test-designer-client";
import { DEFAULT_CHAT_MODEL } from "@/shared/config/defaults";
import { LEGACY_MODEL_ID } from "@/shared/config/models";

async function resolveUserId() {
    const denied = await requireTileAccess("devops");
    if (denied) return { error: denied };
    const session = await auth();
    if (!session?.user?.email) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    const user = await getUserByEmail(session.user.email);
    if (!user) return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    return { id: user.id };
}

export async function GET() {
    const u = await resolveUserId();
    if ("error" in u) return u.error;
    const sessions = await listDesignerSessions(u.id);
    return NextResponse.json({ sessions, currentUserId: u.id });
}

export async function POST(request: NextRequest) {
    const u = await resolveUserId();
    if ("error" in u) return u.error;
    const body = (await request.json().catch(() => ({}))) as { title?: string; model?: string };
    const title = (body.title ?? "Neue Designer-Session").trim().slice(0, 500) || "Neue Designer-Session";
    const requested = (body.model ?? "").trim();
    const model = requested && requested !== LEGACY_MODEL_ID ? requested : DEFAULT_CHAT_MODEL;
    const created = await createDesignerSession(u.id, title, model);
    return NextResponse.json({ session: created }, { status: 201 });
}
```

- [ ] **Step 2: Write sessions/[id]/route.ts**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    getDesignerSession,
    updateDesignerSession,
    deleteDesignerSession,
} from "@/shared/lib/db/devops-test-designer-client";

async function resolveUserId() {
    const denied = await requireTileAccess("devops");
    if (denied) return { error: denied };
    const session = await auth();
    if (!session?.user?.email) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    const user = await getUserByEmail(session.user.email);
    if (!user) return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    return { id: user.id };
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUserId();
    if ("error" in u) return u.error;
    const { id } = await ctx.params;
    const session = await getDesignerSession(id, u.id);
    if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ session });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUserId();
    if ("error" in u) return u.error;
    const { id } = await ctx.params;
    const body = (await req.json().catch(() => ({}))) as { title?: string; model?: string };
    const updated = await updateDesignerSession(id, u.id, body);
    if (!updated) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ session: updated });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUserId();
    if ("error" in u) return u.error;
    const { id } = await ctx.params;
    const ok = await deleteDesignerSession(id, u.id);
    return NextResponse.json({ ok });
}
```

- [ ] **Step 3: Type-check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add app/api/devops/test-designer/sessions/
git commit -m "feat(devops): designer sessions API (list/create/get/patch/delete)"
```

---

## Task 23: Messages API — streamText + msLearnTools

**Files:**
- Create: `app/api/devops/test-designer/sessions/[id]/messages/route.ts`

- [ ] **Step 1: Write the route**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    getDesignerSession,
    listDesignerMessages,
    insertDesignerMessage,
    updateDesignerSession,
} from "@/shared/lib/db/devops-test-designer-client";
import { DESIGNER_SYSTEM_PROMPT, TITLE_GENERATION_PROMPT } from "@/features/devops/lib/designer-prompts";
import { extractTestCasesBlock, parsePartialTestCases } from "@/features/devops/lib/designer-output-parser";
import { generateCompletion, getVercelAIModel } from "@/shared/lib/ai/ai-service";
import { resolveTileAiConfig } from "@/shared/lib/ai/tile-ai-config";
import { tileAiDisabledResponse } from "@/shared/lib/ai/errors";
import { DEFAULT_CHAT_MODEL } from "@/shared/config/defaults";
import { LEGACY_MODEL_ID } from "@/shared/config/models";
import { msLearnTools } from "@/features/diagram-generator/lib/ms-learn-tool";
import { streamText, stepCountIs } from "ai";

export const runtime = "nodejs";
export const maxDuration = 600;

async function resolveUser() {
    const denied = await requireTileAccess("devops");
    if (denied) return { error: denied };
    const session = await auth();
    if (!session?.user?.email) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    const user = await getUserByEmail(session.user.email);
    if (!user) return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    return { id: user.id };
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUser();
    if ("error" in u) return u.error;
    const { id } = await ctx.params;
    const session = await getDesignerSession(id, u.id);
    if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const messages = await listDesignerMessages(id);
    return NextResponse.json({ messages });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUser();
    if ("error" in u) return u.error;
    const { id } = await ctx.params;
    const session = await getDesignerSession(id, u.id);
    if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const body = (await req.json().catch(() => ({}))) as {
        content?: string;
        model?: string;
        useMsLearn?: boolean;
    };
    const userContent = (body.content ?? "").trim();
    if (!userContent) return NextResponse.json({ error: "content is required" }, { status: 400 });

    const requested = body.model?.trim() || session.model || "";
    const sessionModel = requested && requested !== LEGACY_MODEL_ID ? requested : DEFAULT_CHAT_MODEL;

    const tileCfg = await resolveTileAiConfig("devops");
    if (!tileCfg.enabled) return tileAiDisabledResponse("devops");
    const model = tileCfg.modelIsExplicit ? tileCfg.model : sessionModel;
    const useMsLearn = body.useMsLearn === true;

    await insertDesignerMessage(id, "user", userContent, null);
    const history = await listDesignerMessages(id);
    const isFirstUserMessage = history.filter((m) => m.role === "user").length === 1;

    const msLearnHint = useMsLearn
        ? "\n\nMS-Learn-Tools sind aktiv. Bei Microsoft-Produkten (BC, D365, Azure, Power Platform): rufe ZUERST `searchMicrosoftLearn` auf, lese ggf. mit `fetchMicrosoftLearn` einen Treffer nach, und nutze die offiziellen Begriffe."
        : "";

    const systemPrompt = tileCfg.systemPrompt ?? (DESIGNER_SYSTEM_PROMPT + msLearnHint);
    const chatMessages = history.map((m) => ({ role: m.role, content: m.content }));

    const aiModel = getVercelAIModel(model);
    const result = await streamText({
        model: aiModel as Parameters<typeof streamText>[0]["model"],
        system: systemPrompt,
        messages: chatMessages as NonNullable<Parameters<typeof streamText>[0]["messages"]>,
        tools: useMsLearn ? msLearnTools : undefined,
        stopWhen: useMsLearn ? stepCountIs(6) : undefined,
        ...(typeof tileCfg.temperature === "number" ? { temperature: tileCfg.temperature } : {}),
    });

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
        async start(controller) {
            let fullText = "";
            try {
                for await (const chunk of result.textStream) {
                    fullText += chunk;
                    controller.enqueue(encoder.encode(chunk));
                }
                controller.close();
            } catch (err) {
                controller.error(err);
                return;
            }

            const block = extractTestCasesBlock(fullText);
            const parsedTcs = block ? parsePartialTestCases(block) : [];
            const parsedJson = parsedTcs.length > 0 ? JSON.stringify(parsedTcs) : null;
            await insertDesignerMessage(id, "assistant", fullText, parsedJson);
            await updateDesignerSession(id, u.id, { model });

            if (isFirstUserMessage) {
                (async () => {
                    try {
                        const title = await generateCompletion(
                            model,
                            [{ role: "user", content: `${TITLE_GENERATION_PROMPT}\n\n${userContent}` }],
                        );
                        const clean = title.trim().replace(/^["']|["']$/g, "").slice(0, 60);
                        if (clean) await updateDesignerSession(id, u.id, { title: clean });
                    } catch { /* ignore */ }
                })();
            }
        },
    });

    return new Response(stream, {
        headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
        },
    });
}
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add app/api/devops/test-designer/sessions/[id]/messages/
git commit -m "feat(devops): designer messages API with streamText + MS Learn tools"
```

---

## Task 24: Designer UI — sessions sidebar + chat + live preview + tab orchestrator

**Files:**
- Create: `features/devops/components/designer/designer-sessions-sidebar.tsx`
- Create: `features/devops/components/designer/designer-chat-panel.tsx`
- Create: `features/devops/components/designer/designer-preview-panel.tsx`
- Create: `features/devops/components/designer/designer-tab.tsx`

- [ ] **Step 1: Write designer-sessions-sidebar.tsx**

```typescript
"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { DesignerSession } from "@/shared/lib/db/devops-test-designer-client";

export interface DesignerSessionsSidebarProps {
    activeId: string | null;
    onSelect: (id: string) => void;
}

export function DesignerSessionsSidebar({ activeId, onSelect }: DesignerSessionsSidebarProps) {
    const [sessions, setSessions] = useState<DesignerSession[]>([]);

    async function refresh() {
        const r = await fetch("/api/devops/test-designer/sessions").then((r) => r.json());
        setSessions(r.sessions ?? []);
    }
    useEffect(() => { refresh(); }, []);

    async function createNew() {
        const r = await fetch("/api/devops/test-designer/sessions", { method: "POST", body: JSON.stringify({}) }).then((r) => r.json());
        if (r.session) { await refresh(); onSelect(r.session.id); }
    }

    async function remove(id: string) {
        if (!confirm("Session wirklich löschen?")) return;
        await fetch(`/api/devops/test-designer/sessions/${id}`, { method: "DELETE" });
        await refresh();
        if (activeId === id) onSelect("");
    }

    return (
        <div className="flex h-full w-64 flex-col border-r border-[#2d3136] bg-[#0B1120]">
            <button
                onClick={createNew}
                className="flex items-center gap-2 border-b border-[#2d3136] p-3 text-sm text-cyan-300 hover:bg-[#111827]"
            >
                <Plus className="h-4 w-4" /> Neue Session
            </button>
            <div className="flex-1 overflow-y-auto">
                {sessions.map((s) => (
                    <div
                        key={s.id}
                        className={`group flex cursor-pointer items-center justify-between gap-2 border-b border-[#2d3136] px-3 py-2 text-xs ${activeId === s.id ? "bg-cyan-500/10 text-cyan-200" : "text-slate-300 hover:bg-[#111827]"}`}
                        onClick={() => onSelect(s.id)}
                    >
                        <span className="flex-1 truncate">{s.title}</span>
                        <button onClick={(e) => { e.stopPropagation(); remove(s.id); }}
                                className="opacity-0 transition group-hover:opacity-100">
                            <Trash2 className="h-3 w-3 text-rose-400" />
                        </button>
                    </div>
                ))}
                {sessions.length === 0 && (
                    <div className="p-4 text-xs text-slate-500">Noch keine Sessions. Klicke oben „Neue Session".</div>
                )}
            </div>
        </div>
    );
}
```

- [ ] **Step 2: Write designer-chat-panel.tsx**

```typescript
"use client";

import { useEffect, useRef, useState } from "react";
import { Send, Loader2, Settings } from "lucide-react";
import { AVAILABLE_MODELS } from "@/shared/config/models";
import type { DesignerMessage } from "@/shared/lib/db/devops-test-designer-client";

export interface DesignerChatPanelProps {
    sessionId: string;
    onAssistantStream: (fullText: string) => void;
    onAssistantDone: () => void;
}

export function DesignerChatPanel({ sessionId, onAssistantStream, onAssistantDone }: DesignerChatPanelProps) {
    const [messages, setMessages] = useState<DesignerMessage[]>([]);
    const [input, setInput] = useState("");
    const [model, setModel] = useState(AVAILABLE_MODELS[0]?.value ?? "");
    const [useMsLearn, setUseMsLearn] = useState(true);
    const [streaming, setStreaming] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const scrollRef = useRef<HTMLDivElement>(null);

    async function refreshMessages() {
        const r = await fetch(`/api/devops/test-designer/sessions/${sessionId}/messages`).then((r) => r.json());
        setMessages(r.messages ?? []);
    }
    useEffect(() => { if (sessionId) refreshMessages(); }, [sessionId]);
    useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [messages]);

    async function send() {
        if (!input.trim() || streaming) return;
        const content = input.trim();
        setInput("");
        setStreaming(true);
        const tempId = `tmp-${Date.now()}`;
        setMessages((m) => [...m,
            { id: `${tempId}-u`, session_id: sessionId, role: "user", content, parsed_test_cases: null, created_at: new Date().toISOString() },
            { id: `${tempId}-a`, session_id: sessionId, role: "assistant", content: "", parsed_test_cases: null, created_at: new Date().toISOString() },
        ]);

        try {
            const resp = await fetch(`/api/devops/test-designer/sessions/${sessionId}/messages`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ content, model, useMsLearn }),
            });
            if (!resp.ok || !resp.body) throw new Error(`HTTP ${resp.status}`);
            const reader = resp.body.getReader();
            const decoder = new TextDecoder();
            let buf = "";
            while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                buf += decoder.decode(value, { stream: true });
                setMessages((m) => {
                    const copy = [...m];
                    copy[copy.length - 1] = { ...copy[copy.length - 1], content: buf };
                    return copy;
                });
                onAssistantStream(buf);
            }
            await refreshMessages();
            onAssistantDone();
        } catch (e) {
            alert(`Fehler: ${(e as Error).message}`);
        } finally {
            setStreaming(false);
        }
    }

    return (
        <div className="flex h-full flex-col">
            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4">
                {messages.map((m) => (
                    <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                        <div className={`max-w-[85%] whitespace-pre-wrap rounded-lg border px-3 py-2 text-sm ${m.role === "user" ? "border-cyan-500/30 bg-cyan-500/10 text-white" : "border-[#2d3136] bg-[#111827] text-slate-100"}`}>
                            {m.content || (streaming && m.role === "assistant" ? "…" : "")}
                        </div>
                    </div>
                ))}
                {streaming && <div className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-3 w-3 animate-spin" />AI denkt…</div>}
            </div>

            <div className="border-t border-[#2d3136] bg-[#0F1629] p-3">
                {settingsOpen && (
                    <div className="mb-2 space-y-2 rounded-md border border-[#2d3136] bg-[#0B1120] p-2 text-xs">
                        <label className="flex flex-col gap-1">
                            <span className="text-slate-400">Modell</span>
                            <select value={model} onChange={(e) => setModel(e.target.value)} className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1 text-white">
                                {AVAILABLE_MODELS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                            </select>
                        </label>
                        <label className="flex cursor-pointer items-start gap-2 rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5">
                            <input type="checkbox" checked={useMsLearn} onChange={(e) => setUseMsLearn(e.target.checked)} className="mt-0.5 accent-cyan-500" />
                            <div className="flex-1">
                                <div className="text-slate-200">Microsoft Learn nachschlagen</div>
                                <div className="text-[10px] text-slate-500">AI nutzt searchMicrosoftLearn / fetchMicrosoftLearn für offizielle Begriffe.</div>
                            </div>
                        </label>
                    </div>
                )}
                <div className="flex items-end gap-2">
                    <button onClick={() => setSettingsOpen((v) => !v)} className="rounded p-2 text-slate-400 hover:bg-[#111827] hover:text-white" title="Einstellungen">
                        <Settings className="h-4 w-4" />
                    </button>
                    <textarea
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
                        rows={2}
                        disabled={streaming}
                        placeholder="Beschreibe den Prozess: z.B. 'Bestellung erstellen, freigeben, buchen'"
                        className="flex-1 resize-none rounded-md border border-[#2d3136] bg-[#111827] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none disabled:opacity-50"
                    />
                    <button onClick={send} disabled={!input.trim() || streaming} className="rounded-md bg-cyan-600 p-2 text-white hover:bg-cyan-500 disabled:opacity-50" title="Senden">
                        <Send className="h-4 w-4" />
                    </button>
                </div>
            </div>
        </div>
    );
}
```

- [ ] **Step 3: Write designer-preview-panel.tsx**

```typescript
"use client";

import { useState } from "react";
import { Trash2, Edit3, Check, X } from "lucide-react";
import type { TestCase } from "../../lib/test-case-types";
import { renderDescription, DEFAULT_DESCRIPTION_TEMPLATE } from "../../lib/test-case-templating";
import { buildTags } from "../../lib/test-case-tags";
import { DevOpsPushFlow } from "../shared/devops-push-flow";

export interface DesignerPreviewPanelProps {
    testCases: TestCase[];
    onUpdate: (updated: TestCase[]) => void;
}

export function DesignerPreviewPanel({ testCases, onUpdate }: DesignerPreviewPanelProps) {
    const [customerSlug, setCustomerSlug] = useState("");
    const [pushOpen, setPushOpen] = useState(false);
    const [editingIdx, setEditingIdx] = useState<number | null>(null);
    const [draft, setDraft] = useState<TestCase | null>(null);

    function discard(idx: number) {
        onUpdate(testCases.filter((_, i) => i !== idx));
    }

    function startEdit(idx: number) {
        setEditingIdx(idx);
        setDraft({ ...testCases[idx], steps: testCases[idx].steps.map((s) => ({ ...s })) });
    }

    function saveEdit() {
        if (editingIdx === null || !draft) return;
        const copy = [...testCases];
        copy[editingIdx] = draft;
        onUpdate(copy);
        setEditingIdx(null);
        setDraft(null);
    }

    const enriched = testCases.map((tc) => ({
        ...tc,
        description: renderDescription(DEFAULT_DESCRIPTION_TEMPLATE, tc),
        tags: buildTags(tc, { customerSlug }),
        existingId: null,
    }));

    if (pushOpen) {
        return (
            <div className="flex h-full flex-col">
                <div className="flex items-center justify-between border-b border-[#2d3136] p-3">
                    <h3 className="text-sm font-medium text-slate-200">Push nach Azure DevOps</h3>
                    <button onClick={() => setPushOpen(false)} className="text-xs text-slate-400 hover:text-white">Zurück zum Editor</button>
                </div>
                <div className="flex-1 overflow-y-auto p-4">
                    <DevOpsPushFlow
                        testCases={enriched}
                        orgUrlSlug={process.env.NEXT_PUBLIC_AZURE_DEVOPS_ORG}
                        onPushComplete={() => { /* keep panel open with summary */ }}
                    />
                </div>
            </div>
        );
    }

    return (
        <div className="flex h-full flex-col">
            <div className="flex items-center justify-between border-b border-[#2d3136] p-3">
                <h3 className="text-sm font-medium text-slate-200">Entworfene Test Cases ({testCases.length})</h3>
                <div className="flex items-center gap-2">
                    <input
                        placeholder="Customer-Slug (für Tags)"
                        value={customerSlug}
                        onChange={(e) => setCustomerSlug(e.target.value)}
                        className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1 text-xs text-white"
                    />
                    <button
                        onClick={() => setPushOpen(true)}
                        disabled={testCases.length === 0}
                        className="rounded bg-cyan-600 px-3 py-1 text-xs font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
                    >
                        Nach DevOps pushen →
                    </button>
                </div>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-4">
                {testCases.length === 0 ? (
                    <div className="rounded border border-dashed border-[#2d3136] p-6 text-center text-xs text-slate-500">
                        Noch keine Test Cases — sende eine Beschreibung im Chat.
                    </div>
                ) : testCases.map((tc, i) => editingIdx === i && draft ? (
                    <div key={i} className="rounded-md border border-cyan-500/40 bg-[#111827] p-3">
                        <input
                            value={draft.title}
                            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                            className="mb-2 w-full rounded border border-[#2d3136] bg-[#0B1120] px-2 py-1 text-sm font-medium text-white"
                        />
                        {draft.steps.map((s, si) => (
                            <div key={si} className="mb-1 grid grid-cols-2 gap-2 text-xs">
                                <input value={s.action} onChange={(e) => {
                                    const steps = [...draft.steps];
                                    steps[si] = { ...steps[si], action: e.target.value };
                                    setDraft({ ...draft, steps });
                                }} className="rounded border border-[#2d3136] bg-[#0B1120] px-2 py-1 text-slate-200" />
                                <input value={s.expected} onChange={(e) => {
                                    const steps = [...draft.steps];
                                    steps[si] = { ...steps[si], expected: e.target.value };
                                    setDraft({ ...draft, steps });
                                }} className="rounded border border-[#2d3136] bg-[#0B1120] px-2 py-1 text-slate-200" />
                            </div>
                        ))}
                        <div className="mt-2 flex gap-2">
                            <button onClick={saveEdit} className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-xs text-white"><Check className="h-3 w-3" /> Speichern</button>
                            <button onClick={() => { setEditingIdx(null); setDraft(null); }} className="inline-flex items-center gap-1 rounded bg-slate-700 px-2 py-1 text-xs text-white"><X className="h-3 w-3" /> Abbrechen</button>
                        </div>
                    </div>
                ) : (
                    <div key={i} className="group rounded-md border border-[#2d3136] bg-[#111827] p-3">
                        <div className="flex items-start justify-between gap-2">
                            <div className="flex-1">
                                <div className="text-sm font-medium text-white">{tc.title}</div>
                                <div className="text-xs text-slate-500">{tc.steps.length} Schritte</div>
                            </div>
                            <div className="flex gap-1 opacity-0 transition group-hover:opacity-100">
                                <button onClick={() => startEdit(i)} className="rounded p-1 text-slate-400 hover:bg-[#0B1120] hover:text-cyan-300"><Edit3 className="h-3 w-3" /></button>
                                <button onClick={() => discard(i)} className="rounded p-1 text-slate-400 hover:bg-[#0B1120] hover:text-rose-300"><Trash2 className="h-3 w-3" /></button>
                            </div>
                        </div>
                        <ul className="mt-2 space-y-0.5 text-xs text-slate-400">
                            {tc.steps.map((s, si) => (
                                <li key={si}><span className="text-slate-200">{si + 1}.</span> {s.action} → <span className="italic">{s.expected}</span></li>
                            ))}
                        </ul>
                    </div>
                ))}
            </div>
        </div>
    );
}
```

- [ ] **Step 4: Write designer-tab.tsx**

```typescript
"use client";

import { useState } from "react";
import { DesignerSessionsSidebar } from "./designer-sessions-sidebar";
import { DesignerChatPanel } from "./designer-chat-panel";
import { DesignerPreviewPanel } from "./designer-preview-panel";
import { extractTestCasesBlock, parsePartialTestCases } from "../../lib/designer-output-parser";
import type { TestCase } from "../../lib/test-case-types";

export function DesignerTab() {
    const [activeId, setActiveId] = useState<string | null>(null);
    const [testCases, setTestCases] = useState<TestCase[]>([]);

    function onAssistantStream(fullText: string) {
        const block = extractTestCasesBlock(fullText);
        if (!block) return;
        const parsed = parsePartialTestCases(block);
        if (parsed.length > 0) setTestCases(parsed);
    }

    function onAssistantDone() {
        // No-op — last stream tick already populated testCases.
    }

    return (
        <div className="flex h-[calc(100vh-3.5rem-2.5rem-7rem)] overflow-hidden rounded-md border border-[#2d3136]">
            <DesignerSessionsSidebar
                activeId={activeId}
                onSelect={(id) => { setActiveId(id || null); setTestCases([]); }}
            />
            <div className="flex flex-1 divide-x divide-[#2d3136]">
                <div className="flex-1">
                    {activeId ? (
                        <DesignerChatPanel
                            sessionId={activeId}
                            onAssistantStream={onAssistantStream}
                            onAssistantDone={onAssistantDone}
                        />
                    ) : (
                        <div className="flex h-full items-center justify-center text-sm text-slate-500">
                            Wähle links eine Session oder lege eine neue an.
                        </div>
                    )}
                </div>
                <div className="flex-1">
                    <DesignerPreviewPanel testCases={testCases} onUpdate={setTestCases} />
                </div>
            </div>
        </div>
    );
}
```

- [ ] **Step 5: Type-check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add features/devops/components/designer/
git commit -m "feat(devops): designer 3-pane UI (sessions / chat / live preview + push)"
```

---

## Task 25: Wire DesignerTab into DevOpsDashboard (4-tab final)

**Files:**
- Modify: `features/devops/components/devops-dashboard.tsx`

- [ ] **Step 1: Update for 4 tabs**

Replace the file contents with:

```typescript
"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { CopyProjectTab } from "./copy-project-tab";
import { FromDocumentTab } from "./from-document/from-document-tab";
import { FromCsvTab } from "./from-csv/from-csv-tab";
import { DesignerTab } from "./designer/designer-tab";
import { usePageTitle } from "@/shared/components/page-title";

export function DevOpsDashboard() {
  usePageTitle("Azure DevOps");
  return (
    <div className="p-6">
      <Tabs defaultValue="copy" className="w-full">
        <TabsList className="grid w-full max-w-4xl grid-cols-4 bg-slate-800 text-slate-400 p-1">
          <TabsTrigger value="copy" className="data-[state=active]:bg-cyan-600 data-[state=active]:text-white">
            Projekt kopieren
          </TabsTrigger>
          <TabsTrigger value="from-document" className="data-[state=active]:bg-cyan-600 data-[state=active]:text-white">
            Aus Dokument anlegen
          </TabsTrigger>
          <TabsTrigger value="from-csv" className="data-[state=active]:bg-cyan-600 data-[state=active]:text-white">
            Test Cases aus CSV
          </TabsTrigger>
          <TabsTrigger value="designer" className="data-[state=active]:bg-cyan-600 data-[state=active]:text-white">
            Test Cases mit KI designen
          </TabsTrigger>
        </TabsList>
        <TabsContent value="copy" className="mt-6">
          <CopyProjectTab />
        </TabsContent>
        <TabsContent value="from-document" className="mt-6">
          <FromDocumentTab />
        </TabsContent>
        <TabsContent value="from-csv" className="mt-6">
          <FromCsvTab />
        </TabsContent>
        <TabsContent value="designer" className="mt-6">
          <DesignerTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add features/devops/components/devops-dashboard.tsx
git commit -m "feat(devops): wire DesignerTab into DevOps dashboard (4 tabs)"
```

---

## Task 26: Manual smoke test of designer + ship

**Files:** none — verification only.

- [ ] **Step 1: Run all tests**

```bash
npx vitest run features/devops/lib/__tests__/
```

Expected: all 5 test files pass (steps-xml, csv-parser, column-detection, templating, tags, designer-output-parser).

- [ ] **Step 2: Smoke test in browser (dev server running)**

1. Open `http://localhost:3000/de/devops`
2. Switch to "Test Cases mit KI designen" tab
3. Click "Neue Session" — sidebar shows entry
4. Type: "Designe 3 Test Cases für den Prozess: Verkaufsangebot in BC erstellen, freigeben, in Auftrag umwandeln. Sprache deutsch."
5. Verify left chat streams response, right panel shows partial test cases as JSON arrives
6. Edit one test case (pencil icon) — change a step, save
7. Discard one (trash icon) — list shrinks
8. Set Customer-Slug e.g. `internal-test`
9. Click "Nach DevOps pushen →" — push flow appears with project/area/iteration dropdowns
10. Pick a non-DARCO test project (don't pollute Darco UK), tick review checkbox, push
11. Verify NDJSON stream updates badges live, summary shows N created

- [ ] **Step 3: Push branch + open PR**

```bash
git push origin feature/devops-testcase-import-and-designer
gh pr view --web 2>/dev/null || gh pr create --title "feat(devops): CSV Test Case Import + AI-Designer" --body "$(cat <<'EOF'
## Summary
- M1: Test Cases aus CSV — bulk import with idempotent push (DARCO E2E verified)
- M2: AI-Designer — chat with MS-Learn grounding, live preview, edit/discard, push via shared flow

## Migration
After deploy, run migration 042 against prod via /api/migrate (per CLAUDE.md staging-skip + autonomous-migrate feedback).

## Test plan
- [x] All vitest unit tests pass
- [x] DARCO CSV idempotency: 33 cases all skipped on second run
- [ ] Designer creates 3 BC test cases with MS-Learn enabled, pushes successfully to test project
- [ ] Verify migration 042 applied on prod

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 4: After merge — apply migration on prod**

```bash
gh workflow run deploy.yml -f environment=production
# Wait for deploy success, then:
curl -X POST -H "Authorization: Bearer $AUTH_SECRET" -H "Content-Type: application/json" \
     -d '{"file":"042_devops_test_designer.sql"}' \
     https://rsm-nxs-prd-8r2.azurewebsites.net/api/migrate
```

(Per `feedback_migrate_autonomously.md`: `AUTH_SECRET` from `.env.local`, run autonomously after prod deploy completes.)

---

## Self-Review Notes

**Spec coverage check:**

| Brief item | Task |
|---|---|
| 4 flat tabs | T16 (3) + T25 (4) |
| Canonical `TestCase` Zod | T2 |
| Steps-XML (REST, double-quote, ActionStep) | T3 |
| CSV upload + delimiter/encoding sniffing | T4 + T15 (csv-upload-block) |
| Smart column-detection | T5 |
| Title/Description templating with placeholders | T6 |
| Tag-slug builder | T7 |
| WIQL idempotency | T8 (service) + T10/T11 (preview/create) |
| `/api/devops/from-csv/template` | T9 |
| `/api/devops/from-csv/preview` | T10 |
| `/api/devops/from-csv/create` (NDJSON streaming) | T11 |
| i18n DE+EN | T12 (CSV); designer English copy is non-blocking — KI antwortet eh in User-Sprache |
| Shared TestCasePreviewCard + DevOpsPushFlow | T13 + T14 |
| FromCsvTab orchestrator | T15 |
| DARCO end-to-end verification | T17 |
| Migration 042 | T18 |
| DB client | T19 |
| Tile-access (already in place) | T20 |
| Designer system prompt + tolerant parser (TDD) | T21 |
| Sessions API | T22 |
| Messages API with streamText + msLearnTools | T23 |
| Sidebar + chat + preview UI | T24 |
| Tab wiring | T25 |
| Designer smoke test | T26 |
| Idempotenz-Test "33/33 skipped" | T17 step 3 |
| Pflicht-Vorschau-Checkbox | T14 (`Ich habe die Vorschau geprüft`) |
| Customer-Slug manuell | T15 (CSV) + T24 designer-preview-panel |

**Out of scope (per brief):** test plans/suites, test runs, Parent-link to User Stories, bulk-update of existing test cases, Customer-Hub source switch, AI fine-tuning. None of these are in tasks — confirmed.

**Type consistency:** `TestCase`, `TestCaseStep`, `ColumnMapping`, `CardStatus`, `DevOpsTargets` all defined once and re-imported. `findTestCaseIdsByTitles` returns `Map<string, number>` consistently.

---

# Execution Handoff

Plan complete. Two execution options:

1. **Subagent-Driven (recommended for this size)** — fresh subagent per task with two-stage review, prevents context bloat across the 26 tasks
2. **Inline Execution** — single session, batched checkpoints

Which approach?
