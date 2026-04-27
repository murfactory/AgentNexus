"use client";

import { useEffect, useState } from "react";
import { Menu, MessagesSquare, Image as ImageIcon } from "lucide-react";
import { SessionsSidebar } from "./sessions-sidebar";
import { ChatPanel } from "./chat-panel";
import { CanvasPanel } from "./canvas-panel";
import { useDiagramStore } from "../lib/store";
import { CLIENT_DEFAULT_MODEL, LEGACY_MODEL_ID } from "@/shared/config/models";

export function DiagramDashboard() {
    const activeId = useDiagramStore((s) => s.activeSessionId);
    const setActiveSession = useDiagramStore((s) => s.setActiveSession);
    const setMessages = useDiagramStore((s) => s.setMessages);
    const setCurrentCode = useDiagramStore((s) => s.setCurrentCode);
    const setDiagramType = useDiagramStore((s) => s.setDiagramType);
    const setModel = useDiagramStore((s) => s.setModel);
    const resetCanvas = useDiagramStore((s) => s.resetCanvas);

    const [drawerOpen, setDrawerOpen] = useState(false);
    const [mobileTab, setMobileTab] = useState<"chat" | "canvas">("chat");

    // Deep-link: ?session=<uuid> opens that session on mount (used by the
    // "Link kopieren"-share button).
    useEffect(() => {
        if (typeof window === "undefined") return;
        const params = new URLSearchParams(window.location.search);
        const sessionParam = params.get("session");
        if (sessionParam) {
            setActiveSession(sessionParam);
            // Clean the URL so a refresh doesn't reset the state
            const url = new URL(window.location.href);
            url.searchParams.delete("session");
            window.history.replaceState({}, "", url.toString());
        }
    }, [setActiveSession]);

    useEffect(() => {
        if (!activeId) {
            setMessages([]);
            setCurrentCode("");
            setDiagramType("other");
            resetCanvas();
            return;
        }
        let cancelled = false;
        (async () => {
            const [sessRes, msgsRes] = await Promise.all([
                fetch(`/api/diagram-generator/sessions/${activeId}`).then((r) => r.json()),
                fetch(`/api/diagram-generator/sessions/${activeId}/messages`).then((r) => r.json()),
            ]);
            if (cancelled) return;
            if (sessRes.session) {
                setCurrentCode(sessRes.session.current_code ?? "");
                setDiagramType(sessRes.session.diagram_type ?? "other");
                // Old DB rows still carry the legacy "azure-openai" string,
                // which no longer maps to a real Foundry deployment. Fall back
                // to the current default so the chat selector reflects what
                // the server will actually use.
                const stored = sessRes.session.model;
                setModel(stored && stored !== LEGACY_MODEL_ID ? stored : CLIENT_DEFAULT_MODEL);
            }
            setMessages(msgsRes.messages ?? []);
            resetCanvas();
            // Auto-close drawer on session switch
            setDrawerOpen(false);
        })();
        return () => { cancelled = true; };
    }, [activeId, setMessages, setCurrentCode, setDiagramType, setModel, resetCanvas]);

    return (
        <div className="flex h-[calc(100vh-3.5rem-2.5rem)] flex-col bg-[#0B1120] text-white">
            <header className="flex items-center gap-4 border-b border-[#2d3136] px-4 py-3 md:px-6">
                <button
                    onClick={() => setDrawerOpen(true)}
                    className="rounded p-1 text-slate-400 hover:bg-[#111827] hover:text-white md:hidden"
                    title="Sessions"
                >
                    <Menu className="h-5 w-5" />
                </button>
                <h1 className="text-lg font-semibold">Diagram Generator</h1>
                <div className="ml-auto flex gap-1 md:hidden">
                    <button
                        onClick={() => setMobileTab("chat")}
                        className={`flex items-center gap-1 rounded px-2 py-1 text-xs ${mobileTab === "chat" ? "bg-cyan-500/20 text-cyan-200" : "text-slate-400"}`}
                    ><MessagesSquare className="h-3.5 w-3.5" />Chat</button>
                    <button
                        onClick={() => setMobileTab("canvas")}
                        className={`flex items-center gap-1 rounded px-2 py-1 text-xs ${mobileTab === "canvas" ? "bg-cyan-500/20 text-cyan-200" : "text-slate-400"}`}
                    ><ImageIcon className="h-3.5 w-3.5" />Canvas</button>
                </div>
            </header>

            <div className="flex min-h-0 flex-1">
                {/* Desktop sidebar */}
                <div className="hidden w-[280px] flex-shrink-0 md:block">
                    <SessionsSidebar />
                </div>

                {/* Mobile drawer */}
                {drawerOpen && (
                    <div className="fixed inset-0 z-40 md:hidden">
                        <div className="absolute inset-0 bg-black/50" onClick={() => setDrawerOpen(false)} />
                        <div className="absolute left-0 top-0 h-full w-[280px] bg-[#0F1629]">
                            <SessionsSidebar />
                        </div>
                    </div>
                )}

                <div className={`min-w-0 flex-[2] flex-col border-r border-[#2d3136] bg-[#0F1629] md:flex ${mobileTab === "chat" ? "flex" : "hidden"}`}>
                    <ChatPanel />
                </div>
                <div className={`min-w-0 flex-[3] flex-col bg-[#0B1120] md:flex ${mobileTab === "canvas" ? "flex" : "hidden"}`}>
                    <CanvasPanel />
                </div>
            </div>
        </div>
    );
}
