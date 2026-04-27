"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, Trash2, X, AlertTriangle, Search } from "lucide-react";
import type {
  Project,
  ProjectTeamMember,
  ProjectRole,
  ResourceAvailabilityEntry,
} from "../types";
import { PROJECT_ROLES } from "../types";
import { addWeeks, currentMonday, isoWeek } from "../lib/weeks";

const ROLE_LABELS: Record<ProjectRole, string> = {
  pm: "PM",
  po: "PO",
  consultant: "Consultant",
  dev: "Dev",
  tester: "Tester",
};

interface UserOpt {
  id: number;
  display_name: string;
  email: string;
}

export function TeamPanel({
  project,
  team,
  editable,
  onChange,
}: {
  project: Project;
  team: ProjectTeamMember[];
  editable: boolean;
  onChange: () => void;
}) {
  const [availability, setAvailability] = useState<ResourceAvailabilityEntry[]>([]);
  const [showPicker, setShowPicker] = useState(false);
  const [editRoleFor, setEditRoleFor] = useState<number | null>(null);

  useEffect(() => {
    if (team.length === 0) {
      setAvailability([]);
      return;
    }
    const ids = team.map((m) => m.user_id).join(",");
    const from = currentMonday();
    const to = addWeeks(from, 4);
    const ctrl = new AbortController();
    fetch(
      `/api/projektplaner/resource-availability?user_ids=${ids}&week_from=${from}&week_to=${to}`,
      { signal: ctrl.signal },
    )
      .then((r) => (r.ok ? r.json() : { entries: [] }))
      .then((j) => setAvailability(j.entries ?? []))
      .catch(() => {
        /* aborted or error */
      });
    return () => ctrl.abort();
  }, [team]);

  async function remove(userId: number) {
    if (!confirm("Teammitglied entfernen?")) return;
    await fetch(`/api/projektplaner/projekte/${project.id}/team-members/${userId}`, {
      method: "DELETE",
    });
    onChange();
  }

  async function changeRole(userId: number, role: ProjectRole) {
    await fetch(`/api/projektplaner/projekte/${project.id}/team-members/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project_role: role }),
    });
    setEditRoleFor(null);
    onChange();
  }

  async function addUser(userId: number) {
    await fetch(`/api/projektplaner/projekte/${project.id}/team-members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: userId, project_role: "consultant" }),
    });
    setShowPicker(false);
    onChange();
  }

  const currentMondayStr = currentMonday();

  function currentWeekLoad(userId: number): { hours: number; absence: boolean } {
    const entry = availability.find(
      (a) => a.user_id === userId && a.week_start === currentMondayStr,
    );
    return {
      hours: entry?.hours_allocated ?? 0,
      absence: entry?.has_absence ?? false,
    };
  }

  return (
    <div className="flex flex-col h-full border-l border-[#2d3136] bg-[#15181c]">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#2d3136]">
        <h3 className="text-base font-semibold text-white">Team</h3>
        {editable && (
          <button
            type="button"
            onClick={() => setShowPicker(true)}
            className="p-1 rounded hover:bg-white/10 text-white/70 hover:text-white"
            aria-label="Teammitglied hinzufügen"
            title="Teammitglied hinzufügen"
          >
            <Plus size={16} />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        {team.length === 0 ? (
          <div className="px-4 py-6 text-xs text-white/40">
            Noch keine Teammitglieder.
          </div>
        ) : (
          <ul className="divide-y divide-[#2d3136]">
            {team.map((m) => {
              const load = currentWeekLoad(m.user_id);
              return (
                <li key={m.user_id} className="px-4 py-3 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-base text-white truncate">
                        {m.user_display_name || m.user_email}
                      </div>
                      <div className="text-xs text-white/40 truncate">{m.user_email}</div>
                    </div>
                    {editable && (
                      <button
                        type="button"
                        onClick={() => remove(m.user_id)}
                        className="text-white/40 hover:text-red-400 shrink-0"
                        aria-label="Entfernen"
                        title="Entfernen"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {editRoleFor === m.user_id && editable ? (
                      <select
                        autoFocus
                        value={m.project_role}
                        onChange={(e) => changeRole(m.user_id, e.target.value as ProjectRole)}
                        onBlur={() => setEditRoleFor(null)}
                        className="px-1.5 py-0.5 text-[10px] bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
                      >
                        {PROJECT_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <button
                        type="button"
                        onClick={() => editable && setEditRoleFor(m.user_id)}
                        disabled={!editable}
                        className={`px-1.5 py-0.5 text-[10px] rounded bg-blue-500/15 text-blue-300 border border-blue-500/30 ${editable ? "hover:bg-blue-500/25 cursor-pointer" : "cursor-default"}`}
                      >
                        {ROLE_LABELS[m.project_role]}
                      </button>
                    )}
                    <span
                      className={`px-1.5 py-0.5 text-[10px] rounded border ${
                        load.hours >= 40
                          ? "bg-red-500/15 text-red-300 border-red-500/30"
                          : load.hours >= 32
                            ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                            : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                      }`}
                      title={`Allokation in KW ${isoWeek(currentMondayStr)}`}
                    >
                      {load.hours.toFixed(2).replace(/\.?0+$/, "")}h / 40h · KW {isoWeek(currentMondayStr)}
                    </span>
                    {load.absence && (
                      <span
                        className="px-1.5 py-0.5 text-[10px] rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 flex items-center gap-0.5"
                        title="Abwesenheit in dieser oder kommenden Woche"
                      >
                        <AlertTriangle size={10} />
                        Abwesenheit
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {showPicker && (
        <UserPickerModal
          excludeIds={team.map((m) => m.user_id)}
          onPick={addUser}
          onClose={() => setShowPicker(false)}
        />
      )}
    </div>
  );
}

function UserPickerModal({
  excludeIds,
  onPick,
  onClose,
}: {
  excludeIds: number[];
  onPick: (userId: number) => void;
  onClose: () => void;
}) {
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/workspace/users-list")
      .then((r) => (r.ok ? r.json() : { users: [] }))
      .then((j) => {
        setUsers(
          (j.users ?? []).map((u: { id: number; display_name: string; email: string }) => ({
            id: u.id,
            display_name: u.display_name,
            email: u.email,
          })),
        );
        setLoading(false);
      })
      .catch(() => setLoading(false));
    inputRef.current?.focus();
  }, []);

  const excluded = new Set(excludeIds);
  const q = query.trim().toLowerCase();
  const filtered = users
    .filter((u) => !excluded.has(u.id))
    .filter((u) =>
      q === ""
        ? true
        : (u.display_name ?? "").toLowerCase().includes(q) || u.email.toLowerCase().includes(q),
    )
    .slice(0, 50);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onMouseDown={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg bg-[#1a1d21] border border-[#2d3136] text-white shadow-2xl flex flex-col max-h-[70vh]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#2d3136] px-5 py-3">
          <h2 className="text-base font-semibold">Teammitglied hinzufügen</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-white/60 hover:text-white"
            aria-label="Schließen"
          >
            <X size={18} />
          </button>
        </div>
        <div className="px-5 py-3 border-b border-[#2d3136]">
          <div className="relative">
            <Search
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/40 pointer-events-none"
            />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Name oder E-Mail suchen…"
              className="w-full pl-8 pr-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="px-5 py-6 text-sm text-white/50">Lade…</div>
          ) : filtered.length === 0 ? (
            <div className="px-5 py-6 text-sm text-white/50">Keine Treffer.</div>
          ) : (
            <ul className="divide-y divide-[#2d3136]">
              {filtered.map((u) => (
                <li key={u.id}>
                  <button
                    type="button"
                    onClick={() => onPick(u.id)}
                    className="w-full text-left px-5 py-2.5 hover:bg-white/5"
                  >
                    <div className="text-sm text-white truncate">
                      {u.display_name || u.email}
                    </div>
                    <div className="text-[11px] text-white/40 truncate">{u.email}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
