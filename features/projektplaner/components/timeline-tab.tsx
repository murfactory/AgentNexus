"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Diamond } from "lucide-react";
import type {
  Project,
  ProjectPhase,
  ProjectMilestone,
  ProjectTeamMember,
  MilestoneType,
  PhaseKey,
} from "../types";
import { PHASE_KEYS } from "../types";
import { addWeeks, currentMonday, isoWeek, weekDiff, mondayOf } from "../lib/weeks";
import { PhaseLane } from "./phase-lane";
import { PhaseEditPopover } from "./phase-edit-popover";
import {
  MilestoneChips,
  MILESTONE_DRAG_MIME,
  MILESTONE_TYPE_COLORS,
} from "./milestone-chips";
import { MilestonePopover } from "./milestone-popover";
import { TeamPanel } from "./team-panel";

interface MeInfo {
  id: number;
  email: string;
  role: string;
}

interface DraftMilestone {
  type: MilestoneType;
  date: string;
}

export function TimelineTab({
  project,
  phases,
  milestones,
  team,
  onChange,
}: {
  project: Project;
  phases: ProjectPhase[];
  milestones: ProjectMilestone[];
  team: ProjectTeamMember[];
  onChange: () => void;
}) {
  const [editablePhase, setEditablePhase] = useState<PhaseKey | null>(null);
  const [editableMilestone, setEditableMilestone] = useState<ProjectMilestone | null>(null);
  const [draftMilestone, setDraftMilestone] = useState<DraftMilestone | null>(null);
  const [me, setMe] = useState<MeInfo | null>(null);
  const [meLoaded, setMeLoaded] = useState(false);
  const [dragOverWeek, setDragOverWeek] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/workspace/users/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j && typeof j.id === "number") {
          setMe({ id: j.id, email: j.email, role: j.role });
        }
      })
      .catch(() => {
        /* ignore */
      })
      .finally(() => setMeLoaded(true));
  }, []);

  const editable = useMemo(() => {
    if (!meLoaded || !me) return false;
    if (me.role === "admin") return true;
    if (project.manager_id !== null && project.manager_id === me.id) return true;
    return false;
  }, [me, meLoaded, project.manager_id]);

  // Timeline range
  const rangeStart = useMemo(() => addWeeks(currentMonday(), -4), []);
  const rangeWeeks = 24;

  const weekList = useMemo(() => {
    const list: string[] = [];
    for (let i = 0; i < rangeWeeks; i++) list.push(addWeeks(rangeStart, i));
    return list;
  }, [rangeStart]);

  const todayMonday = currentMonday();
  const todayIdx = weekDiff(rangeStart, todayMonday);

  // Phases API
  async function savePhase(updated: {
    phase_key: PhaseKey;
    start_week: string;
    end_week: string;
  }) {
    const next = phases
      .filter((p) => p.phase_key !== updated.phase_key)
      .map((p) => ({ phase_key: p.phase_key, start_week: p.start_week, end_week: p.end_week }))
      .concat(updated);
    await fetch(`/api/projektplaner/projekte/${project.id}/phases`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phases: next }),
    });
    onChange();
  }

  async function deletePhase(phaseKey: PhaseKey) {
    const next = phases
      .filter((p) => p.phase_key !== phaseKey)
      .map((p) => ({ phase_key: p.phase_key, start_week: p.start_week, end_week: p.end_week }));
    await fetch(`/api/projektplaner/projekte/${project.id}/phases`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phases: next }),
    });
    onChange();
  }

  // Milestones API
  async function createMilestone(data: {
    name: string;
    due_date: string;
    type: MilestoneType;
    note: string | null;
  }) {
    await fetch(`/api/projektplaner/projekte/${project.id}/milestones`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    onChange();
  }

  async function updateMilestone(
    id: number,
    patch: { name?: string; due_date?: string; type?: MilestoneType; note?: string | null },
  ) {
    await fetch(`/api/projektplaner/projekte/${project.id}/milestones/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    onChange();
  }

  async function removeMilestone(id: number) {
    await fetch(`/api/projektplaner/projekte/${project.id}/milestones/${id}`, {
      method: "DELETE",
    });
    onChange();
  }

  // Drop zone over week header — reads type + computes which week was dropped
  const headerRef = useRef<HTMLDivElement>(null);
  function weekFromClientX(clientX: number): string | null {
    if (!headerRef.current) return null;
    const rect = headerRef.current.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right) return null;
    const rel = (clientX - rect.left) / rect.width;
    const idx = Math.max(0, Math.min(rangeWeeks - 1, Math.floor(rel * rangeWeeks)));
    return weekList[idx];
  }

  function onDragOverHeader(e: React.DragEvent) {
    if (!editable) return;
    if (!e.dataTransfer.types.includes(MILESTONE_DRAG_MIME)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    const w = weekFromClientX(e.clientX);
    if (w) setDragOverWeek(w);
  }

  function onDragLeaveHeader() {
    setDragOverWeek(null);
  }

  function onDropHeader(e: React.DragEvent) {
    if (!editable) return;
    const type = e.dataTransfer.getData(MILESTONE_DRAG_MIME);
    if (!type) return;
    e.preventDefault();
    const w = weekFromClientX(e.clientX);
    setDragOverWeek(null);
    if (!w) return;
    // Use Monday of dropped week as prefilled due_date.
    const snapped = mondayOf(w);
    if (!snapped) return;
    setDraftMilestone({ type: type as MilestoneType, date: snapped });
  }

  const currentPhase = editablePhase
    ? phases.find((p) => p.phase_key === editablePhase) ?? null
    : null;

  return (
    <div className="flex h-full min-h-0">
      {/* Left: milestone chip sidebar */}
      <div className="w-[160px] shrink-0">
        <MilestoneChips
          editable={editable}
          onQuickAdd={(type, date) => setDraftMilestone({ type, date })}
        />
      </div>

      {/* Center: week header + lanes */}
      <div className="flex-1 min-w-0 overflow-x-auto">
        <div className="min-w-[960px]">
          {/* Week header with drop zone — split into two rows so milestones
              don't overlap the KW labels (issue #137). Top row reserved for
              milestone diamonds + names, bottom row shows week numbers. */}
          <div
            ref={headerRef}
            onDragOver={onDragOverHeader}
            onDragLeave={onDragLeaveHeader}
            onDrop={onDropHeader}
            className="relative h-[68px] border-b border-[#2d3136] bg-[#15181c]"
          >
            {/* Milestone row (top, 32px) */}
            <div className="relative h-8">
              {milestones.map((m) => {
                const idx = weekDiff(rangeStart, m.due_date);
                if (idx < 0 || idx >= rangeWeeks) return null;
                const leftPct = ((idx + 0.5) / rangeWeeks) * 100;
                return (
                  <button
                    type="button"
                    key={m.id}
                    onClick={() => setEditableMilestone(m)}
                    className="absolute top-0.5 -translate-x-1/2 flex flex-col items-center group z-10"
                    style={{ left: `${leftPct}%` }}
                    title={`${m.name} — ${m.due_date}`}
                  >
                    <Diamond
                      size={14}
                      fill={MILESTONE_TYPE_COLORS[m.type]}
                      color={MILESTONE_TYPE_COLORS[m.type]}
                      className="drop-shadow"
                    />
                    <span className="text-[9px] text-white/70 max-w-[80px] truncate group-hover:text-white whitespace-nowrap">
                      {m.name}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Week-number row (bottom) */}
            <div className="flex h-9 border-t border-[#2d3136]/40">
              {weekList.map((w, i) => {
                const isToday = i === todayIdx;
                const isHover = dragOverWeek === w;
                return (
                  <div
                    key={w}
                    className={`flex-1 min-w-0 flex flex-col items-center justify-center border-r border-[#2d3136] text-[10px] whitespace-nowrap overflow-hidden ${
                      isToday ? "bg-blue-500/10" : ""
                    } ${isHover ? "bg-emerald-500/20" : ""}`}
                    title={w}
                  >
                    <span className="text-white/60 font-medium whitespace-nowrap">
                      KW {String(isoWeek(w)).padStart(2, "0")}
                    </span>
                    <span className="text-white/30 text-[9px] whitespace-nowrap">
                      {w.slice(5)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Lanes */}
          <div className="relative">
            {PHASE_KEYS.map((k) => {
              const phase = phases.find((p) => p.phase_key === k) ?? null;
              return (
                <PhaseLane
                  key={k}
                  phaseKey={k}
                  phase={phase}
                  rangeStart={rangeStart}
                  zoomWeeks={rangeWeeks}
                  editable={editable}
                  onEditRequest={() => setEditablePhase(k)}
                  onUpdate={(p) => savePhase(p)}
                />
              );
            })}

            {/* Current-week line across all lanes */}
            {todayIdx >= 0 && todayIdx < rangeWeeks && (
              <div
                className="absolute top-0 bottom-0 w-px bg-blue-400/60 pointer-events-none"
                style={{ left: `${((todayIdx + 0.5) / rangeWeeks) * 100}%` }}
              />
            )}
          </div>
        </div>
      </div>

      {/* Right: team panel */}
      <div className="w-[320px] shrink-0">
        <TeamPanel
          project={project}
          team={team}
          editable={editable}
          onChange={onChange}
        />
      </div>

      {/* Popovers */}
      {editablePhase && (
        <PhaseEditPopover
          phaseKey={editablePhase}
          currentPhase={currentPhase}
          onSave={(p) => savePhase(p)}
          onDelete={currentPhase ? () => deletePhase(editablePhase) : undefined}
          onClose={() => setEditablePhase(null)}
        />
      )}

      {editableMilestone && (
        <MilestonePopover
          existing={editableMilestone}
          onSave={(data) =>
            updateMilestone(editableMilestone.id, {
              name: data.name,
              due_date: data.due_date,
              type: data.type,
              note: data.note,
            })
          }
          onDelete={() => removeMilestone(editableMilestone.id)}
          onClose={() => setEditableMilestone(null)}
        />
      )}

      {draftMilestone && (
        <MilestonePopover
          initialType={draftMilestone.type}
          initialDate={draftMilestone.date}
          onSave={(data) => createMilestone(data)}
          onClose={() => setDraftMilestone(null)}
        />
      )}
    </div>
  );
}
