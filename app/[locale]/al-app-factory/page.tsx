"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Menu, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { TileGuard } from "@/shared/components/tile-guard";
import { LanguageSwitcher } from "@/shared/components/language-switcher";
import { usePageTitle } from "@/shared/components/page-title";
import { Button } from "@/shared/components/ui/button";
import { LandingScreen } from "@/features/al-app-factory/components/landing-screen";
import { RepoPicker } from "@/features/al-app-factory/components/repo-picker";
import { SessionList } from "@/features/al-app-factory/components/session-list";
import type { FactoryRepoSummary } from "@/features/al-app-factory/lib/repo-source";

type Screen =
    | { kind: "landing" }
    | { kind: "picker" }
    | { kind: "loading" }
    | { kind: "error"; message: string };

export default function ChatPage() {
    const t = useTranslations("ALAppFactory");
    const router = useRouter();
    const [sidebarOpen, setSidebarOpen] = useState(true);
    const [screen, setScreen] = useState<Screen>({ kind: "landing" });
    usePageTitle(t("title"));

    async function handleSelectNew() {
        setScreen({ kind: "loading" });
        try {
            const res = await fetch("/api/al-app-factory/sessions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ mode: "new" }),
            });
            const j = await res.json();
            if (!j.success) throw new Error(j.error?.message || "Konnte Session nicht anlegen");
            router.push(`/al-app-factory/sessions/${j.data.id}`);
        } catch (e: any) {
            setScreen({ kind: "error", message: e.message });
        }
    }

    async function handleSelectRepo(repo: FactoryRepoSummary) {
        setScreen({ kind: "loading" });
        try {
            const bpRes = await fetch(
                `/api/al-app-factory/load-blueprint?owner=${encodeURIComponent(repo.owner)}&repo=${encodeURIComponent(repo.name)}`
            );
            const bp = await bpRes.json();
            if (!bp.success) throw new Error(bp.error?.message || bp.error || "Blueprint konnte nicht geladen werden");
            const sessionRes = await fetch("/api/al-app-factory/sessions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    mode: "extend",
                    target_repo: { owner: repo.owner, repo: repo.name },
                    base_blueprint: bp.data,
                }),
            });
            const j = await sessionRes.json();
            if (!j.success) throw new Error(j.error?.message || "Konnte Session nicht anlegen");
            router.push(`/al-app-factory/sessions/${j.data.id}`);
        } catch (e: any) {
            setScreen({ kind: "error", message: e.message });
        }
    }

    return (
        <TileGuard tileKey="al-app-factory">
            <div className="flex min-h-[calc(100vh-3.5rem-2.5rem)] w-full text-gray-100 font-sans">
                <div className={`${sidebarOpen ? "w-64" : "w-0"} bg-slate-900/50 border-r border-white/10 transition-all duration-300 flex flex-col overflow-hidden sticky top-14 h-[calc(100vh-3.5rem-2.5rem)]`}>
                    <div className="p-4 border-b border-white/10 flex items-center gap-3">
                        <span className="font-semibold text-lg tracking-tight">{t("title")}</span>
                    </div>
                    <div className="p-3">
                        <Button
                            variant="outline"
                            onClick={() => setScreen({ kind: "landing" })}
                            className="w-full justify-start gap-2 border-white/10 hover:bg-white/5 text-gray-300"
                        >
                            <Plus className="w-4 h-4" /> {t("sidebar.newSession")}
                        </Button>
                    </div>
                    <div className="flex-1 overflow-hidden">
                        <SessionList />
                    </div>
                </div>

                <div className="flex-1 flex flex-col relative h-full">
                    <div className="h-14 border-b border-white/5 flex items-center px-4 justify-between bg-[#0B1120]/95 backdrop-blur z-30 sticky top-0">
                        <div className="flex items-center gap-4">
                            <Button variant="ghost" size="icon" onClick={() => setSidebarOpen(!sidebarOpen)} className="text-gray-400 hover:text-white">
                                <Menu className="w-5 h-5" />
                            </Button>
                        </div>
                        <div className="flex items-center gap-2">
                            <LanguageSwitcher />
                        </div>
                    </div>

                    <div className="flex-1 flex flex-col">
                        {screen.kind === "landing" && (
                            <LandingScreen
                                onNew={handleSelectNew}
                                onExtend={() => setScreen({ kind: "picker" })}
                            />
                        )}
                        {screen.kind === "picker" && (
                            <RepoPicker
                                onBack={() => setScreen({ kind: "landing" })}
                                onSelect={handleSelectRepo}
                            />
                        )}
                        {screen.kind === "loading" && (
                            <div className="flex h-full items-center justify-center text-white/60 text-sm">{t("landing.loadingSession")}</div>
                        )}
                        {screen.kind === "error" && (
                            <div className="flex flex-col h-full items-center justify-center gap-4">
                                <div className="text-red-300 text-sm">{screen.message}</div>
                                <button onClick={() => setScreen({ kind: "landing" })} className="text-sm text-white/70 underline">{t("landing.backAction")}</button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </TileGuard>
    );
}
