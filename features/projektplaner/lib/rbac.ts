import type { Project } from "../types";
import { isProjectManager, isProjectTeamMember } from "./db/team-repo";
import type { WorkspaceUser } from "@/shared/lib/db/workspace-client";

export function isGlobalAdminOrManager(u: { role?: string | null }): boolean {
  return u.role === "admin" || u.role === "manager";
}

export async function canEditProject(project: Project, me: WorkspaceUser): Promise<boolean> {
  if (me.role === "admin") return true;
  if (project.manager_id === me.id) return true;
  return false;
}

// Status reports are collaborative — any global manager, the project manager,
// or any project team member (regardless of project_role) can update them.
export async function canEditStatus(project: Project, me: WorkspaceUser): Promise<boolean> {
  if (await canEditProject(project, me)) return true;
  if (me.role === "manager") return true;
  if (await isProjectManager(project.id, me.id)) return true;
  return isProjectTeamMember(project.id, me.id);
}

export async function canReadProject(project: Project, me: WorkspaceUser): Promise<boolean> {
  // Tile access already checked upstream. All tile-authorized users can read every project.
  return !!project && !!me;
}
