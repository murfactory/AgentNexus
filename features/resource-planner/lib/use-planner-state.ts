"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ResourceAllocation,
  OverbookingEntry,
  ProjectPickerEntry,
  WorkspaceUserLite,
} from "../types";
import { addWeeksIso, toMondayIso, weekRangeIso } from "./weeks";

export type Zoom = 4 | 12;

export interface PlannerView {
  zoom: Zoom;
  anchorMonday: string;
  weeks: string[];
  from: string;
  to: string;
  allocations: ResourceAllocation[];
  overbookings: OverbookingEntry[];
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
        fetch("/api/workspace/users-list"),
      ]);
      if (!allocsRes.ok) throw new Error(`Allocations load failed: ${allocsRes.status}`);
      const allocsJson = await allocsRes.json();
      const projectsJson = projectsRes.ok ? await projectsRes.json() : { projects: [] };
      const usersJson = usersRes.ok ? await usersRes.json() : { users: [] };
      if (reqId !== reqIdRef.current) return; // stale response, drop
      setAllocations(allocsJson.allocations || []);
      setOverbookings(allocsJson.overbookings || []);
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

  const view: PlannerView = {
    zoom,
    anchorMonday,
    weeks,
    from,
    to,
    allocations,
    overbookings,
    projects,
    users,
    loading,
    error,
  };

  return { view, setZoom, setAnchor, reload } as const;
}
