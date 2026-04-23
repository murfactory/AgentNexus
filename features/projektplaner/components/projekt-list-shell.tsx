"use client";
import { useEffect, useState } from "react";
import type { Project, ProjectStatus } from "../types";
import { MultiProjektGantt } from "./multi-projekt-gantt";
import { ProjektListFilters } from "./projekt-list-filters";
import { NewProjektModal } from "./new-projekt-modal";

export function ProjektListShell() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [statuses, setStatuses] = useState<ProjectStatus[]>(["planned", "active"]);
  const [q, setQ] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [managerId, setManagerId] = useState<number | null>(null);
  const [zoomWeeks, setZoomWeeks] = useState(13);
  const [showNew, setShowNew] = useState(false);

  async function load() {
    setLoading(true);
    const url = new URL("/api/projektplaner/projekte", window.location.origin);
    url.searchParams.set("statuses", statuses.join(","));
    if (q) url.searchParams.set("q", q);
    if (customerId) url.searchParams.set("customer_id", customerId);
    if (managerId) url.searchParams.set("manager_id", String(managerId));
    const res = await fetch(url.toString());
    const json = await res.json();
    setProjects(json.projects ?? []);
    setLoading(false);
  }
  useEffect(() => { load(); }, [statuses.join(","), q, customerId, managerId]);

  return (
    <>
      <ProjektListFilters
        statuses={statuses} onStatuses={setStatuses}
        q={q} onQ={setQ}
        customerId={customerId} onCustomer={setCustomerId}
        managerId={managerId} onManager={setManagerId}
        zoomWeeks={zoomWeeks} onZoom={setZoomWeeks}
        onNew={() => setShowNew(true)}
      />
      <div className="flex-1 overflow-auto">
        <MultiProjektGantt projects={projects} zoomWeeks={zoomWeeks} loading={loading} />
      </div>
      {showNew && <NewProjektModal onClose={() => setShowNew(false)} onCreated={() => { setShowNew(false); load(); }} />}
    </>
  );
}
