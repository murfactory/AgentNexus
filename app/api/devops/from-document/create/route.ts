import { NextRequest } from "next/server";
import { ProposalSchema } from "@/features/devops/lib/proposal-schema";
import { getAuthenticatedDevOpsService, isErrorResponse } from "@/shared/lib/services/devops-auth";

export const runtime = "nodejs";
export const maxDuration = 600;

interface Body {
  projectId: string;
  areaPath: string;
  iterationPath: string;
  proposal: unknown;
}

function escapeXml(s: string) {
  return s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", "\"": "&quot;" }[c]!));
}

function stepsToXml(steps?: { step: string; expected: string }[]) {
  const items = (steps ?? []).map((s, i) => `
    <step id="${i + 2}" type="ValidateStep">
      <parameterizedString isformatted="true">${escapeXml(s.step)}</parameterizedString>
      <parameterizedString isformatted="true">${escapeXml(s.expected)}</parameterizedString>
      <description/>
    </step>`).join("");
  return `<steps id="0" last="${(steps?.length ?? 0) + 1}">${items}</steps>`;
}

export async function POST(req: NextRequest) {
  const result = await getAuthenticatedDevOpsService();
  if (isErrorResponse(result)) return result;
  const { service: svc } = result;

  const body = (await req.json()) as Body;
  const parsed = ProposalSchema.safeParse(body.proposal);
  if (!parsed.success) return new Response("Invalid proposal", { status: 400 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));

      let created = 0;
      const successes: number[] = [];
      const failures: { title: string; error: string }[] = [];

      const total = parsed.data.epics.reduce((s, e) =>
        s + 1 +
        e.features.reduce((s2, f) =>
          s2 + 1 +
          f.requirements.reduce((s3, r) =>
            s3 + 1 +
            r.tasks.reduce((s4, t) => s4 + 1 + (t.testCases?.length ?? 0), 0), 0), 0), 0);

      const commonFields = {
        "System.AreaPath": body.areaPath,
        "System.IterationPath": body.iterationPath,
        "System.State": "Proposed",
      };

      async function createOne(
        type: string,
        title: string,
        description: string,
        parentId?: number,
        extra: Record<string, unknown> = {}
      ): Promise<number | null> {
        try {
          const wi = await svc.createWorkItem(
            body.projectId,
            type,
            {
              "System.Title": title,
              "System.Description": description.replace(/\n/g, "<br/>"),
              ...commonFields,
              ...extra,
            },
            parentId
          );
          const id = (wi as { id: number }).id;
          created++;
          successes.push(id);
          send({ type: "progress", created, total, currentTitle: title });
          return id;
        } catch (e) {
          failures.push({ title, error: (e as Error).message });
          return null;
        }
      }

      const pool = async <T,>(items: T[], limit: number, fn: (t: T) => Promise<void>) => {
        const queue = [...items];
        await Promise.all(Array(Math.min(limit, queue.length)).fill(0).map(async () => {
          while (queue.length) {
            const next = queue.shift();
            if (next) await fn(next);
          }
        }));
      };

      await pool(parsed.data.epics, 3, async (epic) => {
        const epicId = await createOne("Epic", epic.title, epic.description);
        if (!epicId) return;
        for (const feature of epic.features) {
          const featureId = await createOne("Feature", feature.title, feature.description, epicId);
          if (!featureId) continue;
          for (const req of feature.requirements) {
            const reqId = await createOne("Requirement", req.title, req.description, featureId);
            if (!reqId) continue;
            for (const task of req.tasks) {
              const taskId = await createOne("Task", task.title, task.description, reqId);
              if (!taskId) continue;
              for (const tc of task.testCases ?? []) {
                const stepsXml = stepsToXml(tc.steps);
                const tcId = await createOne("Test Case", tc.title, "", undefined, {
                  "Microsoft.VSTS.TCM.Steps": stepsXml,
                });
                if (tcId) {
                  try {
                    await svc.linkWorkItems(taskId, tcId, "Microsoft.VSTS.Common.TestedBy-Forward", body.projectId);
                  } catch (e) {
                    failures.push({ title: `Link ${task.title} -> ${tc.title}`, error: (e as Error).message });
                  }
                }
              }
            }
          }
        }
      });

      send({ type: "done", successes, failures });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  });
}
