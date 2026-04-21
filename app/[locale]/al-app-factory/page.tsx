"use client";

import { useState } from "react";
import { ChatInterface } from "@/features/al-app-factory/components/chat-interface";
import { LandingScreen } from "@/features/al-app-factory/components/landing-screen";
import { RepoPicker } from "@/features/al-app-factory/components/repo-picker";
import { Button } from "@/shared/components/ui/button";
import { Plus, MessageSquare, Menu, Settings, ArrowLeft } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { TileGuard } from "@/shared/components/tile-guard";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "@/shared/components/language-switcher";
import type { FactoryRepoSummary } from "@/features/al-app-factory/lib/repo-source";
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

type Screen =
    | { kind: "landing" }
    | { kind: "picker" }
    | { kind: "new" }
    | { kind: "extend-loading"; repo: FactoryRepoSummary }
    | { kind: "extend-error"; repo: FactoryRepoSummary; error: string }
    | { kind: "extend"; repo: FactoryRepoSummary; blueprint: ProposalBlueprint };

export default function ChatPage() {
    const [sidebarOpen, setSidebarOpen] = useState(true);
    const [projectTitle, setProjectTitle] = useState("");
    const [screen, setScreen] = useState<Screen>({ kind: "landing" });
    const t = useTranslations();

    async function handleSelectRepo(repo: FactoryRepoSummary) {
        setScreen({ kind: "extend-loading", repo });
        try {
            const res = await fetch(
                `/api/al-app-factory/load-blueprint?owner=${encodeURIComponent(repo.owner)}&repo=${encodeURIComponent(repo.name)}`
            );
            const j = await res.json();
            if (!j.success) throw new Error(j.error || "Blueprint konnte nicht geladen werden");
            setScreen({ kind: "extend", repo, blueprint: j.data as ProposalBlueprint });
        } catch (e: any) {
            setScreen({ kind: "extend-error", repo, error: e.message });
        }
    }

    const renderBody = () => {
        if (screen.kind === "landing") {
            return (
                <LandingScreen
                    onNew={() => setScreen({ kind: "new" })}
                    onExtend={() => setScreen({ kind: "picker" })}
                />
            );
        }

        if (screen.kind === "picker") {
            return (
                <RepoPicker
                    onBack={() => setScreen({ kind: "landing" })}
                    onSelect={handleSelectRepo}
                />
            );
        }

        if (screen.kind === "extend-loading") {
            return (
                <div className="flex h-full items-center justify-center">
                    <div className="text-white/60 text-sm">
                        Lade <span className="font-medium text-white">{screen.repo.appName || screen.repo.name}</span>…
                    </div>
                </div>
            );
        }

        if (screen.kind === "extend-error") {
            return (
                <div className="flex flex-col h-full items-center justify-center gap-4">
                    <div className="text-red-300 text-sm">{screen.error}</div>
                    <button
                        onClick={() => setScreen({ kind: "picker" })}
                        className="text-sm text-white/70 underline"
                    >
                        Zurück zur Auswahl
                    </button>
                </div>
            );
        }

        if (screen.kind === "new") {
            return (
                <ChatInterface
                    mode="new"
                    onBack={() => setScreen({ kind: "landing" })}
                />
            );
        }

        // extend
        return (
            <ChatInterface
                mode="extend"
                targetRepo={{ owner: screen.repo.owner, repo: screen.repo.name }}
                initialBlueprint={screen.blueprint}
                onBack={() => setScreen({ kind: "landing" })}
            />
        );
    };

    return (
        <TileGuard tileKey="al-app-factory">
        <div className="flex min-h-screen w-full bg-[#0B1120] text-gray-100 font-sans">
            {/* Sidebar - Collapsible */}
            <div
                className={`${sidebarOpen ? 'w-64' : 'w-0'} bg-slate-900/50 border-r border-white/10 transition-all duration-300 flex flex-col overflow-hidden sticky top-14 h-[calc(100vh-3.5rem)]`}
            >
                <div className="p-4 border-b border-white/10 flex items-center gap-3">
                    <Link href="/">
                        <Button variant="ghost" size="icon" className="-ml-2 text-slate-400 hover:text-white" title={t("Common.BackToHome")}>
                            <ArrowLeft className="w-5 h-5" />
                        </Button>
                    </Link>
                    <span className="font-semibold text-lg tracking-tight">{t("ALAppFactory.title")}</span>
                </div>

                <div className="p-3">
                    <Button variant="outline" className="w-full justify-start gap-2 border-white/10 hover:bg-white/5 text-gray-300">
                        <Plus className="w-4 h-4" />
                        {t("ALAppFactory.newChat")}
                    </Button>
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                    <div className="text-xs font-medium text-gray-500 px-2 mb-2 uppercase tracking-wider">{t("ALAppFactory.recent")}</div>
                    <Button variant="ghost" className="w-full justify-start gap-2 text-gray-400 hover:text-white hover:bg-white/5 truncate">
                        <MessageSquare className="w-4 h-4" />
                        <span>Article Color Extension</span>
                    </Button>
                    <Button variant="ghost" className="w-full justify-start gap-2 text-gray-400 hover:text-white hover:bg-white/5 truncate">
                        <MessageSquare className="w-4 h-4" />
                        <span>Warehouse Mgt.</span>
                    </Button>
                </div>
            </div>

            {/* Main Content */}
            <div className="flex-1 flex flex-col relative h-full">
                {/* Top Navigation / Mobile Toggle */}
                <div className="h-14 border-b border-white/5 flex items-center px-4 justify-between bg-[#0B1120]/95 backdrop-blur z-30 sticky top-0">
                    <div className="flex items-center gap-4">
                        <Button variant="ghost" size="icon" onClick={() => setSidebarOpen(!sidebarOpen)} className="text-gray-400 hover:text-white">
                            <Menu className="w-5 h-5" />
                        </Button>
                        <div className="flex items-center gap-2">
                            <span className="text-gray-400 text-sm">{t("ALAppFactory.project")}:</span>
                            <input
                                type="text"
                                value={projectTitle}
                                onChange={(e) => setProjectTitle(e.target.value)}
                                placeholder={t("ALAppFactory.untitledApp")}
                                className="bg-transparent text-cyan-400 font-medium focus:outline-none focus:ring-1 focus:ring-cyan-500/50 rounded px-2 py-0.5 w-48 hover:bg-white/5 transition-colors"
                            />
                        </div>
                    </div>

                    {/* Top Right Configure Button */}
                    <div className="flex items-center gap-2">
                        <LanguageSwitcher />
                        <Link href="/settings">
                            <button className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900/50 border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800 hover:border-slate-500 transition-all text-xs font-medium backdrop-blur-sm">
                                <Settings className="w-3.5 h-3.5" />
                                <span>{t("Common.ConfigureSystem")}</span>
                            </button>
                        </Link>
                    </div>
                </div>

                {/* Body - state-machine driven */}
                <div className="flex-1 flex flex-col">
                    {renderBody()}
                </div>
            </div>
        </div>
        </TileGuard>
    );
}
