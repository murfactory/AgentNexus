import { generatePptx } from "./export/pptx-generator";
import { getProject } from "./db/projects-repo";
import { listPhases } from "./db/phases-repo";
import { listMilestones } from "./db/milestones-repo";
import { getSnapshot, updateBlobStatus } from "./db/snapshots-repo";
import { getStatus } from "./db/weekly-status-repo";
import { uploadBuffer } from "@/shared/lib/services/blob-storage";
import {
  listDecisionsForPpt,
  listRisksForPpt,
  listActivitiesForPpt,
} from "./devops/decisions-risks-client";

export const PPT_BLOB_CONTAINER = "weekly-status-reports";
const PPT_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";

function blobPathFor(projectId: string, snapshotId: number): string {
  return `weekly-status/${projectId}/${snapshotId}.pptx`;
}

/**
 * Render a PPT for the given snapshot and upload it to Blob.
 *
 * Limitation (M1): the generator pulls *current* phases/milestones/decisions/
 * risks data — for the initial render right after save this is identical to
 * the moment of save. For a *retry* days later, the snapshot's ampeln/bullets
 * remain frozen (read from snapshot data) but surrounding lists may have
 * drifted. This is acknowledged and documented in the spec.
 */
export async function renderAndStorePpt(
  snapshotId: number,
  opts: { accessToken?: string } = {},
): Promise<void> {
  const snap = await getSnapshot(snapshotId);
  if (!snap) {
    throw new Error(`Snapshot ${snapshotId} not found`);
  }

  try {
    const project = await getProject(snap.project_id);
    if (!project) throw new Error(`Project ${snap.project_id} not found`);

    // The PPT generator wants a ProjectWeeklyStatus, not a Snapshot. They
    // share all status fields — adapt without losing snapshot identity:
    const statusForRender = await getStatus(snap.project_id, snap.report_date);
    if (!statusForRender) {
      // Should never happen — upsertStatus + insertSnapshot are atomic.
      throw new Error("Weekly status row missing for snapshot");
    }
    // Override fields with the snapshot's frozen values (safer than relying
    // on the live ProjectWeeklyStatus row, which could be re-overwritten by
    // a later save):
    const status = {
      ...statusForRender,
      overall_status: snap.overall_status,
      overall_note: snap.overall_note,
      schedule_status: snap.schedule_status,
      schedule_note: snap.schedule_note,
      budget_status: snap.budget_status,
      budget_note: snap.budget_note,
      scope_status: snap.scope_status,
      scope_note: snap.scope_note,
      resources_status: snap.resources_status,
      resources_note: snap.resources_note,
      completed_bullets: snap.completed_bullets,
      upcoming_bullets: snap.upcoming_bullets,
    };

    const adoOpts = { accessToken: opts.accessToken };
    const [phases, milestones, decisions, risksOpen, activities] =
      await Promise.all([
        listPhases(snap.project_id),
        listMilestones(snap.project_id),
        listDecisionsForPpt(project.devops_project_name, project.devops_area_path, adoOpts),
        listRisksForPpt(project.devops_project_name, project.devops_area_path, adoOpts),
        listActivitiesForPpt(project.devops_project_name, project.devops_area_path, adoOpts),
      ]);
    const decisionsOpen = decisions.open;
    const decisionsClosed = decisions.closed;

    const buf = await generatePptx({
      project,
      customer_name: project.customer_name,
      phases,
      milestones,
      status,
      decisionsOpen,
      decisionsClosed,
      risksOpen,
      activities,
    });

    const blobPath = blobPathFor(snap.project_id, snap.id);
    await uploadBuffer(PPT_BLOB_CONTAINER, blobPath, buf, PPT_CONTENT_TYPE);

    await updateBlobStatus(snap.id, "stored", blobPath, null);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`renderAndStorePpt(${snapshotId}) failed:`, msg);
    await updateBlobStatus(snap.id, "failed", null, msg);
    throw err;
  }
}
