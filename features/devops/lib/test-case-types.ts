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

/**
 * CSV-mapping vocabulary, NOT runtime schema fields.
 *
 * These identifiers name the canonical CSV columns the importer can
 * understand (e.g. `stepNo` is a row-level column that groups + orders steps
 * within a test case — it's not a property on the parsed `TestCase`).
 *
 * `REQUIRED_FIELDS` are the CSV columns that MUST be mapped for the parser
 * to produce valid test cases.
 */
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
