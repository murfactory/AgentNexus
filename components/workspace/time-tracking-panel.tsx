"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { Play, Square, Plus, Download, ChevronLeft, ChevronRight, Clock, Trash2 } from "lucide-react";

interface Project {
    id: number;
    name: string;
}

interface WorkPackage {
    id: number;
    project_id: number;
    name: string;
    code?: string;
    is_billable: boolean;
}

interface TimeEntry {
    id: number;
    user_id: string;
    work_package_id?: number;
    description?: string;
    start_time: string;
    end_time?: string;
    duration_minutes?: number;
    ons?: string;
    internal_note?: string;
    hauptleistung: boolean;
    work_package_name?: string;
    wp_is_billable?: boolean;
    project_name?: string;
    p_is_internal?: boolean;
}

export function TimeTrackingPanel() {
    const [entries, setEntries] = useState<TimeEntry[]>([]);
    const [projects, setProjects] = useState<Project[]>([]);
    const [workPackages, setWorkPackages] = useState<WorkPackage[]>([]);
    const [loading, setLoading] = useState(true);

    // Timer state
    const [isRunning, setIsRunning] = useState(false);
    const [runningEntryId, setRunningEntryId] = useState<number | null>(null);
    const [elapsedSeconds, setElapsedSeconds] = useState(0);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

    // Form state
    const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
    const [selectedWpId, setSelectedWpId] = useState<number | null>(null);
    const [description, setDescription] = useState("");
    const [ons, setOns] = useState("");
    const [internalNote, setInternalNote] = useState("");
    const [hauptleistung, setHauptleistung] = useState(false);

    // View state
    const [view, setView] = useState<"week" | "month">("week");
    const [offset, setOffset] = useState(0);

    // Manual entry form
    const [showManual, setShowManual] = useState(false);
    const [manualDate, setManualDate] = useState(new Date().toISOString().split("T")[0]);
    const [manualStart, setManualStart] = useState("09:00");
    const [manualDuration, setManualDuration] = useState(60);

    const fetchEntries = useCallback(async () => {
        try {
            const res = await fetch(`/api/workspace/time-entries?view=${view}&offset=${offset}`);
            if (res.ok) setEntries(await res.json());
        } catch (e) { console.error(e); }
        finally { setLoading(false); }
    }, [view, offset]);

    const fetchProjects = useCallback(async () => {
        const res = await fetch("/api/workspace/projects");
        if (res.ok) setProjects(await res.json());
    }, []);

    useEffect(() => { fetchEntries(); }, [fetchEntries]);
    useEffect(() => { fetchProjects(); }, [fetchProjects]);

    useEffect(() => {
        if (!selectedProjectId) { setWorkPackages([]); return; }
        fetch(`/api/workspace/work-packages?projectId=${selectedProjectId}`)
            .then((r) => r.json())
            .then(setWorkPackages)
            .catch(console.error);
    }, [selectedProjectId]);

    // Timer tick
    useEffect(() => {
        if (isRunning) {
            timerRef.current = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
        } else {
            if (timerRef.current) clearInterval(timerRef.current);
        }
        return () => { if (timerRef.current) clearInterval(timerRef.current); };
    }, [isRunning]);

    const formatTime = (seconds: number) => {
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = seconds % 60;
        return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
    };

    const startTimer = async () => {
        const res = await fetch("/api/workspace/time-entries", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                action: "start",
                description,
                workPackageId: selectedWpId,
                ons,
                internalNote,
                hauptleistung,
            }),
        });
        if (res.ok) {
            const entry = await res.json();
            setRunningEntryId(entry.id);
            setIsRunning(true);
            setElapsedSeconds(0);
        }
    };

    const stopTimer = async () => {
        if (!runningEntryId) return;
        await fetch("/api/workspace/time-entries", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                action: "stop",
                id: runningEntryId,
                description,
                ons,
                internalNote,
                hauptleistung,
            }),
        });
        setIsRunning(false);
        setRunningEntryId(null);
        setElapsedSeconds(0);
        setDescription("");
        setOns("");
        setInternalNote("");
        setHauptleistung(false);
        fetchEntries();
    };

    const addManualEntry = async () => {
        if (!selectedWpId) return;
        await fetch("/api/workspace/time-entries", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                action: "manual",
                workPackageId: selectedWpId,
                description,
                startTime: `${manualDate}T${manualStart}:00`,
                durationMinutes: manualDuration,
                ons,
                internalNote,
                hauptleistung,
            }),
        });
        setShowManual(false);
        setDescription("");
        fetchEntries();
    };

    const deleteEntry = async (id: number) => {
        await fetch("/api/workspace/time-entries", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id }),
        });
        fetchEntries();
    };

    const exportExcel = async () => {
        const res = await fetch(`/api/workspace/export?period=${view}&offset=${offset}`);
        if (res.ok) {
            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `Zeiteintraege_${view}_${new Date().toISOString().split("T")[0]}.xlsx`;
            a.click();
            window.URL.revokeObjectURL(url);
        }
    };

    const totalMinutes = entries.reduce((sum, e) => sum + (e.duration_minutes || 0), 0);
    const totalHours = (totalMinutes / 60).toFixed(1);

    if (loading) {
        return <div className="flex items-center justify-center h-64 text-slate-500">Laden...</div>;
    }

    return (
        <div className="space-y-6">
            {/* Timer + Controls */}
            <div className="bg-slate-900/60 border border-white/5 rounded-xl p-5 space-y-4">
                {/* Project/WP Selection */}
                <div className="grid grid-cols-2 gap-3">
                    <select
                        value={selectedProjectId || ""}
                        onChange={(e) => { setSelectedProjectId(Number(e.target.value) || null); setSelectedWpId(null); }}
                        className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500/50"
                    >
                        <option value="">Projekt wählen...</option>
                        {projects.map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                    </select>
                    <select
                        value={selectedWpId || ""}
                        onChange={(e) => setSelectedWpId(Number(e.target.value) || null)}
                        disabled={!selectedProjectId}
                        className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500/50 disabled:opacity-50"
                    >
                        <option value="">Arbeitspaket wählen...</option>
                        {workPackages.map((wp) => (
                            <option key={wp.id} value={wp.id}>{wp.name}</option>
                        ))}
                    </select>
                </div>

                <div className="flex gap-3">
                    <input
                        type="text"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Beschreibung..."
                        className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500/50"
                    />
                    <input
                        type="text"
                        value={ons}
                        onChange={(e) => setOns(e.target.value)}
                        placeholder="ONS..."
                        className="w-32 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none"
                    />
                </div>

                <div className="flex items-center gap-3">
                    <input
                        type="text"
                        value={internalNote}
                        onChange={(e) => setInternalNote(e.target.value)}
                        placeholder="Interne Notiz..."
                        className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none"
                    />
                    <label className="flex items-center gap-2 text-sm text-slate-400 whitespace-nowrap">
                        <input
                            type="checkbox"
                            checked={hauptleistung}
                            onChange={(e) => setHauptleistung(e.target.checked)}
                            className="rounded bg-slate-800 border-slate-600"
                        />
                        Hauptleistung
                    </label>
                </div>

                {/* Timer Display */}
                <div className="flex items-center justify-between bg-slate-950/50 rounded-lg px-4 py-3">
                    <div className="flex items-center gap-4">
                        {!isRunning ? (
                            <button
                                onClick={startTimer}
                                disabled={!selectedWpId}
                                className="bg-green-500 hover:bg-green-400 disabled:opacity-50 text-black rounded-full p-3 transition-colors"
                            >
                                <Play className="h-5 w-5" />
                            </button>
                        ) : (
                            <button
                                onClick={stopTimer}
                                className="bg-red-500 hover:bg-red-400 text-white rounded-full p-3 transition-colors animate-pulse"
                            >
                                <Square className="h-5 w-5" />
                            </button>
                        )}
                        <div>
                            <p className={`text-2xl font-mono font-bold ${isRunning ? "text-green-400" : "text-slate-500"}`}>
                                {formatTime(elapsedSeconds)}
                            </p>
                            {isRunning && <p className="text-xs text-slate-500">Timer läuft...</p>}
                        </div>
                    </div>

                    <button
                        onClick={() => setShowManual(!showManual)}
                        className="text-slate-400 hover:text-white text-xs flex items-center gap-1 transition-colors"
                    >
                        <Plus className="h-3 w-3" />
                        Manueller Eintrag
                    </button>
                </div>

                {/* Manual Entry */}
                {showManual && (
                    <div className="bg-slate-950/50 rounded-lg p-4 space-y-3 border border-white/5">
                        <div className="grid grid-cols-3 gap-3">
                            <div>
                                <label className="text-xs text-slate-500 mb-1 block">Datum</label>
                                <input type="date" value={manualDate} onChange={(e) => setManualDate(e.target.value)}
                                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none" />
                            </div>
                            <div>
                                <label className="text-xs text-slate-500 mb-1 block">Startzeit</label>
                                <input type="time" value={manualStart} onChange={(e) => setManualStart(e.target.value)}
                                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none" />
                            </div>
                            <div>
                                <label className="text-xs text-slate-500 mb-1 block">Dauer (Min.)</label>
                                <input type="number" value={manualDuration} onChange={(e) => setManualDuration(Number(e.target.value))} step={15} min={15}
                                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none" />
                            </div>
                        </div>
                        <button
                            onClick={addManualEntry}
                            disabled={!selectedWpId}
                            className="bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black font-medium rounded-lg px-4 py-2 text-sm transition-colors"
                        >
                            Eintrag hinzufügen
                        </button>
                    </div>
                )}
            </div>

            {/* Entries List */}
            <div className="space-y-3">
                {/* View Controls */}
                <div className="flex items-center justify-between">
                    <div className="flex gap-2">
                        <button
                            onClick={() => { setView("week"); setOffset(0); }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${view === "week" ? "bg-amber-500/20 text-amber-400" : "text-slate-400 hover:text-white"}`}
                        >
                            Woche
                        </button>
                        <button
                            onClick={() => { setView("month"); setOffset(0); }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${view === "month" ? "bg-amber-500/20 text-amber-400" : "text-slate-400 hover:text-white"}`}
                        >
                            Monat
                        </button>
                    </div>

                    <div className="flex items-center gap-3">
                        <div className="flex items-center gap-1">
                            <button onClick={() => setOffset((o) => o - 1)} className="p-1 text-slate-400 hover:text-white transition-colors">
                                <ChevronLeft className="h-4 w-4" />
                            </button>
                            <span className="text-xs text-slate-400 min-w-[80px] text-center">
                                {offset === 0 ? `Aktuelle ${view === "week" ? "Woche" : "Monat"}` : `${Math.abs(offset)} ${view === "week" ? "Wo." : "Mo."} ${offset < 0 ? "zuvor" : "vor"}`}
                            </span>
                            <button onClick={() => setOffset((o) => Math.min(0, o + 1))} disabled={offset >= 0} className="p-1 text-slate-400 hover:text-white transition-colors disabled:opacity-30">
                                <ChevronRight className="h-4 w-4" />
                            </button>
                        </div>

                        <button
                            onClick={exportExcel}
                            className="flex items-center gap-1.5 bg-green-600/20 text-green-400 hover:bg-green-600/30 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors"
                        >
                            <Download className="h-3 w-3" />
                            Excel Export
                        </button>
                    </div>
                </div>

                {/* Summary */}
                <div className="bg-slate-900/40 border border-white/5 rounded-xl px-5 py-3 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm text-slate-300">
                        <Clock className="h-4 w-4 text-amber-400" />
                        <span className="font-bold">{totalHours}h</span>
                        <span className="text-slate-500">· {entries.length} Einträge</span>
                    </div>
                    <span className="text-xs text-slate-500">{totalMinutes} Minuten gesamt</span>
                </div>

                {/* Entry Rows */}
                {entries.map((entry) => (
                    <div key={entry.id} className="group bg-slate-900/40 border border-white/5 rounded-xl px-5 py-3 hover:border-amber-500/10 transition-all">
                        <div className="flex items-start justify-between">
                            <div className="flex-1">
                                <div className="flex items-center gap-2 mb-1">
                                    <span className="text-sm font-medium text-white">{entry.description || "Kein Titel"}</span>
                                    {entry.hauptleistung && (
                                        <span className="text-[10px] px-1.5 py-0.5 bg-amber-500/20 text-amber-400 rounded">HL</span>
                                    )}
                                </div>
                                <div className="flex items-center gap-3 text-xs text-slate-500">
                                    {entry.project_name && <span className="text-cyan-400/70">{entry.project_name}</span>}
                                    {entry.work_package_name && <span>→ {entry.work_package_name}</span>}
                                    {entry.ons && <span className="text-slate-600">ONS: {entry.ons}</span>}
                                </div>
                            </div>
                            <div className="text-right flex items-center gap-3">
                                <div>
                                    <p className="text-sm font-mono text-slate-300">
                                        {entry.duration_minutes ? `${entry.duration_minutes} Min.` : "Offen"}
                                    </p>
                                    <p className="text-[10px] text-slate-600">
                                        {new Date(entry.start_time).toLocaleDateString("de-DE")} · {new Date(entry.start_time).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}
                                    </p>
                                </div>
                                <button
                                    onClick={() => deleteEntry(entry.id)}
                                    className="opacity-0 group-hover:opacity-100 text-red-400/60 hover:text-red-400 transition-all"
                                >
                                    <Trash2 className="h-4 w-4" />
                                </button>
                            </div>
                        </div>
                    </div>
                ))}

                {entries.length === 0 && (
                    <div className="text-center py-16 text-slate-500">
                        <p className="text-4xl mb-3">⏱️</p>
                        <p className="text-sm">Keine Zeiteinträge für diesen Zeitraum.</p>
                    </div>
                )}
            </div>
        </div>
    );
}
