"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import {
  Plus,
  Trash2,
  Save,
  Users,
  User,
  Filter,
  FileText,
  Search,
  Eye,
  Edit3,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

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
  const [editVisibility, setEditVisibility] = useState<"personal" | "shared">(
    "personal",
  );
  const [filter, setFilter] = useState<"all" | "personal" | "shared">("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [isPreview, setIsPreview] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCreate = useRef(false);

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

  useEffect(() => {
    fetchNotes();
  }, [fetchNotes]);

  const saveNote = useCallback(
    async (note: {
      id?: number;
      title: string;
      content: string;
      visibility: string;
    }) => {
      setSaving(true);
      setSaveError(null);
      try {
        const res = await fetch("/api/workspace/notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(note),
        });
        if (!res.ok) {
          const detail = await res
            .json()
            .then((j) => j?.detail || j?.error)
            .catch(() => null);
          setSaveError(
            detail
              ? `Speichern fehlgeschlagen: ${detail}`
              : `Speichern fehlgeschlagen (HTTP ${res.status})`,
          );
          return null;
        }
        const saved = await res.json();
        if (!note.id && saved.id) {
          setSelectedNote(saved);
        }
        fetchNotes();
        return saved;
      } catch (e) {
        setSaveError(
          e instanceof Error ? e.message : "Speichern fehlgeschlagen",
        );
        return null;
      } finally {
        setSaving(false);
      }
    },
    [fetchNotes],
  );

  // Auto-save with debounce. Skips temp notes (id<=0) — those are saved once
  // by createNote() and only enter auto-save loop after the server returns the
  // real id (otherwise each keystroke before the first save returns would
  // trigger a duplicate insert).
  useEffect(() => {
    if (!selectedNote) return;
    if (selectedNote.id <= 0) return;
    if (
      editTitle === selectedNote.title &&
      editContent === selectedNote.content &&
      editVisibility === selectedNote.visibility
    ) {
      return;
    }
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveNote({
        id: selectedNote.id,
        title: editTitle,
        content: editContent,
        visibility: editVisibility,
      });
    }, 1000);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [editTitle, editContent, editVisibility, selectedNote, saveNote]);

  const selectNote = (note: Note) => {
    // Save current note immediately before switching
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      if (selectedNote) {
        saveNote({
          id: selectedNote.id,
          title: editTitle,
          content: editContent,
          visibility: editVisibility,
        });
      }
    }
    setSelectedNote(note);
    setEditTitle(note.title);
    setEditContent(note.content);
    setEditVisibility(note.visibility);
  };

  const createNote = async () => {
    if (pendingCreate.current) return;
    pendingCreate.current = true;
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
    try {
      await saveNote({
        title: "Neue Notiz",
        content: "",
        visibility: "personal",
      });
    } finally {
      pendingCreate.current = false;
    }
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
    const matchesFilter = filter === "all" || n.visibility === filter;
    const matchesSearch =
      n.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      n.content.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-slate-500">
        Laden...
      </div>
    );
  }

  return (
    <div className="flex gap-4 h-[calc(100vh-12rem)] animate-fade-in-up">
      {/* Sidebar */}
      <div className="w-80 flex-shrink-0 premium-glass rounded-2xl overflow-hidden flex flex-col shadow-xl">
        {/* Header */}
        <div className="p-4 border-b border-white/5 flex items-center justify-between bg-white/5">
          <div className="flex flex-col">
            <span className="text-sm font-bold text-white">Meine Notizen</span>
            <span className="text-[10px] text-slate-500 uppercase tracking-wider font-bold">
              {filtered.length} Einträge
            </span>
          </div>
          <button
            onClick={createNote}
            className="bg-amber-500 hover:bg-amber-400 text-black rounded-xl p-2 transition-all hover:scale-105 shadow-lg shadow-amber-500/20"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {/* Search */}
        <div className="px-3 py-2 border-b border-white/5 bg-black/20">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
            <input
              type="text"
              placeholder="Suchen..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-900/50 border border-white/5 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-500/30 transition-all"
            />
          </div>
        </div>

        {/* Filter */}
        <div className="flex gap-1 p-2 border-b border-white/5 bg-white/5">
          {(["all", "personal", "shared"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`flex-1 px-2 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all ${
                filter === f
                  ? "bg-amber-500 text-black shadow-md"
                  : "text-slate-500 hover:text-slate-300 hover:bg-white/5"
              }`}
            >
              {f === "all"
                ? "Alle"
                : f === "personal"
                  ? "Persönlich"
                  : "Geteilt"}
            </button>
          ))}
        </div>

        {/* Note List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filtered.map((note) => (
            <div
              key={note.id}
              onClick={() => selectNote(note)}
              className={`group cursor-pointer rounded-xl px-4 py-3.5 transition-all mb-1 last:mb-0 ${
                selectedNote?.id === note.id
                  ? "bg-amber-500/15 border border-amber-500/30"
                  : "border border-transparent hover:bg-white/10"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-200 truncate font-medium">
                  {note.title || "Unbenannt"}
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteNote(note.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 text-red-400/60 hover:text-red-400 transition-all"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[10px] text-slate-500">
                  {new Date(note.updated_at).toLocaleDateString("de-DE")}
                </span>
                {note.visibility === "shared" && (
                  <Users className="h-3 w-3 text-cyan-400/50" />
                )}
              </div>
            </div>
          ))}
          {filtered.length === 0 && (
            <div className="text-center py-8 text-slate-500 text-sm">
              Keine Notizen
            </div>
          )}
        </div>
      </div>

      {/* Editor */}
      <div className="flex-1 premium-glass rounded-2xl overflow-hidden flex flex-col shadow-2xl">
        {selectedNote ? (
          <>
            <div className="p-4 border-b border-white/5 flex items-center gap-4 bg-white/5">
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder="Titel..."
                className="flex-1 bg-transparent text-xl font-black text-white placeholder:text-slate-700 focus:outline-none tracking-tight"
              />
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsPreview(!isPreview)}
                  className={`p-2 rounded-lg transition-all ${
                    isPreview
                      ? "bg-cyan-500 text-black shadow-lg shadow-cyan-500/20"
                      : "text-slate-500 hover:text-white hover:bg-white/5"
                  }`}
                  title={isPreview ? "Bearbeiten" : "Vorschau"}
                >
                  {isPreview ? (
                    <Edit3 className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
                <select
                  value={editVisibility}
                  onChange={(e) =>
                    setEditVisibility(e.target.value as "personal" | "shared")
                  }
                  className="bg-slate-900/50 border border-white/10 rounded-xl px-4 py-2 text-xs font-bold text-white focus:outline-none focus:border-amber-500/50"
                >
                  <option value="personal">🔒 Persönlich</option>
                  <option value="shared">👥 Geteilt</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                {saving ? (
                  <span className="flex items-center gap-2 text-[10px] text-amber-400 font-bold uppercase tracking-widest animate-pulse">
                    <div className="h-1.5 w-1.5 bg-amber-400 rounded-full" />
                    Speichern
                  </span>
                ) : saveError ? (
                  <span
                    className="flex items-center gap-2 text-[10px] text-red-400 font-bold uppercase tracking-widest"
                    title={saveError}
                  >
                    <div className="h-1.5 w-1.5 bg-red-400 rounded-full" />
                    Fehler
                  </span>
                ) : (
                  <span className="flex items-center gap-2 text-[10px] text-green-500/60 font-bold uppercase tracking-widest">
                    <Save className="h-3 w-3" />
                    Gespeichert
                  </span>
                )}
              </div>
            </div>
            <div className="flex-1 overflow-y-auto scrollbar-thin">
              {isPreview ? (
                <div className="p-8 prose prose-invert max-w-none text-slate-300">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {editContent || "_Keine Inhalte vorhanden_"}
                  </ReactMarkdown>
                </div>
              ) : (
                <textarea
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  placeholder="Notiz schreiben (Markdown unterstützt)..."
                  className="w-full h-full p-6 bg-transparent text-base text-slate-300 placeholder:text-slate-700 focus:outline-none resize-none leading-relaxed font-mono"
                />
              )}
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-600">
            <div className="premium-glass p-6 rounded-full mb-6 bg-white/5 border-white/5 animate-pulse">
              <FileText className="h-16 w-16 opacity-20" />
            </div>
            <p className="text-lg font-bold text-slate-500">Workspace bereit</p>
            <p className="text-sm opacity-60">
              Wähle eine Notiz oder erstelle eine neue
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
