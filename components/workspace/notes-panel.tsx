"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { Plus, Trash2, Save, Users, User, Filter, FileText } from "lucide-react";

interface Note {
    id: number;
    user_id: string;
    title: string;
    content: string;
    visibility: "personal" | "shared";
    created_at: string;
    updated_at: string;
}

export function NotesPanel() {
    const [notes, setNotes] = useState<Note[]>([]);
    const [selectedNote, setSelectedNote] = useState<Note | null>(null);
    const [editTitle, setEditTitle] = useState("");
    const [editContent, setEditContent] = useState("");
    const [editVisibility, setEditVisibility] = useState<"personal" | "shared">("personal");
    const [filter, setFilter] = useState<"all" | "personal" | "shared">("all");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const fetchNotes = useCallback(async () => {
        try {
            const res = await fetch("/api/workspace/notes");
            if (res.ok) {
                const data = await res.json();
                setNotes(data);
            }
        } catch (e) {
            console.error("Failed to fetch notes", e);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { fetchNotes(); }, [fetchNotes]);

    const saveNote = useCallback(async (note: { id?: number; title: string; content: string; visibility: string }) => {
        setSaving(true);
        try {
            const res = await fetch("/api/workspace/notes", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(note),
            });
            if (res.ok) {
                const saved = await res.json();
                if (!note.id && saved.id) {
                    setSelectedNote(saved);
                }
                fetchNotes();
            }
        } finally {
            setSaving(false);
        }
    }, [fetchNotes]);

    // Auto-save with debounce
    useEffect(() => {
        if (!selectedNote) return;
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => {
            saveNote({
                id: selectedNote.id,
                title: editTitle,
                content: editContent,
                visibility: editVisibility,
            });
        }, 1000);
        return () => { if (saveTimer.current) clearTimeout(saveTimer.current); };
    }, [editTitle, editContent, editVisibility, selectedNote, saveNote]);

    const selectNote = (note: Note) => {
        // Save current note immediately before switching
        if (saveTimer.current) {
            clearTimeout(saveTimer.current);
            if (selectedNote) {
                saveNote({ id: selectedNote.id, title: editTitle, content: editContent, visibility: editVisibility });
            }
        }
        setSelectedNote(note);
        setEditTitle(note.title);
        setEditContent(note.content);
        setEditVisibility(note.visibility);
    };

    const createNote = () => {
        const tempNote: Note = {
            id: 0,
            user_id: "",
            title: "Neue Notiz",
            content: "",
            visibility: "personal",
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
        };
        setSelectedNote(tempNote);
        setEditTitle(tempNote.title);
        setEditContent(tempNote.content);
        setEditVisibility("personal");
        // Save immediately so we get an ID back
        saveNote({ title: "Neue Notiz", content: "", visibility: "personal" });
    };

    const deleteNote = async (id: number) => {
        if (!confirm("Notiz wirklich löschen?")) return;
        await fetch("/api/workspace/notes", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id }),
        });
        if (selectedNote?.id === id) setSelectedNote(null);
        fetchNotes();
    };

    const filtered = notes.filter((n) => {
        if (filter === "personal") return n.visibility === "personal";
        if (filter === "shared") return n.visibility === "shared";
        return true;
    });

    if (loading) {
        return <div className="flex items-center justify-center h-64 text-slate-500">Laden...</div>;
    }

    return (
        <div className="flex gap-4 h-[calc(100vh-12rem)]">
            {/* Sidebar */}
            <div className="w-72 flex-shrink-0 bg-slate-900/60 border border-white/5 rounded-xl overflow-hidden flex flex-col">
                {/* Header */}
                <div className="p-3 border-b border-white/5 flex items-center justify-between">
                    <span className="text-sm font-medium text-slate-300">{filtered.length} Notizen</span>
                    <button
                        onClick={createNote}
                        className="bg-amber-500 hover:bg-amber-400 text-black rounded-lg p-1.5 transition-colors"
                    >
                        <Plus className="h-4 w-4" />
                    </button>
                </div>

                {/* Filter */}
                <div className="flex gap-1 p-2 border-b border-white/5">
                    {(["all", "personal", "shared"] as const).map((f) => (
                        <button
                            key={f}
                            onClick={() => setFilter(f)}
                            className={`flex-1 px-2 py-1 rounded text-xs font-medium transition-colors ${
                                filter === f
                                    ? "bg-amber-500/20 text-amber-400"
                                    : "text-slate-500 hover:text-slate-300"
                            }`}
                        >
                            {f === "all" ? "Alle" : f === "personal" ? "🔒" : "👥"}
                        </button>
                    ))}
                </div>

                {/* Note List */}
                <div className="flex-1 overflow-y-auto p-2 space-y-1">
                    {filtered.map((note) => (
                        <div
                            key={note.id}
                            onClick={() => selectNote(note)}
                            className={`group cursor-pointer rounded-lg px-3 py-2.5 transition-all ${
                                selectedNote?.id === note.id
                                    ? "bg-amber-500/10 border border-amber-500/20"
                                    : "border border-transparent hover:bg-white/5"
                            }`}
                        >
                            <div className="flex items-center justify-between">
                                <span className="text-sm text-slate-200 truncate font-medium">{note.title || "Unbenannt"}</span>
                                <button
                                    onClick={(e) => { e.stopPropagation(); deleteNote(note.id); }}
                                    className="opacity-0 group-hover:opacity-100 text-red-400/60 hover:text-red-400 transition-all"
                                >
                                    <Trash2 className="h-3 w-3" />
                                </button>
                            </div>
                            <div className="flex items-center gap-2 mt-1">
                                <span className="text-[10px] text-slate-500">{new Date(note.updated_at).toLocaleDateString("de-DE")}</span>
                                {note.visibility === "shared" && <Users className="h-3 w-3 text-cyan-400/50" />}
                            </div>
                        </div>
                    ))}
                    {filtered.length === 0 && (
                        <div className="text-center py-8 text-slate-500 text-sm">Keine Notizen</div>
                    )}
                </div>
            </div>

            {/* Editor */}
            <div className="flex-1 bg-slate-900/60 border border-white/5 rounded-xl overflow-hidden flex flex-col">
                {selectedNote ? (
                    <>
                        <div className="p-4 border-b border-white/5 flex items-center gap-3">
                            <input
                                type="text"
                                value={editTitle}
                                onChange={(e) => setEditTitle(e.target.value)}
                                placeholder="Titel..."
                                className="flex-1 bg-transparent text-lg font-bold text-white placeholder:text-slate-600 focus:outline-none"
                            />
                            <select
                                value={editVisibility}
                                onChange={(e) => setEditVisibility(e.target.value as "personal" | "shared")}
                                className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500/50"
                            >
                                <option value="personal">🔒 Persönlich</option>
                                <option value="shared">👥 Geteilt</option>
                            </select>
                            {saving && <span className="text-xs text-amber-400 animate-pulse">Speichern...</span>}
                            {!saving && <Save className="h-4 w-4 text-green-500/50" />}
                        </div>
                        <textarea
                            value={editContent}
                            onChange={(e) => setEditContent(e.target.value)}
                            placeholder="Notiz schreiben..."
                            className="flex-1 p-4 bg-transparent text-sm text-slate-300 placeholder:text-slate-600 focus:outline-none resize-none leading-relaxed"
                        />
                    </>
                ) : (
                    <div className="flex-1 flex flex-col items-center justify-center text-slate-500">
                        <FileText className="h-12 w-12 mb-3 opacity-20" />
                        <p className="text-sm">Wähle eine Notiz oder erstelle eine neue</p>
                    </div>
                )}
            </div>
        </div>
    );
}
