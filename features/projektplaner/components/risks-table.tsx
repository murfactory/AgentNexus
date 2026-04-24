"use client";

import { useCallback, useEffect, useState } from "react";
import { Edit2, Trash2, Plus, X, Check } from "lucide-react";
import type { ProjectRisk, RiskImpact, RiskStatus } from "../types";

interface UserOpt {
  id: number;
  display_name: string;
  email: string;
}

type Filter = "open" | "mitigated" | "closed" | "all";

interface DraftFields {
  risk_text: string;
  details: string;
  impact: RiskImpact;
  mitigation: string;
  assignee_user_id: number | null;
  ado_id: string;
}

const EMPTY_DRAFT: DraftFields = {
  risk_text: "",
  details: "",
  impact: "medium",
  mitigation: "",
  assignee_user_id: null,
  ado_id: "",
};

const IMPACT_COLORS: Record<RiskImpact, string> = {
  low: "bg-white/10 text-white/70 border-white/20",
  medium: "bg-yellow-500/15 text-yellow-300 border-yellow-500/40",
  high: "bg-red-500/15 text-red-300 border-red-500/40",
};

const STATUS_ORDER: RiskStatus[] = ["open", "mitigated", "closed"];

const STATUS_COLORS: Record<RiskStatus, string> = {
  open: "border-blue-500 text-blue-300 bg-blue-500/10",
  mitigated: "border-emerald-500 text-emerald-300 bg-emerald-500/10",
  closed: "border-white/20 text-white/50 bg-white/5",
};

function truncate(s: string | null, n: number): string {
  if (!s) return "—";
  return s.length > n ? s.slice(0, n) + "…" : s;
}

function nextStatus(s: RiskStatus): RiskStatus {
  const idx = STATUS_ORDER.indexOf(s);
  return STATUS_ORDER[(idx + 1) % STATUS_ORDER.length];
}

