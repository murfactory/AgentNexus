"use client";

import { useState } from "react";
import Link from "next/link";
import { Settings, ArrowLeft } from "lucide-react";
import { TodosPanel } from "@/features/workspace/components/todos-panel";
import { NotesPanel } from "@/features/workspace/components/notes-panel";
import { ProjectsPanel } from "@/features/workspace/components/projects-panel";
import { TimeTrackingPanel } from "@/features/workspace/components/time-tracking-panel";
import { DashboardPanel } from "@/features/workspace/components/dashboard-panel";
import { TeamPanel } from "@/features/workspace/components/team-panel";
import { TileGuard } from "@/shared/components/tile-guard";

const tabs = [
    { id: "todos", label: "📋 Aufgaben" },
    { id: "notes", label: "📝 Notizen" },
    { id: "projects", label: "📁 Projekte" },
    { id: "time", label: "⏱️ Zeiterfassung" },
    { id: "dashboard", label: "📊 Dashboard" },
    { id: "team", label: "👥 Team & Kapazität" },
];

export default function WorkspacePage() {
    const [activeTab, setActiveTab] = useState("todos");

    return (
        <TileGuard tileKey="workspace">
        <div className="min-h-screen bg-[#0B1120] text-white">
            {/* Top Bar */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/5">
                <Link
                    href="/"
                    className="flex items-center gap-2 text-sm text-slate-400 hover:text-white transition-colors"
                >
                    <ArrowLeft className="h-4 w-4" />
                    Back to Home
                </Link>
                <h1 className="text-lg font-bold tracking-tight">
                    <span className="text-amber-400">📋</span> Workspace
                </h1>
                <Link
                    href="/settings"
                    className="flex items-center gap-2 text-sm text-slate-400 hover:text-white transition-colors"
                >
                    <Settings className="h-4 w-4" />
                    Configure System
                </Link>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-white/5 px-6 gap-1 overflow-x-auto scrollbar-none">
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

            {/* Content */}
            <div className="p-6 max-w-7xl mx-auto">
                {activeTab === "todos" && <TodosPanel />}
                {activeTab === "notes" && <NotesPanel />}
                {activeTab === "projects" && <ProjectsPanel />}
                {activeTab === "time" && <TimeTrackingPanel />}
                {activeTab === "dashboard" && <DashboardPanel />}
                {activeTab === "team" && <TeamPanel />}
            </div>
        </div>
        </TileGuard>
    );
}
