"use client";

import { useEffect, useState } from "react";

interface DevOpsProjectOption {
  id: string;
  name: string;
}

interface ApiResponse {
  projects?: DevOpsProjectOption[];
  error?: string;
}

export function DevOpsProjectPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (name: string) => void;
}) {
  const [projects, setProjects] = useState<DevOpsProjectOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch("/api/projektplaner/devops/projects")
      .then((r) => r.json())
      .then((j: ApiResponse) => {
        if (cancelled) return;
        if (j.error) {
          setError(j.error);
          setProjects([]);
        } else {
          const sorted = (j.projects ?? []).slice().sort((a, b) => a.name.localeCompare(b.name));
          setProjects(sorted);
          setError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Laden fehlgeschlagen");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  if (loading) {
    return (
      <div className="text-xs text-white/40 px-3 py-2 border border-[#2d3136] rounded bg-[#0B1120]">
        Lade Azure DevOps-Projekte…
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-2">
        <div className="rounded border border-yellow-500/40 bg-yellow-500/10 px-3 py-2 text-xs text-yellow-100">
          DevOps-Projekte konnten nicht geladen werden ({error}). Du kannst den Namen manuell eingeben.
        </div>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
          placeholder="DevOps-Projekt-Name"
        />
      </div>
    );
  }

  // Pinned option for the current value when it isn't in the fetched list
  // (e.g. legacy free-text entry or project the user no longer has access to).
  const valueInList = !value || projects.some((p) => p.name === value);

  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
    >
      <option value="">— nicht verknüpft —</option>
      {!valueInList && (
        <option value={value}>{value} (nicht in deiner Liste)</option>
      )}
      {projects.map((p) => (
        <option key={p.id} value={p.name}>{p.name}</option>
      ))}
    </select>
  );
}