export function RisksTable({ projectId }: { projectId: string }) {
  const [risks, setRisks] = useState<ProjectRisk[]>([]);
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
        `/api/projektplaner/projekte/${projectId}/risks?status=${filter}`,
      );
      if (!res.ok) {
        setError(`Laden fehlgeschlagen (HTTP ${res.status})`);
        return;
      }
      const j = await res.json();
      setRisks(j.risks ?? []);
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

  function startEdit(r: ProjectRisk) {
    setEditingId(r.id);
    setEditDraft({
      risk_text: r.risk_text,
      details: r.details ?? "",
      impact: r.impact,
      mitigation: r.mitigation ?? "",
      assignee_user_id: r.assignee_user_id,
      ado_id: r.ado_id != null ? String(r.ado_id) : "",
    });
  }

  function cancelEdit() {
    setEditingId(null);
    setEditDraft(EMPTY_DRAFT);
  }

  async function saveEdit(id: number) {
    if (!editDraft.risk_text.trim()) {
      setError("Risiko darf nicht leer sein");
      return;
    }
    try {
      const res = await fetch(
        `/api/projektplaner/projekte/${projectId}/risks/${id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            risk_text: editDraft.risk_text.trim(),
            details: editDraft.details || null,
            impact: editDraft.impact,
            mitigation: editDraft.mitigation || null,
            assignee_user_id: editDraft.assignee_user_id,
            ado_id: editDraft.ado_id ? Number(editDraft.ado_id) || null : null,
          }),
        },
      );
      if (!res.ok) {
        const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        setError(j.error ?? "Speichern fehlgeschlagen");
        return;
      }
      cancelEdit();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Speichern fehlgeschlagen");
    }
  }

  async function toggleStatus(r: ProjectRisk) {
    const next = nextStatus(r.status);
    try {
      const res = await fetch(
        `/api/projektplaner/projekte/${projectId}/risks/${r.id}`,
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
        `/api/projektplaner/projekte/${projectId}/risks/${id}`,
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
    if (!newDraft.risk_text.trim()) {
      setError("Risiko darf nicht leer sein");
      return;
    }
    try {
      const res = await fetch(
        `/api/projektplaner/projekte/${projectId}/risks`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            risk_text: newDraft.risk_text.trim(),
            details: newDraft.details || null,
            impact: newDraft.impact,
            mitigation: newDraft.mitigation || null,
            assignee_user_id: newDraft.assignee_user_id,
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
      <div className="flex items-center gap-2">
        {(["open", "mitigated", "closed", "all"] as Filter[]).map((f) => (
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
            {f === "open"
              ? "Open"
              : f === "mitigated"
              ? "Mitigated"
              : f === "closed"
              ? "Closed"
              : "Alle"}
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
              Neues Risiko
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
              <th className="text-left px-3 py-2 w-[22%]">Risiko</th>
              <th className="text-left px-3 py-2">Details</th>
              <th className="text-left px-3 py-2 w-[104px]">Impact</th>
              <th className="text-left px-3 py-2 w-[20%]">Mitigation</th>
              <th className="text-left px-3 py-2 w-[150px]">Assignee</th>
              <th className="text-left px-3 py-2 w-[96px]">ADO-ID</th>
              <th className="text-left px-3 py-2 w-[120px]">Status</th>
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
            {risks.length === 0 && !newDraft && (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-center text-white/40">
                  Keine Risiken
                </td>
              </tr>
            )}
            {risks.map((r) =>
              editingId === r.id ? (
                <EditRow
                  key={r.id}
                  draft={editDraft}
                  users={users}
                  onChange={setEditDraft}
                  onSave={() => saveEdit(r.id)}
                  onCancel={cancelEdit}
                />
              ) : (
                <tr
                  key={r.id}
                  className="border-t border-[#2d3136] hover:bg-white/[0.02] cursor-pointer"
                  onClick={() => startEdit(r)}
                >
                  <td className="px-3 py-2 text-white align-top">{r.risk_text}</td>
                  <td className="px-3 py-2 text-white/70 align-top">
                    {truncate(r.details, 60)}
                  </td>
                  <td className="px-3 py-2 align-top">
                    <span
                      className={`inline-block min-w-[72px] text-center px-2 py-0.5 rounded text-xs border ${IMPACT_COLORS[r.impact]}`}
                    >
                      {r.impact}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-white/70 align-top">
                    {truncate(r.mitigation, 60)}
                  </td>
                  <td className="px-3 py-2 text-white/70 align-top truncate">
                    {r.assignee_name ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-white/70 align-top whitespace-nowrap">
                    {r.ado_id ?? "—"}
                  </td>
                  <td className="px-3 py-2 align-top">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleStatus(r);
                      }}
                      className={`inline-block min-w-[88px] text-center px-2 py-0.5 text-xs rounded border ${STATUS_COLORS[r.status]}`}
                      title="Klick: nächster Status"
                    >
                      {r.status}
                    </button>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          startEdit(r);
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
                          remove(r.id);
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

function RowInputs({
  draft,
  users,
  onChange,
}: {
  draft: DraftFields;
  users: UserOpt[];
  onChange: (d: DraftFields) => void;
}) {
  return (
    <>
      <td className="px-3 py-2">
        <input
          type="text"
          value={draft.risk_text}
          onChange={(e) => onChange({ ...draft, risk_text: e.target.value })}
          placeholder="Risiko…"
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
      <td className="px-3 py-2 align-top">
        <select
          value={draft.impact}
          onChange={(e) => onChange({ ...draft, impact: e.target.value as RiskImpact })}
          className="w-full px-2 py-1 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
        >
          <option value="low">low</option>
          <option value="medium">medium</option>
          <option value="high">high</option>
        </select>
      </td>
      <td className="px-3 py-2 align-top">
        <textarea
          value={draft.mitigation}
          onChange={(e) => onChange({ ...draft, mitigation: e.target.value })}
          placeholder="Mitigation…"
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
          type="number"
          value={draft.ado_id}
          onChange={(e) => onChange({ ...draft, ado_id: e.target.value })}
          className="w-full px-2 py-1 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
        />
      </td>
    </>
  );
}

function NewRow(props: {
  draft: DraftFields;
  users: UserOpt[];
  onChange: (d: DraftFields) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <tr className="border-t border-[#2d3136] bg-[#15181c]">
      <RowInputs {...props} />
      <td className="px-3 py-2 text-white/40 text-xs">open</td>
      <td className="px-3 py-2 text-right">
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={props.onSave}
            className="p-1 text-emerald-400 hover:text-emerald-300"
            aria-label="Speichern"
          >
            <Check size={14} />
          </button>
          <button
            type="button"
            onClick={props.onCancel}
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

function EditRow(props: {
  draft: DraftFields;
  users: UserOpt[];
  onChange: (d: DraftFields) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <tr className="border-t border-[#2d3136] bg-[#15181c]">
      <RowInputs {...props} />
      <td className="px-3 py-2 text-white/40 text-xs">—</td>
      <td className="px-3 py-2 text-right">
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={props.onSave}
            className="p-1 text-emerald-400 hover:text-emerald-300"
            aria-label="Speichern"
          >
            <Check size={14} />
          </button>
          <button
            type="button"
            onClick={props.onCancel}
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
