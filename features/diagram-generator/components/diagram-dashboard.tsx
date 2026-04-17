"use client";

import { useEffect } from "react";
import { Link } from "@/i18n/navigation";
import { ArrowLeft } from "lucide-react";
import { SessionsSidebar } from "./sessions-sidebar";
import { useDiagramStore } from "../lib/store";

export function DiagramDashboard() {
    const activeId = useDiagramStore((s) => s.activeSessionId);
    const setMessages = useDiagramStore((s) => s.setMessages);
    const setCurrentCode = useDiagramStore((s) => s.setCurrentCode);
    const setDiagramType = useDiagramStore((s) => s.setDiagramType);
    const setModel = useDiagramStore((s) => s.setModel);
    const resetCanvas = useDiagramStore((s) => s.resetCanvas);

    // Whenever active session changes: load its session + messages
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
                setModel(sessRes.session.model ?? "azure-openai");
            }
            setMessages(msgsRes.messages ?? []);
            resetCanvas();
        })();
        return () => { cancelled = true; };
    }, [activeId, setMessages, setCurrentCode, setDiagramType, setModel, resetCanvas]);

    return (
        <div className="flex h-screen flex-col bg-[#0B1120] text-white">
            <header className="flex items-center gap-4 border-b border-[#2d3136] px-6 py-3">
                <Link href="/" className="flex items-center gap-2 text-slate-400 hover:text-white">
                    <ArrowLeft className="h-4 w-4" />
                    <span>Zurück</span>
                </Link>
                <h1 className="text-lg font-semibold">Diagram Generator</h1>
            </header>

            <div className="flex min-h-0 flex-1">
                <div className="w-[280px] flex-shrink-0">
                    <SessionsSidebar />
                </div>
                <div className="flex min-w-0 flex-[2] flex-col border-r border-[#2d3136] bg-[#0F1629]">
                    <div className="p-6 text-slate-400">
                        {activeId ? "Chat-Panel kommt in Milestone 5." : "Wähle oder erstelle eine Session."}
                    </div>
                </div>
                <div className="flex min-w-0 flex-[3] flex-col bg-[#0B1120]">
                    <div className="p-6 text-slate-400">
                        {activeId ? "Canvas kommt in Milestone 6." : "Hier erscheint dein Diagramm."}
                    </div>
                </div>
            </div>
        </div>
    );
}
