export type AllocationType =
  | "project"
  | "vacation"
  | "sick"
  | "holiday"
  | "training"
  | "internal";

export const ABSENCE_ALLOCATION_TYPES: AllocationType[] = [
  "vacation",
  "sick",
  "holiday",
  "training",
  "internal",
];

export interface ResourceAllocation {
  id: string;
  user_id: number;
  project_id: string | null;
  allocation_type: AllocationType;
  week_start: string; // YYYY-MM-DD (Monday)
  hours: number;       // 0.25 .. 60.0, Quarter-Hour-Raster
  workday_start: number; // 1=Mo .. 5=Fr, default 1
  workday_end: number;   // 1=Mo .. 5=Fr, default 5
  assignment_group_id: string | null;
  note: string | null;
  created_by: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectPickerEntry {
  id: string;
  name: string;
  customer_name: string | null;
  color: string | null;
  status: "planned" | "active";
  is_team_member: boolean;
}

export interface ProjectTeamMemberEntry {
  project_id: string;
  user_id: number;
  project_role: "pm" | "po" | "consultant" | "dev" | "tester";
}

export interface ProjectMilestone {
  id: string;
  project_id: string;
  project_name: string;
  name: string;
  due_date: string;
  type: string;
}

export interface OverbookingEntry {
  user_id: number;
  week_start: string;
  total_hours: number;
  capacity_hours: number;
}

export interface WeeklyUsageEntry {
  user_id: number;
  week_start: string;
  used_hours: number;
}

export type ResourcePlannerUserRole = "pm" | "po" | "consultant" | "dev" | "tester";

export interface WorkspaceUserLite {
  id: number;
  email: string;
  display_name: string;
  weekly_capacity_hours: number;
  team_role: ResourcePlannerUserRole;
}

export interface AssignmentCreatePayload {
  user_id: number;
  project_id: string | null;
  allocation_type: AllocationType;
  from_date: string; // YYYY-MM-DD, beliebiger Werktag
  to_date: string;   // YYYY-MM-DD, beliebiger Werktag
  hours_per_week: number;
  note?: string;
}
