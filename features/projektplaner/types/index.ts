import type { RiskLevel } from "../lib/devops/wit-config";

export type ProjectStatus = "planned" | "active" | "paused" | "done" | "archived";
export type PhaseKey = "mobilization" | "design" | "implementation" | "deployment" | "go-live";
export type MilestoneType = "code-freeze" | "mock-go-live" | "go-live" | "workshop" | "cutover" | "custom";
export type ProjectRole = "pm" | "po" | "consultant" | "dev" | "tester";
export type TrafficLight = "green" | "yellow" | "red";
export type DecisionStatus = "open" | "closed";
export type RiskImpact = "low" | "medium" | "high";
export type RiskStatus = "open" | "mitigated" | "closed";

export const PHASE_KEYS: PhaseKey[] = ["mobilization", "design", "implementation", "deployment", "go-live"];
export const MILESTONE_TYPES: MilestoneType[] = ["code-freeze", "mock-go-live", "go-live", "workshop", "cutover", "custom"];
export const PROJECT_ROLES: ProjectRole[] = ["pm", "po", "consultant", "dev", "tester"];

export const PHASE_LABELS: Record<PhaseKey, string> = {
  "mobilization": "Mobilization",
  "design": "Design",
  "implementation": "Implementation",
  "deployment": "Deployment",
  "go-live": "Go-Live",
};

export const PHASE_COLORS: Record<PhaseKey, string> = {
  "mobilization":   "#3B82F6",
  "design":         "#8B5CF6",
  "implementation": "#10B981",
  "deployment":     "#F59E0B",
  "go-live":        "#EF4444",
};

export interface Project {
  id: string;
  name: string;
  customer_id: string | null;
  customer_name: string | null;
  status: ProjectStatus;
  manager_id: number | null;
  manager_name: string | null;
  start_date: string | null;
  end_date: string | null;
  color: string | null;
  devops_project_name: string | null;
  devops_area_path: string | null;
  budget_amount: number | null;
  budget_hours: number | null;
  phase_template_version: string;
  created_at: string;
  updated_at: string;
}

export interface ProjectPhase { id: number; project_id: string; phase_key: PhaseKey; start_week: string; end_week: string; }
export interface ProjectMilestone { id: number; project_id: string; name: string; due_date: string; type: MilestoneType; note: string | null; }
export interface ProjectTeamMember { id: number; project_id: string; user_id: number; user_email: string; user_display_name: string; project_role: ProjectRole; added_at: string; }

export interface ProjectWeeklyStatus {
  id: number;
  project_id: string;
  report_date: string;
  overall_status: TrafficLight; overall_note: string | null;
  schedule_status: TrafficLight; schedule_note: string | null;
  budget_status: TrafficLight; budget_note: string | null;
  scope_status: TrafficLight; scope_note: string | null;
  resources_status: TrafficLight; resources_note: string | null;
  completed_bullets: string[];
  upcoming_bullets: string[];
  created_by: number;
  created_at: string;
  updated_at: string;
}

export type PptBlobStatus = "pending" | "stored" | "failed";

export interface ProjectStatusSnapshot {
  id: number;
  project_id: string;
  report_date: string; // ISO date YYYY-MM-DD

  overall_status: TrafficLight;
  overall_note: string | null;
  schedule_status: TrafficLight;
  schedule_note: string | null;
  budget_status: TrafficLight;
  budget_note: string | null;
  scope_status: TrafficLight;
  scope_note: string | null;
  resources_status: TrafficLight;
  resources_note: string | null;

  completed_bullets: string[];
  upcoming_bullets: string[];

  created_by: number;
  created_at: string; // ISO datetime

  ppt_blob_status: PptBlobStatus;
  ppt_blob_path: string | null;
  ppt_render_error: string | null;

  // populated only on detail endpoints when ppt_blob_status === "stored"
  ppt_download_url?: string;

  // populated when joined with WorkspaceUsers (Display-Name for UI)
  created_by_display_name?: string | null;
}

export interface ProjectDecision {
  id: number; project_id: string; decision_text: string; details: string | null;
  assignee_user_id: number | null; assignee_name: string | null;
  due_date: string | null; ado_id: number | null; status: DecisionStatus;
  closed_at: string | null; created_by: number; created_at: string;
}

export interface ProjectRisk {
  id: number; project_id: string; risk_text: string; details: string | null;
  impact: RiskImpact; mitigation: string | null;
  assignee_user_id: number | null; assignee_name: string | null;
  ado_id: number | null; status: RiskStatus; created_by: number; created_at: string;
}

export interface ResourceAvailabilityEntry {
  user_id: number;
  user_display_name: string;
  week_start: string;
  hours_allocated: number;
  has_absence: boolean;
  other_projects: string[];
}

export interface DevOpsItemBase {
  ado_id: number;
  title: string;
  state: string;
  state_category: "Proposed" | "InProgress" | "Resolved" | "Completed" | "Removed" | "Unknown";
  owner_display_name: string | null;
  owner_email: string | null;
  description_html: string | null;
  tags: string[];
  area_path: string;
  iteration_path: string | null;
  ado_url: string;
  changed_date: string; // ISO datetime
  closed_date: string | null; // Microsoft.VSTS.Common.ClosedDate, null while open
}

export interface DevOpsDecisionItem extends DevOpsItemBase {
  decision_date: string | null; // ISO date
}

export interface DevOpsRiskItem extends DevOpsItemBase {
  probability: RiskLevel | null;
  impact: RiskLevel | null;
  identified_date: string | null; // ISO date
  mitigation_plan_html: string | null;
}
