// shared/lib/mcp/handlers/projektplaner/export-ppt.ts
//
// Handler for projektplaner_export_ppt (M4.4).
//
// Async pattern — does NOT block the response:
//   1. Validate input + resolve snapshotId.
//   2. Create a McpJob row (status='pending').
//   3. Fire-and-forget: call renderAndStorePpt(snapshotId) which renders the
//      PowerPoint and uploads it to Azure Blob Storage, updating
//      ProjectStatusSnapshots.ppt_blob_path + ppt_blob_status on the snapshot row.
//   4. After render, read back the snapshot to get the blob path, then
//      completeJob / failJob accordingly.
//   5. Return { jobId, status: 'pending', pollIntervalSec: 5 } immediately.
//
// Implementation approach: reuse renderAndStorePpt from
//   features/projektplaner/lib/render-ppt-job.ts
// This function is called inline in the existing API route
//   app/api/projektplaner/export/route.ts
// so extracting it was already done (the file is a shared lib helper).
//
// Fire-and-forget constraint: if the App Service is restarted between job
// creation and job completion the async IIFE is lost — the job stays 'pending'
// indefinitely. This is acceptable for the current App Service deployment model;
// a durable queue (e.g. Azure Service Bus) would be the fix but is out of scope.

import { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import {
  listSnapshots,
  getSnapshot,
} from "@/features/projektplaner/lib/db/snapshots-repo";
import { renderAndStorePpt } from "@/features/projektplaner/lib/render-ppt-job";
import {
  createJob,
  completeJob,
  failJob,
} from "@/shared/lib/mcp/jobs/job-store";
import { McpError } from "@/shared/lib/mcp/scope/errors";

const InputSchema = z
  .object({
    projectId: z.string().uuid(),
    snapshotId: z.number().int().positive().optional(),
  })
  .strict();

export async function exportPpt(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);

  // 1. Verify project
  const project = await getProject(input.projectId);
  if (!project) {
    throw new McpError("not_found", `Project ${input.projectId} not found.`);
  }

  // 2. Resolve snapshotId
  let snapshotId: number;
  if (input.snapshotId !== undefined) {
    snapshotId = input.snapshotId;
    // Validate snapshot belongs to this project
    const snap = await getSnapshot(snapshotId);
    if (!snap) {
      throw new McpError("not_found", `Snapshot ${snapshotId} not found.`);
    }
    if (snap.project_id !== input.projectId) {
      throw new McpError(
        "resource_not_owned",
        `Snapshot ${snapshotId} does not belong to project ${input.projectId}.`,
      );
    }
  } else {
    // Use the latest snapshot for this project
    const snaps = await listSnapshots(input.projectId, { limit: 1 });
    if (!snaps.length) {
      throw new McpError(
        "precondition_failed",
        `Project ${input.projectId} has no snapshots. Call projektplaner_create_snapshot first.`,
      );
    }
    snapshotId = snaps[0].id;
  }

  // 3. Create job
  const jobId = await createJob(ctx.userEmail, "projektplaner_export_ppt", {
    projectId: input.projectId,
    snapshotId,
  });

  // 4. Fire-and-forget PPT render
  // renderAndStorePpt writes ppt_blob_path + ppt_blob_status directly onto the
  // ProjectStatusSnapshots row. On success we read it back to expose the blobPath.
  // The adoToken from ctx is forwarded for DevOps calls inside renderAndStorePpt.
  void (async () => {
    try {
      await renderAndStorePpt(snapshotId, { accessToken: ctx.adoToken });
      // Read back the snapshot to get the blob path written by renderAndStorePpt
      const updated = await getSnapshot(snapshotId);
      await completeJob(jobId, {
        snapshotId,
        projectId: input.projectId,
        projectName: project.name,
        blobPath: updated?.ppt_blob_path ?? null,
        pptBlobStatus: updated?.ppt_blob_status ?? "stored",
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await failJob(jobId, msg);
    }
  })();

  // 5. Return immediately
  return {
    jobId,
    status: "pending" as const,
    pollIntervalSec: 5,
    snapshotId,
    projectId: input.projectId,
    message: `PPT export queued. Poll mcp_get_job('${jobId}') for status.`,
  };
}

