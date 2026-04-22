"use client";
import { useEffect, useState } from "react";
import { Target } from "lucide-react";

interface Milestone {
  id: string;
  project_id: string;
  project_name: string;
  name: string;
  due_date: string;
  type: string;
}

/**
 * Read-only reminder section that surfaces upcoming project milestones
 * (14-day horizon) for the current user's Projektplaner-projects.
 * Rendered above the editable Todos-list; not a real todo — cannot be ticked.
 */
export function UpcomingMilestonesSection() {
  const [items, setItems] = useState<Milestone[] | null>(null);

  useEffect(() => {
    fetch("/api/resource-planner/milestones-upcoming?days=14")
      .then((r) => (r.ok ? r.json() : { milestones: [] }))
      .then((d) => setItems(d.milestones ?? []))
      .catch(() => setItems([]));
  }, []);

  if (!items || items.length === 0) return null;

  return (
    <div className="premium-glass rounded-xl border-l-4 border-cyan-500/50 p-4">
      <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold text-cyan-300">
        <Target className="h-3.5 w-3.5" /> Anstehende Milestones (nächste 14 Tage)
      </h3>
      <ul className="space-y-1.5">
        {items.map((m) => (
          <li key={m.id} className="flex items-center gap-2 text-xs text-slate-300">
            <span className="tabular-nums text-slate-500">{m.due_date}</span>
            <span className="text-white">{m.name}</span>
            <span className="text-slate-500">— {m.project_name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
