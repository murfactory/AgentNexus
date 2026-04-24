"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Settings } from "lucide-react";
import { usePageTitle } from "@/shared/components/page-title";
import type {
  Project,
  ProjectPhase,
  ProjectMilestone,
  ProjectTeamMember,
  ProjectWeeklyStatus,
} from "../types";
import { PHASE_LABELS } from "../types";
import { currentMonday, isoWeek } from "../lib/weeks";
import { TimelineTab } from "./timeline-tab";
import { StatusTab } from "./status-tab";
import { LogsTab } from "./logs-tab";
import { ProjektSettingsDrawer } from "./projekt-settings-drawer";

type TabKey = "timeline" | "status" | "logs";

export function ProjektDetailShell({ projectId }: { projectId: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const tab = (search.get("tab") ?? "timeline") as TabKey;
  const setTab = (t: TabKey) =>
    router.replace(`/projektplaner/projekte/${projectId}?tab=${t}`);

  const [project, setProject] = useState<Project | null>(null);
  const [phases, setPhases] = useState<ProjectPhase[]>([]);
  const [milestones, setMilestones] = useState<ProjectMilestone[]>([]);
  const [team, setTeam] = useState<ProjectTeamMember[]>([]);
  const [latestStatus, setLatestStatus] = useState<ProjectWeeklyStatus | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  async function reload() {
    const res = await fetch(`/api/projektplaner/projekte/${projectId}`);
    const j = await res.json();
    setProject(j.project);
    setPhases(j.phases ?? []);
    setMilestones(j.milestones ?? []);
    setTeam(j.team ?? []);
    setLatestStatus(j.latestStatus ?? null);
  }

  useEffect(() => {
    reload();
  }, [projectId]);

  usePageTitle(project?.name ?? "Projekt");

  // Current-week phase (if any) — find the phase whose [start_week, end_week]
  // contains the current Monday.
  const currentPhaseKey = useMemo(() => {
    const today = currentMonday();
    if (!today) return null;
    const match = phases.find(
      (p) => p.start_week <= today && today <= p.end_week,
    );
    return match?.phase_key ?? null;
  }, [phases]);

  if (!project) return <div className="p-6 text-white/60">Lade…</div>;

  const ampelColor =
    latestStatus?.overall_status === "green"
      ? "bg-emerald-500"
      : latestStatus?.overall_status === "yellow"
      ? "bg-yellow-500"
      : latestStatus?.overall_status === "red"
      ? "bg-red-500"
      : "bg-white/20";
  const ampelKw = latestStatus?.report_date
    ? `KW ${String(isoWeek(latestStatus.report_date)).padStart(2, "0")}`
    : null;

  return (
    <>
      {/* Project-context header — always shows which project you're in */}
      <div className="px-4 py-3 border-b border-[#2d3136] bg-[#0b1120] flex items-center gap-4 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          {project.color ? (
            <span
              className="w-3 h-3 rounded-full shrink-0"
              style={{ backgroundColor: project.color }}
            />
          ) : (
            <span className="w-3 h-3 rounded-full shrink-0 bg-white/20" />
          )}
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-white truncate">{project.name}</h1>
            {project.customer_name && (
              <div className="text-xs text-white/50 truncate">{project.customer_name}</div>
            )}
          </div>
        </div>
        {latestStatus && (
          <div className="flex items-center gap-2 text-base">
            <span className={`w-2 h-2 rounded-full ${ampelColor}`} />
            <span className="text-white/60">
              Letzte Ampel{ampelKw ? ` (${ampelKw})` : ""}
            </span>
          </div>
        )}
        {currentPhaseKey && (
          <div className="text-base text-white/60">
            Phase: <span className="text-white/80">{PHASE_LABELS[currentPhaseKey]}</span>
          </div>
        )}
      </div>

      <div className="flex items-center border-b border-[#2d3136] px-4">
        {(["timeline", "status", "logs"] as TabKey[]).map((k) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-4 py-3 text-base ${
              tab === k
                ? "border-b-2 border-blue-500 text-white"
                : "text-white/60 hover:text-white"
            }`}
          >
            {k === "timeline" ? "Timeline" : k === "status" ? "Status" : "Logs"}
          </button>
        ))}
        <div className="ml-auto">
          <button
            onClick={() => setShowSettings(true)}
            className="p-2 text-white/60 hover:text-white"
            aria-label="Einstellungen"
          >
            <Settings size={18} />
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-auto">
        {tab === "timeline" && (
          <TimelineTab
            project={project}
            phases={phases}
            milestones={milestones}
            team={team}
            onChange={reload}
          />
        )}
        {tab === "status" && <StatusTab project={project} onChange={reload} />}
        {tab === "logs" && <LogsTab project={project} />}
      </div>
      {showSettings && (
        <ProjektSettingsDrawer
          project={project}
          onClose={() => setShowSettings(false)}
          onSaved={() => {
            setShowSettings(false);
            reload();
          }}
        />
      )}
    </>
  );
}
