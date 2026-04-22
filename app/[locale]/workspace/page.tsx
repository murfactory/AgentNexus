"use client";

import { useState } from "react";
import { TodosPanel } from "@/features/workspace/components/todos-panel";
import { NotesPanel } from "@/features/workspace/components/notes-panel";
import { ProjectsPanel } from "@/features/workspace/components/projects-panel";
import { TimeTrackingPanel } from "@/features/workspace/components/time-tracking-panel";
import { DashboardPanel } from "@/features/workspace/components/dashboard-panel";
import { TeamPanel } from "@/features/workspace/components/team-panel";
import { MyWeekPanel } from "@/features/workspace/components/my-week-panel";
import { TileGuard } from "@/shared/components/tile-guard";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "@/shared/components/language-switcher";
import { usePageTitle } from "@/shared/components/page-title";

const TAB_IDS = ["todos", "notes", "projects", "time", "dashboard", "team", "my-week"] as const;
const TAB_ICONS = ["\ud83d\udccb", "\ud83d\udcdd", "\ud83d\udcc1", "\u23f1\ufe0f", "\ud83d\udcca", "\ud83d\udc65", "\ud83d\udcc5"];
const TAB_KEYS = ["tasks", "notes", "projects", "timeTracking", "dashboard", "team", "myWeek"] as const;

export default function WorkspacePage() {
    const [activeTab, setActiveTab] = useState("todos");
    const t = useTranslations();
    usePageTitle("📋 Workspace");

    const tabs = TAB_IDS.map((id, i) => ({
        id,
        label: `${TAB_ICONS[i]} ${t(`Workspace.tabs.${TAB_KEYS[i]}`)}`,
    }));

    return (
        <TileGuard tileKey="workspace">
        <div className="text-white">
            {/* Tabs */}
            <div className="flex items-center justify-between border-b border-white/5 px-6">
                <div className="flex gap-1 overflow-x-auto scrollbar-none">
                    {tabs.map((tab) => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={`
                                px-5 py-3 text-sm font-medium transition-all relative whitespace-nowrap
                                ${activeTab === tab.id
                                    ? "text-amber-400"
                                    : "text-slate-400 hover:text-white"
                                }
                            `}
                        >
                            {tab.label}
                            {activeTab === tab.id && (
                                <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-amber-500 to-yellow-500 rounded-full" />
                            )}
                        </button>
                    ))}
                </div>
                <LanguageSwitcher />
            </div>

            {/* Content */}
            <div className="p-6">
                {activeTab === "todos" && <TodosPanel />}
                {activeTab === "notes" && <NotesPanel />}
                {activeTab === "projects" && <ProjectsPanel />}
                {activeTab === "time" && <TimeTrackingPanel />}
                {activeTab === "dashboard" && <DashboardPanel />}
                {activeTab === "team" && <TeamPanel />}
                {activeTab === "my-week" && <MyWeekPanel />}
            </div>
        </div>
        </TileGuard>
    );
}
