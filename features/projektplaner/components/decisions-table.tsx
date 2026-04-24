"use client";

import { useCallback, useEffect, useState } from "react";
import { Edit2, Trash2, Plus, X, Check } from "lucide-react";
import type { ProjectDecision, DecisionStatus } from "../types";

interface UserOpt {
  id: number;
  display_name: string;
  email: string;
}

type Filter = "open" | "closed" | "all";

interface DraftFields {
  decision_text: string;
  details: string;
  assignee_user_id: number | null;
  due_date: string;
  ado_id: string;
}

const EMPTY_DRAFT: DraftFields = {
  decision_text: "",
  details: "",
  assignee_user_id: null,
  due_date: "",
  ado_id: "",
};

function truncate(s: string | null, n: number): string {
  if (!s) return "—";
  return s.length > n ? s.slice(0, n) + "…" : s;
}

export function DecisionsTable({ projectId }: { projectId: string }) {
  const [decisions, setDecisions] = useState<ProjectDecision[]>([]);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [filter, setFilter] = useState<Filter>("open");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<DraftFields>(EMPTY_DRAFT);
  const [newDraft, setNewDraft] = useState<DraftFields | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(
        `/api/projektplaner/projekte/${projectId}/decisions?status=${filter}`,
      );
      if (!res.ok) {
        setError(`Laden fehlgeschlagen (HTTP ${res.status})`);
        return;
      }
      const j = await res.json();
      setDecisions(j.decisions ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Laden fehlgeschlagen");
    }
  }, [projectId, filter]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    fetch("/api/workspace/users-list")
      .then((r) => (r.ok ? r.json() : { users: [] }))
      .then((j) =>
        setUsers(
          (j.users ?? []).map((u: { id: number; display_name: string; email: string }) => ({
            id: u.id,
            display_name: u.display_name,
            email: u.email,
          })),
        ),
      )
      .catch(() => setUsers([]));
  }, []);

  function startEdit(d: ProjectDecision) {
    setEditingId(d.id);
    setEditDraft({
      decision_text: d.decision_text,
      details: d.details ?? "",
      assignee_user_id: d.assignee_user_id,
      due_date: d.due_date ?? "",
      ado_id: d.ado_id != null ? String(d.ado_id) : "",
    });
  }

  function cancelEdit() {
    setEditingId(null);
    setEditDraft(EMPTY_DRAFT);
  }

  async function saveEdit(id: number) {
    if (!editDraft.decision_text.trim()) {
      setError("Entscheidung darf nicht leer sein");
      return;
    }
    try {
      const res = await fetch(
        `/api/projektplaner/projekte/${projectId}/decisions/${id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision_text: editDraft.decision_text.trim(),
            details: editDraft.details || null,
            assignee_user_id: editDraft.assignee_user_id,
            due_date: editDraft.due_date || null,
            ado_id: editDraft.ado_id ? Number(editDraft.ado_id) || null : null,
          }),
        },
      );
      if (!res.ok) {
        const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        setError(j.error ?? `Speichern fehlgeschlagen`);
        return;
      }
      cancelEdit();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Speichern fehlgeschlagen");
    }
  }

  async function toggleStatus(d: ProjectDecision) {
    const next: DecisionStatus = d.status === "open" ? "closed" : "open";
    try {
      const res = await fetch(
        `/api/projektplaner/projekte/${projectId}/decisions/${d.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: next }),
        },
      );
      if (!res.ok) {
        setError(`Status-Änderung fehlgeschlagen (HTTP ${res.status})`);
        return;
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Status-Änderung fehlgeschlagen");
    }
  }

  async function remove(id: number) {
    try {
      const res = await fetch(
        `/api/projektplaner/projekte/${projectId}/decisions/${id}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        setError(`Löschen fehlgeschlagen (HTTP ${res.status})`);
        return;
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Löschen fehlgeschlagen");
    }
  }

  async function saveNew() {
    if (!newDraft) return;
    if (!newDraft.decision_text.trim()) {
      setError("Entscheidung darf nicht leer sein");
      return;
    }
    try {
      const res = await fetch(
        `/api/projektplaner/projekte/${projectId}/decisions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision_text: newDraft.decision_text.trim(),
            details: newDraft.details || null,
            assignee_user_id: newDraft.assignee_user_id,
            due_date: newDraft.due_date || null,
            ado_id: newDraft.ado_id ? Number(newDraft.ado_id) || null : null,
          }),
        },
      );
      if (!res.ok) {
        const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        setError(j.error ?? "Anlegen fehlgeschlagen");
        return;
      }
      setNewDraft(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Anlegen fehlgeschlagen");
    }
  }

  return (
    <div className="space-y-3">
      {/* Filters */}
      <div className="flex items-center gap-2">
        {(["open", "closed", "all"] as Filter[]).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`px-3 py-1 text-sm rounded border ${
              filter === f
                ? "bg-blue-600 border-blue-600 text-white"
                : "border-[#2d3136] text-white/70 hover:bg-white/5"
            }`}
          >
            {f === "open" ? "Open" : f === "closed" ? "Closed" : "Alle"}
          </button>
        ))}
        <div className="ml-auto">
          {!newDraft && (
            <button
              type="button"
              onClick={() => setNewDraft({ ...EMPTY_DRAFT })}
              className="px-3 py-1 text-sm bg-blue-600 hover:bg-blue-500 text-white rounded flex items-center gap-1"
            >
              <Plus size={14} />
              Neue Entscheidung
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
          {error}
        </div>
      )}

      <div className="rounded border border-[#2d3136] overflow-hidden">
        <table className="w-full text-sm table-fixed">
          <thead className="bg-[#15181c] text-white/60 text-xs uppercase tracking-wide">
            <tr>
              <th className="text-left px-3 py-2 w-[28%]">Decision</th>
              <th className="text-left px-3 py-2">Details</th>
              <th className="text-left px-3 py-2 w-[150px]">Assignee</th>
              <th className="text-left px-3 py-2 w-[120px]">Due</th>
              <th className="text-left px-3 py-2 w-[96px]">ADO-ID</th>
              <th className="text-left px-3 py-2 w-[104px]">Status</th>
              <th className="text-right px-3 py-2 w-[90px]">Aktionen</th>
            </tr>
          </thead>
          <tbody>
            {newDraft && (
              <NewRow
                draft={newDraft}
                users={users}
                onChange={setNewDraft}
                onSave={saveNew}
                onCancel={() => setNewDraft(null)}
              />
            )}
            {decisions.length === 0 && !newDraft && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-white/40">
                  Keine Entscheidungen
                </td>
              </tr>
            )}
            {decisions.map((d) =>
              editingId === d.id ? (
                <EditRow
                  key={d.id}
                  draft={editDraft}
                  users={users}
                  onChange={setEditDraft}
                  onSave={() => saveEdit(d.id)}
                  onCancel={cancelEdit}
                />
              ) : (
                <tr
                  key={d.id}
                  className="border-t border-[#2d3136] hover:bg-white/[0.02] cursor-pointer"
                  onClick={() => startEdit(d)}
                >
                  <td className="px-3 py-2 text-white align-top">{d.decision_text}</td>
                  <td className="px-3 py-2 text-white/70 align-top">
                    {truncate(d.details, 60)}
                  </td>
                  <td className="px-3 py-2 text-white/70 align-top truncate">
                    {d.assignee_name ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-white/70 align-top whitespace-nowrap">
                    {d.due_date ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-white/70 align-top whitespace-nowrap">
                    {d.ado_id ?? "—"}
                  </td>
                  <td className="px-3 py-2 align-top">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleStatus(d);
                      }}
                      className={`inline-block min-w-[72px] text-center px-2 py-0.5 text-xs rounded border ${
                        d.status === "open"
                          ? "border-blue-500 text-blue-300 bg-blue-500/10"
                          : "border-white/20 text-white/50 bg-white/5"
                      }`}
                    >
                      {d.status}
                    </button>
                  </td>
                  <td className="px-3 py-2 text-right align-top">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          startEdit(d);
                        }}
                        className="p-1 text-white/50 hover:text-white"
                        aria-label="Bearbeiten"
                      >
                        <Edit2 size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          remove(d.id);
                        }}
                        className="p-1 text-white/50 hover:text-red-400"
                        aria-label="Löschen"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function NewRow({
  draft,
  users,
  onChange,
  onSave,
  onCancel,
}: {
  draft: DraftFields;
  users: UserOpt[];
  onChange: (d: DraftFields) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <tr className="border-t border-[#2d3136] bg-[#15181c]">
      <td className="px-3 py-2">
        <input
          type="text"
          value={draft.decision_text}
          onChange={(e) => onChange({ ...draft, decision_text: e.target.value })}
          placeholder="Entscheidung…"
          className="w-full px-2 py-1 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
          autoFocus
        />
      </td>
      <td className="px-3 py-2 align-top">
        <textarea
          value={draft.details}
          onChange={(e) => onChange({ ...draft, details: e.target.value })}
          placeholder="Details…"
          rows={3}
          className="w-full px-2 py-1 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500 resize-y min-h-[60px]"
        />
      </td>
      <td className="px-3 py-2">
        <select
          value={draft.assignee_user_id ?? ""}
          onChange={(e) =>
            onChange({
              ...draft,
              assignee_user_id: e.target.value ? Number(e.target.value) : null,
            })
          }
          className="w-full px-2 py-1 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
        >
          <option value="">—</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.display_name || u.email}
            </option>
          ))}
        </select>
      </td>
      <td className="px-3 py-2">
        <input
          type="date"
          value={draft.due_date}
          onChange={(e) => onChange({ ...draft, due_date: e.target.value })}
          className="w-full px-2 py-1 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
        />
      </td>
      <td className="px-3 py-2">
        <input
          type="number"
          value={draft.ado_id}
          onChange={(e) => onChange({ ...draft, ado_id: e.target.value })}
          className="w-full px-2 py-1 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
        />
      </td>
      <td className="px-3 py-2 text-white/40 text-xs">open</td>
      <td className="px-3 py-2 text-right">
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={onSave}
            className="p-1 text-emerald-400 hover:text-emerald-300"
            aria-label="Speichern"
          >
            <Check size={14} />
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 text-white/50 hover:text-white"
            aria-label="Abbrechen"
          >
            <X size={14} />
          </button>
        </div>
      </td>
    </tr>
  );
}

