"use client";

import { useEffect, useMemo, useState } from "react";
import {
    Plus, Search, Trash2, Pencil, Loader2, Users, FolderPlus, Folder, FolderOpen,
    ChevronRight, ChevronDown, MoreVertical, FolderInput, Lock,
} from "lucide-react";
import { useDiagramStore } from "../lib/store";
import type { DiagramType, DiagramSession, DiagramFolder } from "../lib/types";
import { FolderMembersDialog } from "./folder-members-dialog";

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
    const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (s < 60) return `vor ${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `vor ${m}min`;
    const h = Math.floor(m / 60);
    if (h < 24) return `vor ${h}h`;
    return `vor ${Math.floor(h / 24)}d`;
}

export function SessionsSidebar() {
    const sessions = useDiagramStore((s) => s.sessions);
    const folders = useDiagramStore((s) => s.folders);
    const activeId = useDiagramStore((s) => s.activeSessionId);
    const isLoading = useDiagramStore((s) => s.isLoadingSessions);
    const query = useDiagramStore((s) => s.sidebarQuery);
    const currentUserId = useDiagramStore((s) => s.currentUserId);
    const setSessions = useDiagramStore((s) => s.setSessions);
    const setFolders = useDiagramStore((s) => s.setFolders);
    const setActive = useDiagramStore((s) => s.setActiveSession);
    const upsertSession = useDiagramStore((s) => s.upsertSession);
    const removeSession = useDiagramStore((s) => s.removeSession);
    const upsertFolder = useDiagramStore((s) => s.upsertFolder);
    const removeFolder = useDiagramStore((s) => s.removeFolder);
    const setIsLoading = useDiagramStore((s) => s.setIsLoadingSessions);
    const setQuery = useDiagramStore((s) => s.setSidebarQuery);
    const setCurrentUserId = useDiagramStore((s) => s.setCurrentUserId);

    const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());
    const [membersDialogFolder, setMembersDialogFolder] = useState<DiagramFolder | null>(null);
    const [folderMenuOpen, setFolderMenuOpen] = useState<string | null>(null);
    const [sessionMenuOpen, setSessionMenuOpen] = useState<string | null>(null);
    const [moveDialogSession, setMoveDialogSession] = useState<DiagramSession | null>(null);
    // null = "Privat", string = folder id, undefined = no hover
    const [dropTarget, setDropTarget] = useState<string | null | undefined>(undefined);

    useEffect(() => {
        setIsLoading(true);
        fetch("/api/diagram-generator/sessions")
            .then((r) => r.json())
            .then((data) => {
                setSessions(data.sessions ?? []);
                setFolders(data.folders ?? []);
                if (typeof data.currentUserId === "number") setCurrentUserId(data.currentUserId);
            })
            .finally(() => setIsLoading(false));
    }, [setSessions, setFolders, setIsLoading, setCurrentUserId]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return sessions;
        return sessions.filter((s) => s.title.toLowerCase().includes(q));
    }, [sessions, query]);

    const { unfiledOwn, sessionsByFolder } = useMemo(() => {
        const byFolder = new Map<string, DiagramSession[]>();
        const unfiled: DiagramSession[] = [];
        for (const s of filtered) {
            if (s.folder_id) {
                const arr = byFolder.get(s.folder_id) ?? [];
                arr.push(s);
                byFolder.set(s.folder_id, arr);
            } else if (currentUserId != null && s.user_id === currentUserId) {
                unfiled.push(s);
            }
        }
        return { unfiledOwn: unfiled, sessionsByFolder: byFolder };
    }, [filtered, currentUserId]);

    async function onCreateSession(folderId: string | null = null) {
        const res = await fetch("/api/diagram-generator/sessions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title: "Neues Diagramm" }),
        });
        const data = await res.json();
        if (!data.session) return;
        if (folderId) {
            // Move into folder
            const patchRes = await fetch(`/api/diagram-generator/sessions/${data.session.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ folder_id: folderId }),
            });
            const patchData = await patchRes.json();
            upsertSession(patchData.session ?? data.session);
            setActive((patchData.session ?? data.session).id);
        } else {
            upsertSession(data.session);
            setActive(data.session.id);
        }
    }

    async function onCreateFolder() {
        const name = prompt("Name des neuen Ordners (z.B. 'Business Central Einkaufsprozesse'):");
        if (!name || !name.trim()) return;
        const res = await fetch("/api/diagram-generator/folders", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: name.trim() }),
        });
        const data = await res.json();
        if (data.folder) upsertFolder(data.folder);
    }

    async function onRenameFolder(f: DiagramFolder) {
        const next = prompt("Neuer Name:", f.name);
        if (!next || next.trim() === f.name) return;
        const res = await fetch(`/api/diagram-generator/folders/${f.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: next.trim() }),
        });
        const data = await res.json();
        if (data.folder) upsertFolder(data.folder);
    }

    async function onDeleteFolder(f: DiagramFolder) {
        if (!confirm(`Ordner "${f.name}" löschen? Enthaltene Diagramme werden privat gestellt (nicht gelöscht).`)) return;
        const res = await fetch(`/api/diagram-generator/folders/${f.id}`, { method: "DELETE" });
        if (res.ok) removeFolder(f.id);
    }

    async function onDeleteSession(s: DiagramSession) {
        if (!confirm("Session wirklich löschen?")) return;
        const res = await fetch(`/api/diagram-generator/sessions/${s.id}`, { method: "DELETE" });
        if (res.ok) removeSession(s.id);
    }

    async function onRenameSession(s: DiagramSession) {
        const next = prompt("Neuer Titel:", s.title);
        if (!next || next.trim() === s.title) return;
        const res = await fetch(`/api/diagram-generator/sessions/${s.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title: next.trim() }),
        });
        const data = await res.json();
        if (data.session) upsertSession(data.session);
    }

    function toggleFolder(id: string) {
        setCollapsedFolders((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    }

    async function moveSessionToFolder(sessionId: string, folderId: string | null) {
        const s = sessions.find((x) => x.id === sessionId);
        if (!s) return;
        // skip no-op
        if ((s.folder_id ?? null) === (folderId ?? null)) return;
        // must own the session
        if (currentUserId == null || s.user_id !== currentUserId) return;
        const res = await fetch(`/api/diagram-generator/sessions/${sessionId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ folder_id: folderId }),
        });
        const data = await res.json();
        if (data.session) upsertSession(data.session);
    }

    function onDragStart(e: React.DragEvent, s: DiagramSession) {
        // only own sessions are draggable — others fail the PATCH anyway
        if (currentUserId == null || s.user_id !== currentUserId) {
            e.preventDefault();
            return;
        }
        e.dataTransfer.setData("text/plain", s.id);
        e.dataTransfer.effectAllowed = "move";
    }

    function onFolderDragOver(e: React.DragEvent, folderId: string | null) {
        if (e.dataTransfer.types.includes("text/plain")) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            setDropTarget(folderId);
        }
    }

    function onFolderDragLeave(folderId: string | null) {
        setDropTarget((prev) => (prev === folderId ? undefined : prev));
    }

    function onFolderDrop(e: React.DragEvent, folderId: string | null) {
        e.preventDefault();
        const sessionId = e.dataTransfer.getData("text/plain");
        setDropTarget(undefined);
        if (sessionId) moveSessionToFolder(sessionId, folderId);
    }

    function renderSession(s: DiagramSession) {
        const isActive = s.id === activeId;
        const isSessionOwner = currentUserId != null && s.user_id === currentUserId;
        const isMenuOpen = sessionMenuOpen === s.id;
        return (
            <div
                key={s.id}
                draggable={isSessionOwner}
                onDragStart={(e) => onDragStart(e, s)}
                onClick={() => setActive(s.id)}
                className={`group mb-1 rounded-md border px-3 py-2 text-sm transition ${isSessionOwner ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"} ${
                    isActive
                        ? "border-cyan-500 bg-cyan-500/10"
                        : "border-transparent hover:border-[#2d3136] hover:bg-[#111827]"
                }`}
            >
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 truncate font-medium text-white">
                            {!isSessionOwner && <Lock className="h-3 w-3 flex-shrink-0 text-violet-400" />}
                            <span className="truncate">{s.title}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                            <span className={`rounded px-1.5 py-0.5 ${TYPE_COLOR[s.diagram_type]}`}>{s.diagram_type}</span>
                            <span className="text-slate-500">{relativeTime(s.updated_at)}</span>
                        </div>
                    </div>
                    {isSessionOwner && (
                        <div className="relative flex-shrink-0">
                            <button
                                onClick={(e) => { e.stopPropagation(); setSessionMenuOpen(isMenuOpen ? null : s.id); }}
                                className="rounded p-1 text-slate-400 opacity-0 hover:bg-slate-700 hover:text-white group-hover:opacity-100"
                                title="Mehr"
                            >
                                <MoreVertical className="h-3.5 w-3.5" />
                            </button>
                            {isMenuOpen && (
                                <div
                                    onClick={(e) => e.stopPropagation()}
                                    className="absolute right-0 top-full z-30 mt-1 w-48 rounded-md border border-[#2d3136] bg-[#0F1629] p-1 text-xs shadow-lg"
                                >
                                    <button onClick={() => { setSessionMenuOpen(null); onRenameSession(s); }} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-slate-300 hover:bg-[#111827] hover:text-white">
                                        <Pencil className="h-3 w-3" /> Umbenennen
                                    </button>
                                    <button onClick={() => { setSessionMenuOpen(null); setMoveDialogSession(s); }} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-slate-300 hover:bg-[#111827] hover:text-white">
                                        <FolderInput className="h-3 w-3" /> In Ordner verschieben
                                    </button>
                                    <button onClick={() => { setSessionMenuOpen(null); onDeleteSession(s); }} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-red-300 hover:bg-red-900/50">
                                        <Trash2 className="h-3 w-3" /> Löschen
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        );
    }

    return (
        <aside className="flex h-full w-full flex-col border-r border-[#2d3136] bg-[#0F1629]">
            <div className="sticky top-0 space-y-2 border-b border-[#2d3136] bg-[#0F1629] p-3">
                <div className="relative">
                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-500" />
                    <input
                        type="text"
                        placeholder="Diagramme durchsuchen..."
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        className="w-full rounded-md border border-[#2d3136] bg-[#0B1120] py-2 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                </div>
                <div className="flex gap-2">
                    <button
                        onClick={() => onCreateSession(null)}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-cyan-600 px-3 py-2 text-sm font-medium text-white hover:bg-cyan-500"
                    >
                        <Plus className="h-4 w-4" /> Session
                    </button>
                    <button
                        onClick={onCreateFolder}
                        className="flex items-center justify-center gap-1.5 rounded-md border border-[#2d3136] bg-[#111827] px-3 py-2 text-sm text-slate-300 hover:border-cyan-500 hover:text-white"
                        title="Neuer Ordner"
                    >
                        <FolderPlus className="h-4 w-4" />
                    </button>
                </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2">
                {isLoading ? (
                    <div className="flex items-center gap-2 p-4 text-sm text-slate-400">
                        <Loader2 className="h-4 w-4 animate-spin" /> Lade…
                    </div>
                ) : (
                    <>
                        {/* Folders */}
                        {folders.map((f) => {
                            const isCollapsed = collapsedFolders.has(f.id);
                            const list = sessionsByFolder.get(f.id) ?? [];
                            const isMenuOpen = folderMenuOpen === f.id;
                            const isDropTarget = dropTarget === f.id;
                            return (
                                <div
                                    key={f.id}
                                    className={`mb-2 rounded-md transition ${
                                        isDropTarget ? "bg-cyan-500/10 ring-2 ring-cyan-500/60 ring-inset" : ""
                                    }`}
                                    onDragOver={(e) => onFolderDragOver(e, f.id)}
                                    onDragLeave={() => onFolderDragLeave(f.id)}
                                    onDrop={(e) => onFolderDrop(e, f.id)}
                                >
                                    <div className="group flex items-center gap-1 rounded-md px-2 py-1.5 text-sm hover:bg-[#111827]">
                                        <button onClick={() => toggleFolder(f.id)} className="text-slate-400 hover:text-white">
                                            {isCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                        </button>
                                        {isCollapsed ? <Folder className="h-4 w-4 text-amber-400" /> : <FolderOpen className="h-4 w-4 text-amber-400" />}
                                        <button onClick={() => toggleFolder(f.id)} className="flex-1 truncate text-left font-medium text-white">
                                            {f.name}
                                        </button>
                                        <span className="text-xs text-slate-500">{list.length}</span>
                                        {f.member_count > 0 && (
                                            <span className="inline-flex items-center gap-0.5 rounded bg-violet-500/20 px-1 py-0.5 text-[10px] text-violet-200" title={`${f.member_count} Mitglied(er)`}>
                                                <Users className="h-2.5 w-2.5" /> {f.member_count}
                                            </span>
                                        )}
                                        <div className="relative">
                                            <button
                                                onClick={() => setFolderMenuOpen(isMenuOpen ? null : f.id)}
                                                className="rounded p-1 text-slate-400 hover:bg-slate-700 hover:text-white"
                                                title="Ordner-Aktionen"
                                            >
                                                <MoreVertical className="h-3.5 w-3.5" />
                                            </button>
                                            {isMenuOpen && (
                                                <div className="absolute right-0 top-full z-30 mt-1 w-48 rounded-md border border-[#2d3136] bg-[#0F1629] p-1 text-xs shadow-lg">
                                                    <button onClick={() => { setFolderMenuOpen(null); setMembersDialogFolder(f); }} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-slate-300 hover:bg-[#111827] hover:text-white">
                                                        <Users className="h-3 w-3" /> Mitglieder verwalten
                                                    </button>
                                                    <button onClick={() => { setFolderMenuOpen(null); onCreateSession(f.id); }} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-slate-300 hover:bg-[#111827] hover:text-white">
                                                        <Plus className="h-3 w-3" /> Neue Session hier
                                                    </button>
                                                    {f.is_owner && (
                                                        <>
                                                            <button onClick={() => { setFolderMenuOpen(null); onRenameFolder(f); }} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-slate-300 hover:bg-[#111827] hover:text-white">
                                                                <Pencil className="h-3 w-3" /> Umbenennen
                                                            </button>
                                                            <button onClick={() => { setFolderMenuOpen(null); onDeleteFolder(f); }} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-red-300 hover:bg-red-900/50">
                                                                <Trash2 className="h-3 w-3" /> Ordner löschen
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                    {!isCollapsed && (
                                        <div className="ml-6 mt-1">
                                            {list.length === 0 ? (
                                                <button
                                                    onClick={() => onCreateSession(f.id)}
                                                    className="flex w-full items-center gap-1.5 rounded-md border border-dashed border-[#2d3136] px-2 py-2 text-left text-xs text-slate-500 italic hover:border-cyan-500/60 hover:bg-[#111827] hover:text-cyan-300 hover:not-italic"
                                                    title="Neue Session in diesem Ordner anlegen"
                                                >
                                                    <Plus className="h-3 w-3" />
                                                    Leer — klicken für neue Session hier
                                                </button>
                                            ) : (
                                                list.map((s) => renderSession(s))
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })}

                        {/* Unfiled (Private) — nur own; drop-target für Drag-out-of-Folder */}
                        {(unfiledOwn.length > 0 || folders.length === 0) && (
                            <div
                                className={`mb-2 rounded-md transition ${
                                    dropTarget === null ? "bg-cyan-500/10 ring-2 ring-cyan-500/60 ring-inset" : ""
                                }`}
                                onDragOver={(e) => onFolderDragOver(e, null)}
                                onDragLeave={() => onFolderDragLeave(null)}
                                onDrop={(e) => onFolderDrop(e, null)}
                            >
                                <div className="flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
                                    <Lock className="h-3 w-3" /> Privat
                                </div>
                                {unfiledOwn.length === 0 ? (
                                    <div className="px-2 py-1.5 text-xs text-slate-500 italic">Keine privaten Diagramme</div>
                                ) : (
                                    unfiledOwn.map((s) => renderSession(s))
                                )}
                            </div>
                        )}

                        {folders.length === 0 && unfiledOwn.length === 0 && !query && (
                            <div className="p-4 text-sm text-slate-500">
                                Noch leer. Leg eine Session oder einen Ordner an.
                            </div>
                        )}
                        {query && filtered.length === 0 && (
                            <div className="p-4 text-sm text-slate-500">Keine Treffer für "{query}".</div>
                        )}
                    </>
                )}
            </div>

            {membersDialogFolder && (
                <FolderMembersDialog
                    folder={membersDialogFolder}
                    currentUserId={currentUserId}
                    onClose={() => setMembersDialogFolder(null)}
                />
            )}
            {moveDialogSession && (
                <MoveToFolderDialog
                    session={moveDialogSession}
                    folders={folders.filter((f) => f.is_owner || f.member_count >= 0)}
                    onClose={() => setMoveDialogSession(null)}
                    onMoved={(updated) => {
                        upsertSession(updated);
                        setMoveDialogSession(null);
                    }}
                />
            )}
        </aside>
    );
}

function MoveToFolderDialog({
    session, folders, onClose, onMoved,
}: {
    session: DiagramSession;
    folders: DiagramFolder[];
    onClose: () => void;
    onMoved: (s: DiagramSession) => void;
}) {
    const [moving, setMoving] = useState(false);
    async function moveTo(folderId: string | null) {
        setMoving(true);
        const res = await fetch(`/api/diagram-generator/sessions/${session.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ folder_id: folderId }),
        });
        const data = await res.json();
        if (data.session) onMoved(data.session);
        setMoving(false);
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/60" onClick={onClose} />
            <div className="relative z-10 w-full max-w-md rounded-lg border border-[#2d3136] bg-[#0F1629] p-5 text-white shadow-2xl">
                <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
                    <FolderInput className="h-5 w-5 text-cyan-400" /> In Ordner verschieben
                </h2>
                <p className="mb-4 text-xs text-slate-400">"{session.title}" — {folders.length === 0 ? "Du hast noch keine Ordner. Leg einen an, um Diagramme mit anderen zu teilen." : "Wähle einen Ordner:"}</p>
                <div className="max-h-64 space-y-1 overflow-y-auto">
                    <button
                        onClick={() => moveTo(null)}
                        disabled={moving || session.folder_id == null}
                        className={`flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-sm ${
                            session.folder_id == null
                                ? "border-cyan-500 bg-cyan-500/10 text-cyan-100"
                                : "border-[#2d3136] text-slate-200 hover:border-cyan-500/50 hover:bg-[#111827]"
                        } disabled:opacity-50`}
                    >
                        <Lock className="h-4 w-4" /> Privat (kein Ordner)
                    </button>
                    {folders.map((f) => (
                        <button
                            key={f.id}
                            onClick={() => moveTo(f.id)}
                            disabled={moving || session.folder_id === f.id}
                            className={`flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-sm ${
                                session.folder_id === f.id
                                    ? "border-cyan-500 bg-cyan-500/10 text-cyan-100"
                                    : "border-[#2d3136] text-slate-200 hover:border-cyan-500/50 hover:bg-[#111827]"
                            } disabled:opacity-50`}
                        >
                            <Folder className="h-4 w-4 text-amber-400" />
                            <span className="flex-1 truncate">{f.name}</span>
                            {f.member_count > 0 && (
                                <span className="text-xs text-slate-500">
                                    <Users className="inline h-3 w-3" /> {f.member_count}
                                </span>
                            )}
                        </button>
                    ))}
                </div>
                <div className="mt-4 flex justify-end">
                    <button onClick={onClose} className="rounded-md border border-[#2d3136] px-3 py-1.5 text-sm text-slate-300 hover:border-cyan-500 hover:text-white">
                        Schließen
                    </button>
                </div>
            </div>
        </div>
    );
}
