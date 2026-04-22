"use client";
import { useEffect, useState } from "react";
import { Calendar } from "lucide-react";

interface PlannerProject {
  id: string;
  name: string;
  customer_name: string | null;
  color: string | null;
  status: "planned" | "active" | "paused" | "done" | "archived";
}

/**
 * Lists Projekte aus Projektplaner where the current user is team-member OR
 * has at least one allocation. Rendered below the Legacy Workspace-projects
 * section. Two worlds coexist: Legacy has INT ids, new Projects have UUIDs —
 * future migration package will unify them.
 */
export function PlannerProjectsSection() {
  const [projects, setProjects] = useState<PlannerProject[] | null>(null);

  useEffect(() => {
    fetch("/api/workspace/my-projects-from-planner")
      .then((r) => (r.ok ? r.json() : { projects: [] }))
      .then((d) => setProjects(d.projects ?? []))
      .catch(() => setProjects([]));
  }, []);

  if (!projects || projects.length === 0) return null;

  return (
    <div className="premium-glass mt-6 rounded-xl p-4">
      <h2 className="mb-3 flex items-center gap-1.5 text-xs font-bold text-slate-300">
        <Calendar className="h-3.5 w-3.5" /> Meine Projekte aus Projektplaner
      </h2>
      <ul className="space-y-1">
        {projects.map((p) => (
          <li
            key={p.id}
            className="flex items-center gap-2 rounded border border-white/5 bg-slate-900/40 px-3 py-2"
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ background: p.color || "#64748b" }}
            />
            <span className="text-xs text-white">{p.name}</span>
            {p.customer_name && (
              <span className="text-[10px] text-slate-500">— {p.customer_name}</span>
            )}
            {p.status === "planned" && (
              <span className="ml-auto rounded bg-slate-700/50 px-1.5 py-0.5 text-[9px] text-slate-300">
                geplant
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