function EditRow({
  draft,
  users,
  onChange,
  onSave,
  onCancel,
}: {
  draft: DraftFields;
  users: UserOpt[];
  onChange: (d: DraftFields) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <tr className="border-t border-[#2d3136] bg-[#15181c]">
      <td className="px-3 py-2">
        <input
          type="text"
          value={draft.decision_text}
          onChange={(e) => onChange({ ...draft, decision_text: e.target.value })}
          className="w-full px-2 py-1 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
        />
      </td>
      <td className="px-3 py-2">
        <input
          type="text"
          value={draft.details}
          onChange={(e) => onChange({ ...draft, details: e.target.value })}
          className="w-full px-2 py-1 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
        />
      </td>
      <td className="px-3 py-2">
        <select
          value={draft.assignee_user_id ?? ""}
          onChange={(e) =>
            onChange({
              ...draft,
              assignee_user_id: e.target.value ? Number(e.target.value) : null,
            })
          }
          className="w-full px-2 py-1 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
        >
          <option value="">—</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.display_name || u.email}
            </option>
          ))}
        </select>
      </td>
      <td className="px-3 py-2">
        <input
          type="date"
          value={draft.due_date}
          onChange={(e) => onChange({ ...draft, due_date: e.target.value })}
          className="w-full px-2 py-1 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
        />
      </td>
      <td className="px-3 py-2">
        <input
          type="number"
          value={draft.ado_id}
          onChange={(e) => onChange({ ...draft, ado_id: e.target.value })}
          className="w-full px-2 py-1 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
        />
      </td>
      <td className="px-3 py-2 text-white/40 text-xs">—</td>
      <td className="px-3 py-2 text-right">
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={onSave}
            className="p-1 text-emerald-400 hover:text-emerald-300"
            aria-label="Speichern"
          >
            <Check size={14} />
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 text-white/50 hover:text-white"
            aria-label="Abbrechen"
          >
            <X size={14} />
          </button>
        </div>
      </td>
    </tr>
  );
}
