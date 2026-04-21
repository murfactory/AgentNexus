"use client";

import { useEffect } from "react";
import { Plus, Search, Trash2, Pencil, Loader2, Share2, Users } from "lucide-react";
import { useDiagramStore } from "../lib/store";
import type { DiagramType } from "../lib/types";

const TYPE_COLOR: Record<DiagramType, string> = {
    flowchart: "bg-cyan-500/20 text-cyan-300",
    sequence: "bg-blue-500/20 text-blue-300",
    class: "bg-purple-500/20 text-purple-300",
    state: "bg-pink-500/20 text-pink-300",
    er: "bg-emerald-500/20 text-emerald-300",
    gantt: "bg-amber-500/20 text-amber-300",
    pie: "bg-rose-500/20 text-rose-300",
    journey: "bg-orange-500/20 text-orange-300",
    mindmap: "bg-lime-500/20 text-lime-300",
    other: "bg-slate-500/20 text-slate-300",
};

function relativeTime(iso: string): string {
    const then = new Date(iso).getTime();
    const now = Date.now();
    const s = Math.max(1, Math.floor((now - then) / 1000));
    if (s < 60) return `vor ${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `vor ${m}min`;
    const h = Math.floor(m / 60);
    if (h < 24) return `vor ${h}h`;
    const d = Math.floor(h / 24);
    return `vor ${d}d`;
}

export function SessionsSidebar() {
    const sessions = useDiagramStore((s) => s.sessions);
    const activeId = useDiagramStore((s) => s.activeSessionId);
    const isLoading = useDiagramStore((s) => s.isLoadingSessions);
    const query = useDiagramStore((s) => s.sidebarQuery);
    const currentUserId = useDiagramStore((s) => s.currentUserId);
    const setSessions = useDiagramStore((s) => s.setSessions);
    const setActive = useDiagramStore((s) => s.setActiveSession);
    const upsertSession = useDiagramStore((s) => s.upsertSession);
    const removeSession = useDiagramStore((s) => s.removeSession);
    const setIsLoading = useDiagramStore((s) => s.setIsLoadingSessions);
    const setQuery = useDiagramStore((s) => s.setSidebarQuery);
    const setCurrentUserId = useDiagramStore((s) => s.setCurrentUserId);

    useEffect(() => {
        setIsLoading(true);
        fetch("/api/diagram-generator/sessions")
            .then((r) => r.json())
            .then((data) => {
                setSessions(data.sessions ?? []);
                if (typeof data.currentUserId === "number") setCurrentUserId(data.currentUserId);
            })
            .finally(() => setIsLoading(false));
    }, [setSessions, setIsLoading, setCurrentUserId]);

    const filtered = query
        ? sessions.filter((s) => s.title.toLowerCase().includes(query.toLowerCase()))
        : sessions;

    async function onCreate() {
        const res = await fetch("/api/diagram-generator/sessions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title: "Neues Diagramm" }),
        });
        const data = await res.json();
        if (data.session) {
            upsertSession(data.session);
            setActive(data.session.id);
        }
    }

    async function onDelete(id: string) {
        if (!confirm("Session wirklich löschen?")) return;
        const res = await fetch(`/api/diagram-generator/sessions/${id}`, { method: "DELETE" });
        if (res.ok) removeSession(id);
    }

    async function onRename(id: string, currentTitle: string) {
        const next = prompt("Neuer Titel:", currentTitle);
        if (!next || next.trim() === currentTitle) return;
        const res = await fetch(`/api/diagram-generator/sessions/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title: next.trim() }),
        });
        const data = await res.json();
        if (data.session) upsertSession(data.session);
    }

    return (
        <aside className="flex h-full w-full flex-col border-r border-[#2d3136] bg-[#0F1629]">
            <div className="sticky top-0 space-y-2 border-b border-[#2d3136] bg-[#0F1629] p-3">
                <div className="relative">
                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-500" />
                    <input
                        type="text"
                        placeholder="Sessions durchsuchen..."
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        className="w-full rounded-md border border-[#2d3136] bg-[#0B1120] py-2 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                </div>
                <button
                    onClick={onCreate}
                    className="flex w-full items-center justify-center gap-2 rounded-md bg-cyan-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-cyan-500"
                >
                    <Plus className="h-4 w-4" />
                    Neue Session
                </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2">
                {isLoading ? (
                    <div className="flex items-center gap-2 p-4 text-sm text-slate-400">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Lade Sessions...
                    </div>
                ) : filtered.length === 0 ? (
                    <div className="p-4 text-sm text-slate-500">
                        {query ? "Keine Treffer." : "Noch keine Sessions. Klick \"Neue Session\"."}
                    </div>
                ) : (
                    filtered.map((s) => {
                        const isActive = s.id === activeId;
                        const isOwner = currentUserId != null && s.user_id === currentUserId;
                        const sharedFromOthers = !isOwner && s.is_public;
                        return (
                            <div
                                key={s.id}
                                onClick={() => setActive(s.id)}
                                className={`group mb-1 cursor-pointer rounded-md border px-3 py-2 text-sm transition ${
                                    isActive
                                        ? "border-cyan-500 bg-cyan-500/10"
                                        : "border-transparent hover:border-[#2d3136] hover:bg-[#111827]"
                                }`}
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0 flex-1">
                                        <div className="truncate font-medium text-white">{s.title}</div>
                                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                                            <span className={`rounded px-1.5 py-0.5 ${TYPE_COLOR[s.diagram_type]}`}>
                                                {s.diagram_type}
                                            </span>
                                            <span className="text-slate-500">{relativeTime(s.updated_at)}</span>
                                            {sharedFromOthers && (
                                                <span className="inline-flex items-center gap-1 rounded bg-violet-500/20 px-1.5 py-0.5 text-violet-200" title="Geteilt von anderen Usern — read-only">
                                                    <Users className="h-3 w-3" />
                                                    geteilt
                                                </span>
                                            )}
                                            {isOwner && s.is_public && (
                                                <span className="inline-flex items-center gap-1 rounded bg-cyan-500/20 px-1.5 py-0.5 text-cyan-200" title="Für alle sichtbar">
                                                    <Share2 className="h-3 w-3" />
                                                    public
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    {isOwner && (
                                        <div className="hidden gap-1 group-hover:flex">
                                            <button
                                                onClick={(e) => { e.stopPropagation(); onRename(s.id, s.title); }}
                                                className="rounded p-1 text-slate-400 hover:bg-slate-700 hover:text-white"
                                                title="Umbenennen"
                                            >
                                                <Pencil className="h-3.5 w-3.5" />
                                            </button>
                                            <button
                                                onClick={(e) => { e.stopPropagation(); onDelete(s.id); }}
                                                className="rounded p-1 text-slate-400 hover:bg-red-900/50 hover:text-red-300"
                                                title="Löschen"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })
                )}
            </div>
        </aside>
    );
}
