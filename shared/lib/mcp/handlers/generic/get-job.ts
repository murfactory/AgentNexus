// shared/lib/mcp/handlers/generic/get-job.ts
//
// Handler for mcp_get_job.
// Looks up a McpJob row by UUID and returns its status + result/error.
// Enforces caller ownership: a user may only poll their own jobs.

import { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { getJob } from "@/shared/lib/mcp/jobs/job-store";
import { McpError } from "@/shared/lib/mcp/scope/errors";

const InputSchema = z.object({ jobId: z.string().uuid() }).strict();

export async function getJobTool(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const job = await getJob(input.jobId);

  if (!job) {
    throw new McpError("not_found", `Job ${input.jobId} not found.`);
  }

  if (job.user_email !== ctx.userEmail) {
    throw new McpError("resource_not_owned", "You do not own this job.");
  }

  return {
    jobId: job.id,
    tool: job.tool,
    status: job.status,
    result: job.result_json ? (JSON.parse(job.result_json) as unknown) : null,
    error: job.error_text,
    createdAt: job.created_at.toISOString(),
    completedAt: job.completed_at?.toISOString() ?? null,
  };
}
