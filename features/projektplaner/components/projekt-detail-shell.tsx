"use client";

import { useEffect, useState } from "react";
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
  const [, setLatestStatus] = useState<ProjectWeeklyStatus | null>(null);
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

  if (!project) return <div className="p-6 text-white/60">Lade…</div>;

  return (
    <>
      <div className="flex items-center border-b border-[#2d3136] px-4">
        {(["timeline", "status", "logs"] as TabKey[]).map((k) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-4 py-3 text-sm ${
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
