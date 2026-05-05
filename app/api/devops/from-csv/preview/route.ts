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
