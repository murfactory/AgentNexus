// features/al-app-factory/components/session-workspace.tsx
"use client";

import { useState } from "react";
import { Menu, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Button } from "@/shared/components/ui/button";
import { LanguageSwitcher } from "@/shared/components/language-switcher";
import { usePageTitle } from "@/shared/components/page-title";
import { SessionList } from "./session-list";
import { ChatInterface } from "./chat-interface";
import type { SessionRow, MessageRow } from "@/features/al-app-factory/lib/session-types";

interface Props {
    sessionId: string;
    initialSession: SessionRow;
    initialMessages: MessageRow[];
    isOwner: boolean;
}

export function SessionWorkspace({ sessionId, initialSession, initialMessages, isOwner }: Props) {
    const t = useTranslations("ALAppFactory");
    const router = useRouter();
    const [sidebarOpen, setSidebarOpen] = useState(true);
    usePageTitle(t("title"));

    return (
        <div className="flex min-h-[calc(100vh-3.5rem-2.5rem)] w-full text-gray-100 font-sans">
            <div className={`${sidebarOpen ? "w-64" : "w-0"} bg-slate-900/50 border-r border-white/10 transition-all duration-300 flex flex-col overflow-hidden sticky top-14 h-[calc(100vh-3.5rem-2.5rem)]`}>
                <div className="p-4 border-b border-white/10 flex items-center gap-3">
                    <span className="font-semibold text-lg tracking-tight">{t("title")}</span>
                </div>
                <div className="p-3">
                    <Button
                        variant="outline"
                        onClick={() => router.push("/al-app-factory")}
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
                    <ChatInterface
                        sessionId={sessionId}
                        initialSession={initialSession}
                        initialMessages={initialMessages}
                        isOwner={isOwner}
                    />
                </div>
            </div>
        </div>
    );
}
