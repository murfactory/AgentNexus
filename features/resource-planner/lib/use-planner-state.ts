"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ResourceAllocation,
  OverbookingEntry,
  WeeklyUsageEntry,
  ProjectPickerEntry,
  WorkspaceUserLite,
} from "../types";
import { addWeeksIso, toMondayIso, weekRangeIso } from "./weeks";

export type Zoom = 1 | 4 | 12;

export interface CellUsage {
  used: number;
  capacity: number;
}

export interface PlannerView {
  zoom: Zoom;
  anchorMonday: string;
  weeks: string[];
  from: string;
  to: string;
  allocations: ResourceAllocation[];
  overbookings: OverbookingEntry[];
  weeklyUsage: WeeklyUsageEntry[];
  weekUsageByUser: Map<string, CellUsage>;
  projects: ProjectPickerEntry[];
  users: WorkspaceUserLite[];
  loading: boolean;
  error: string | null;
}

export function usePlannerState() {
  const [zoom, setZoom] = useState<Zoom>(12);
  const [anchorMonday, setAnchor] = useState<string>(() => toMondayIso(new Date()));
  const [allocations, setAllocations] = useState<ResourceAllocation[]>([]);
  const [overbookings, setOverbookings] = useState<OverbookingEntry[]>([]);
  const [weeklyUsage, setWeeklyUsage] = useState<WeeklyUsageEntry[]>([]);
  const [projects, setProjects] = useState<ProjectPickerEntry[]>([]);
  const [users, setUsers] = useState<WorkspaceUserLite[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqIdRef = useRef(0);

  const { weeks, from, to } = useMemo(() => {
    const to = addWeeksIso(anchorMonday, zoom - 1);
    return { weeks: weekRangeIso(anchorMonday, to), from: anchorMonday, to };
  }, [anchorMonday, zoom]);

  const reload = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const [allocsRes, projectsRes, usersRes] = await Promise.all([
        fetch(`/api/resource-planner/allocations?from=${from}&to=${to}`),
        fetch("/api/resource-planner/projects-picker"),
        fetch("/api/resource-planner/users"),
      ]);
      if (!allocsRes.ok) throw new Error(`Allocations load failed: ${allocsRes.status}`);
      const allocsJson = await allocsRes.json();
      const projectsJson = projectsRes.ok ? await projectsRes.json() : { projects: [] };
      const usersJson = usersRes.ok ? await usersRes.json() : { users: [] };
      if (reqId !== reqIdRef.current) return;
      setAllocations(allocsJson.allocations || []);
      setOverbookings(allocsJson.overbookings || []);
      setWeeklyUsage(allocsJson.weeklyUsage || []);
      setProjects(projectsJson.projects || []);
      setUsers(usersJson.users || []);
    } catch (e) {
      if (reqId === reqIdRef.current) setError((e as Error).message);
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const weekUsageByUser = useMemo(() => {
    const capacityByUser = new Map<number, number>();
    for (const u of users) capacityByUser.set(u.id, Number(u.weekly_capacity_hours));
    const m = new Map<string, CellUsage>();
    for (const w of weeklyUsage) {
      const cap = capacityByUser.get(w.user_id) ?? 40;
      m.set(`${w.user_id}|${w.week_start}`, { used: Number(w.used_hours), capacity: cap });
    }
    return m;
  }, [weeklyUsage, users]);

  const view: PlannerView = {
    zoom,
    anchorMonday,
    weeks,
    from,
    to,
    allocations,
    overbookings,
    weeklyUsage,
    weekUsageByUser,
    projects,
    users,
    loading,
    error,
  };

  return { view, setZoom, setAnchor, reload } as const;
}
