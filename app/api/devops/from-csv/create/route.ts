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
