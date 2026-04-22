import { getPmProjectIds } from "./projects-source";

export type GlobalRole = "admin" | "manager" | "user" | "employee";

export interface ActorContext {
  userId: number;
  role: GlobalRole;
  pmProjectIds: string[];
}

export function normalizeRole(role: string | undefined | null): GlobalRole {
  if (role === "admin") return "admin";
  if (role === "manager") return "manager";
  // Historically the seed used 'employee'; we treat it as 'user' for permissions.
  return "user";
}

export async function loadActor(userId: number, role: string | undefined | null): Promise<ActorContext> {
  const norm = normalizeRole(role);
  const pmProjectIds = norm === "admin" || norm === "manager" ? [] : await getPmProjectIds(userId);
  return { userId, role: norm, pmProjectIds };
}

export function isManagerOrAdmin(actor: ActorContext): boolean {
  return actor.role === "admin" || actor.role === "manager";
}

/**
 * Can the actor plan allocations for the given project (or absence).
 * - admin/manager → yes, always.
 * - pm → only for their own projects, and only allocation_type = 'project'.
 * - user → only self-service absences.
 */
export function canPlanProject(
  actor: ActorContext,
  projectId: string | null,
  allocationType: string,
  targetUserId: number,
): boolean {
  if (isManagerOrAdmin(actor)) return true;
  if (allocationType === "project") {
    return !!projectId && actor.pmProjectIds.includes(projectId);
  }
  // Absence: user can only manage their own, pm can manage their project team's absences too
  if (targetUserId === actor.userId) return true;
  return actor.pmProjectIds.length > 0;
}

export function canPlanOtherUser(actor: ActorContext): boolean {
  return isManagerOrAdmin(actor) || actor.pmProjectIds.length > 0;
}

export function canEditPastWeek(
  actor: ActorContext,
  weekStart: string,
  currentMonday: string,
): boolean {
  if (weekStart >= currentMonday) return true;
  return actor.role === "admin";
}

/**
 * Can the actor even see the Resource Planner tile? Used by the page-level guard.
 * The `WorkspaceTilePermissions` check lives in TileGuard / requireTileAccess;
 * this is the additional role-level gate.
 */
export function canOpenPlannerTile(actor: ActorContext): boolean {
  return isManagerOrAdmin(actor) || actor.pmProjectIds.length > 0;
}
