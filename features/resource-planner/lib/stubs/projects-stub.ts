import type {
  ProjectPickerEntry,
  ProjectTeamMemberEntry,
  ProjectMilestone,
} from "../../types";

/**
 * Stub projects used while Migration 024 (Projektplaner) has not been applied yet.
 * Activated via RESOURCE_PLANNER_USE_STUB=1.
 *
 * Provides a realistic mix: active + planned, with + without customer, internal project
 * marked as team-member-by-default so the self-service flow has a sensible default.
 */
export const STUB_PROJECTS: ProjectPickerEntry[] = [
  {
    id: "00000000-0000-0000-0000-000000000001",
    name: "Sparkasse BC Upgrade",
    customer_name: "Sparkasse",
    color: "#38bdf8",
    status: "active",
    is_team_member: false,
  },
  {
    id: "00000000-0000-0000-0000-000000000002",
    name: "Drenker ERP Rollout",
    customer_name: "Drenker",
    color: "#f59e0b",
    status: "active",
    is_team_member: false,
  },
  {
    id: "00000000-0000-0000-0000-000000000003",
    name: "MicroTec Mobilization",
    customer_name: "MicroTec",
    color: "#a855f7",
    status: "planned",
    is_team_member: false,
  },
  {
    id: "00000000-0000-0000-0000-000000000004",
    name: "Internal — Solution Nexus",
    customer_name: null,
    color: "#22c55e",
    status: "active",
    is_team_member: true,
  },
];

// Mutable on purpose: upsertTeamMember pushes into this in stub mode so the
// warn-UI flow is testable end-to-end without a real database.
export const STUB_TEAM_MEMBERS: ProjectTeamMemberEntry[] = [];

export const STUB_MILESTONES: ProjectMilestone[] = [];
