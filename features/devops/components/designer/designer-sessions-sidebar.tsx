"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { DesignerSession } from "@/shared/lib/db/devops-test-designer-client";

export interface DesignerSessionsSidebarProps {
    activeId: string | null;
    onSelect: (id: string) => void;
}

export function DesignerSessionsSidebar({ activeId, onSelect }: DesignerSessionsSidebarProps) {
    const [sessions, setSessions] = useState<DesignerSession[]>([]);

    async function refresh() {
        const r = await fetch("/api/devops/test-designer/sessions").then((r) => r.json());
        setSessions(r.sessions ?? []);
    }
    useEffect(() => { refresh(); }, []);

    async function createNew() {
        const r = await fetch("/api/devops/test-designer/sessions", { method: "POST", body: JSON.stringify({}) }).then((r) => r.json());
        if (r.session) { await refresh(); onSelect(r.session.id); }
    }

    async function remove(id: string) {
        if (!confirm("Session wirklich löschen?")) return;
        await fetch(`/api/devops/test-designer/sessions/${id}`, { method: "DELETE" });
        await refresh();
        if (activeId === id) onSelect("");
    }

    return (
        <div className="flex h-full w-64 flex-col border-r border-[#2d3136] bg-[#0B1120]">
            <button
                onClick={createNew}
                className="flex items-center gap-2 border-b border-[#2d3136] p-3 text-sm text-cyan-300 hover:bg-[#111827]"
            >
                <Plus className="h-4 w-4" /> Neue Session
            </button>
            <div className="flex-1 overflow-y-auto">
                {sessions.map((s) => (
                    <div
                        key={s.id}
                        className={`group flex cursor-pointer items-center justify-between gap-2 border-b border-[#2d3136] px-3 py-2 text-xs ${activeId === s.id ? "bg-cyan-500/10 text-cyan-200" : "text-slate-300 hover:bg-[#111827]"}`}
                        onClick={() => onSelect(s.id)}
                    >
                        <span className="flex-1 truncate">{s.title}</span>
                        <button onClick={(e) => { e.stopPropagation(); remove(s.id); }}
                                className="opacity-0 transition group-hover:opacity-100">
                            <Trash2 className="h-3 w-3 text-rose-400" />
                        </button>
                    </div>
                ))}
                {sessions.length === 0 && (
                    <div className="p-4 text-xs text-slate-500">Noch keine Sessions. Klicke oben „Neue Session".</div>
                )}
            </div>
        </div>
    );
}
