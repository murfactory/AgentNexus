"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { Play, Square, Plus, Download, ChevronLeft, ChevronRight, Clock, Trash2, Pencil, X, TrendingUp, BarChart3, FileSpreadsheet, Mail, Loader2, Check, AlertTriangle, Target } from "lucide-react";

interface Project {
    id: number;
    name: string;
    is_internal?: boolean;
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
    feature_id?: number;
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
    feature_name?: string;
    feature_budget_hours?: number;
    feature_used_hours?: number;
}

interface Feature {
    id: number;
    project_id: number;
    work_package_id: number;
    name: string;
    description?: string;
    budget_hours: number;
    used_hours: number;
}

export function TimeTrackingPanel() {
    const [entries, setEntries] = useState<TimeEntry[]>([]);
    const [projects, setProjects] = useState<Project[]>([]);
    const [workPackages, setWorkPackages] = useState<WorkPackage[]>([]);
    const [features, setFeatures] = useState<Feature[]>([]);
    const [loading, setLoading] = useState(true);

    // Timer state
    const [isRunning, setIsRunning] = useState(false);
    const [runningEntryId, setRunningEntryId] = useState<number | null>(null);
    const [elapsedSeconds, setElapsedSeconds] = useState(0);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

    // Form state
    const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
    const [selectedWpId, setSelectedWpId] = useState<number | null>(null);
    const [selectedFeatureId, setSelectedFeatureId] = useState<number | null>(null);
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

    // Edit modal state
    const [editEntry, setEditEntry] = useState<TimeEntry | null>(null);
    const [editDescription, setEditDescription] = useState("");
    const [editOns, setEditOns] = useState("");
    const [editInternalNote, setEditInternalNote] = useState("");
    const [editHauptleistung, setEditHauptleistung] = useState(false);

    // Delete confirmation
    const [deleteId, setDeleteId] = useState<number | null>(null);

    // Email send state
    const [sendingEmail, setSendingEmail] = useState<string | null>(null);
    const [emailSent, setEmailSent] = useState<string | null>(null);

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
        if (!selectedProjectId) { setWorkPackages([]); setFeatures([]); return; }
        fetch(`/api/workspace/work-packages?projectId=${selectedProjectId}`)
            .then((r) => r.json())
            .then(setWorkPackages)
            .catch(console.error);
    }, [selectedProjectId]);

    // Fetch features when work package changes
    useEffect(() => {
        if (!selectedWpId) { setFeatures([]); setSelectedFeatureId(null); return; }
        fetch(`/api/workspace/features?workPackageId=${selectedWpId}`)
            .then((r) => r.json())
            .then(setFeatures)
            .catch(console.error);
    }, [selectedWpId]);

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

    const getDuration = (minutes: number) => Math.max(0.25, Math.ceil(minutes / 15) * 0.25);

    const formatDuration = (minutes: number | undefined) => {
        if (!minutes) return "...";
        return getDuration(minutes).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " h";
    };

    // Computed stats
    const totalHours = entries.reduce((sum, e) => sum + (e.duration_minutes ? getDuration(e.duration_minutes) : 0), 0);
    const billableHours = entries.reduce((sum, e) => {
        if (!e.p_is_internal && e.wp_is_billable && e.hauptleistung) {
            return sum + (e.duration_minutes ? getDuration(e.duration_minutes) : 0);
        }
        return sum;
    }, 0);
    const fakturaQuote = totalHours > 0 ? (billableHours / totalHours) * 100 : 0;

    const startTimer = async () => {
        const res = await fetch("/api/workspace/time-entries", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                action: "start",
                description,
                workPackageId: selectedWpId,
                featureId: selectedFeatureId,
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
                featureId: selectedFeatureId,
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

    const confirmDelete = async () => {
        if (!deleteId) return;
        await fetch("/api/workspace/time-entries", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: deleteId }),
        });
        setDeleteId(null);
        fetchEntries();
    };

    const openEdit = (entry: TimeEntry) => {
        setEditEntry(entry);
        setEditDescription(entry.description || "");
        setEditOns(entry.ons || "");
        setEditInternalNote(entry.internal_note || "");
        setEditHauptleistung(!!entry.hauptleistung);
    };

    const saveEdit = async () => {
        if (!editEntry) return;
        await fetch("/api/workspace/time-entries", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                id: editEntry.id,
                description: editDescription,
                ons: editOns,
                internalNote: editInternalNote,
                hauptleistung: editHauptleistung,
            }),
        });
        setEditEntry(null);
        fetchEntries();
    };

    const exportExcel = async (period?: string, periodOffset?: number) => {
        const p = period || view;
        const o = periodOffset !== undefined ? periodOffset : offset;
        const res = await fetch(`/api/workspace/export?period=${p}&offset=${o}`);
        if (res.ok) {
            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `Zeiteintraege_${p}_${new Date().toISOString().split("T")[0]}.xlsx`;
            a.click();
            window.URL.revokeObjectURL(url);
        }
    };

    const sendEmail = async (period: string, periodOffset: number) => {
        const key = `${period}-${periodOffset}`;
        setSendingEmail(key);
        setEmailSent(null);
        try {
            const res = await fetch("/api/workspace/send-report", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ period, offset: periodOffset }),
            });
            if (res.ok) {
                setEmailSent(key);
                setTimeout(() => setEmailSent(null), 3000);
            } else {
                const err = await res.json();
                alert(err.error || "Email konnte nicht gesendet werden");
            }
        } catch {
            alert("Netzwerkfehler beim Senden der Email");
        } finally {
            setSendingEmail(null);
        }
    };

    if (loading) {
        return <div className="flex items-center justify-center h-64 text-slate-500">Laden...</div>;
    }

    return (
        <div className="space-y-6">
            {/* Delete Confirmation Modal */}
            {deleteId && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
                    <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 max-w-sm w-full mx-4 shadow-2xl">
                        <h3 className="text-lg font-bold text-white mb-2">Eintrag löschen?</h3>
                        <p className="text-sm text-slate-400 mb-6">Möchtest du diesen Zeiterfassungs-Eintrag wirklich unwiderruflich löschen?</p>
                        <div className="flex gap-3 justify-end">
                            <button onClick={() => setDeleteId(null)} className="px-4 py-2 text-sm text-slate-400 hover:text-white transition-colors">
                                Abbrechen
                            </button>
                            <button onClick={confirmDelete} className="px-4 py-2 text-sm bg-red-600 hover:bg-red-500 text-white rounded-lg font-medium transition-colors">
                                Löschen
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Edit Modal */}
            {editEntry && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
                    <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 max-w-lg w-full mx-4 shadow-2xl">
                        <div className="flex items-center justify-between mb-6">
                            <h3 className="text-lg font-bold text-white">Eintrag bearbeiten</h3>
                            <button onClick={() => setEditEntry(null)} className="text-slate-400 hover:text-white transition-colors">
                                <X className="h-5 w-5" />
                            </button>
                        </div>
                        <div className="space-y-4">
                            <div>
                                <label className="block text-xs text-slate-500 uppercase font-bold mb-1.5 tracking-wider">Buchungstext</label>
                                <textarea
                                    value={editDescription}
                                    onChange={(e) => setEditDescription(e.target.value)}
                                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-amber-500/50 resize-none"
                                    rows={3}
                                    maxLength={300}
                                />
                            </div>
                            <div className="flex items-center gap-3">
                                <input
                                    type="text"
                                    value={editOns}
                                    onChange={(e) => setEditOns(e.target.value)}
                                    placeholder="ONS..."
                                    className="flex-1 bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500/50"
                                />
                                <label className="flex items-center gap-2 text-sm text-slate-400 whitespace-nowrap cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={editHauptleistung}
                                        onChange={(e) => setEditHauptleistung(e.target.checked)}
                                        className="rounded bg-slate-800 border-slate-600"
                                    />
                                    Hauptleistung
                                </label>
                            </div>
                            <div>
                                <label className="block text-xs text-slate-500 uppercase font-bold mb-1.5 tracking-wider">Interne Notiz</label>
                                <input
                                    type="text"
                                    value={editInternalNote}
                                    onChange={(e) => setEditInternalNote(e.target.value)}
                                    placeholder="Nur für intern..."
                                    maxLength={200}
                                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500/50"
                                />
                            </div>
                        </div>
                        <div className="flex gap-3 justify-end mt-6">
                            <button onClick={() => setEditEntry(null)} className="px-5 py-2 text-sm text-slate-400 hover:text-white transition-colors">
                                Abbrechen
                            </button>
                            <button onClick={saveEdit} className="px-5 py-2 text-sm bg-amber-500 hover:bg-amber-400 text-black font-bold rounded-lg transition-colors">
                                Speichern
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Statistics Dashboard - 4 KPI Cards */}
            <div className="grid grid-cols-4 gap-3">
                <div className="bg-gradient-to-br from-blue-600/10 to-blue-800/10 border border-blue-500/20 rounded-xl p-4">
                    <div className="flex items-center gap-2 mb-2">
                        <Clock className="h-3.5 w-3.5 text-blue-400" />
                        <span className="text-[10px] text-blue-300 uppercase font-bold tracking-wider">Gesamtstunden</span>
                    </div>
                    <div className="text-2xl font-black text-white tabular-nums">
                        {totalHours.toLocaleString("de-DE", { minimumFractionDigits: 2 })} h
                    </div>
                </div>
                <div className="bg-gradient-to-br from-green-600/10 to-green-800/10 border border-green-500/20 rounded-xl p-4">
                    <div className="flex items-center gap-2 mb-2">
                        <TrendingUp className="h-3.5 w-3.5 text-green-400" />
                        <span className="text-[10px] text-green-300 uppercase font-bold tracking-wider">Fakturierbar</span>
                    </div>
                    <div className="text-2xl font-black text-white tabular-nums">
                        {billableHours.toLocaleString("de-DE", { minimumFractionDigits: 2 })} h
                    </div>
                </div>
                <div className="bg-gradient-to-br from-purple-600/10 to-purple-800/10 border border-purple-500/20 rounded-xl p-4">
                    <div className="flex items-center gap-2 mb-2">
                        <BarChart3 className="h-3.5 w-3.5 text-purple-400" />
                        <span className="text-[10px] text-purple-300 uppercase font-bold tracking-wider">Faktura-Quote</span>
                    </div>
                    <div className="text-2xl font-black text-white tabular-nums">
                        {fakturaQuote.toFixed(1)}%
                    </div>
                </div>
                <div className="bg-gradient-to-br from-amber-600/10 to-amber-800/10 border border-amber-500/20 rounded-xl p-4">
                    <div className="flex items-center gap-2 mb-2">
                        <FileSpreadsheet className="h-3.5 w-3.5 text-amber-400" />
                        <span className="text-[10px] text-amber-300 uppercase font-bold tracking-wider">Einträge</span>
                    </div>
                    <div className="text-2xl font-black text-white tabular-nums">
                        {entries.length}
                    </div>
                </div>
            </div>

            {/* Timer + Controls */}
            <div className="bg-slate-900/60 border border-white/5 rounded-xl p-5 space-y-4">
                {/* Project/WP Selection */}
                <div className="grid grid-cols-2 gap-3">
                    <select
                        value={selectedProjectId || ""}
                        onChange={(e) => { setSelectedProjectId(Number(e.target.value) || null); setSelectedWpId(null); setSelectedFeatureId(null); }}
                        className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500/50"
                    >
                        <option value="">Projekt wählen...</option>
                        {projects.map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                    </select>
                    <select
                        value={selectedWpId || ""}
                        onChange={(e) => { setSelectedWpId(Number(e.target.value) || null); setSelectedFeatureId(null); }}
                        disabled={!selectedProjectId}
                        className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500/50 disabled:opacity-50"
                    >
                        <option value="">Arbeitspaket wählen...</option>
                        {workPackages.map((wp) => (
                            <option key={wp.id} value={wp.id}>{wp.name}</option>
                        ))}
                    </select>
                </div>

                {/* Feature Selection with Budget Indicator */}
                {selectedWpId && features.length > 0 && (
                    <div className="space-y-2">
                        <select
                            value={selectedFeatureId || ""}
                            onChange={(e) => setSelectedFeatureId(Number(e.target.value) || null)}
                            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500/50"
                        >
                            <option value="">Feature wählen (optional)...</option>
                            {features.map((f) => {
                                const pct = f.budget_hours > 0 ? (f.used_hours / f.budget_hours) * 100 : 0;
                                const overBudget = f.budget_hours > 0 && f.used_hours > f.budget_hours;
                                return (
                                    <option key={f.id} value={f.id}>
                                        {overBudget ? "⚠️ " : ""}{f.name} — {f.used_hours.toFixed(1)}/{f.budget_hours}h ({pct.toFixed(0)}%)
                                    </option>
                                );
                            })}
                        </select>
                        {/* Budget Warning for Selected Feature */}
                        {selectedFeatureId && (() => {
                            const sf = features.find(f => f.id === selectedFeatureId);
                            if (!sf || sf.budget_hours <= 0) return null;
                            const pct = Math.min(150, (sf.used_hours / sf.budget_hours) * 100);
                            const overBudget = sf.used_hours > sf.budget_hours;
                            return (
                                <div className={`rounded-lg p-3 ${overBudget ? 'bg-red-500/10 border border-red-500/30' : 'bg-slate-800/50 border border-white/5'}`}>
                                    <div className="flex items-center justify-between mb-1.5">
                                        <div className="flex items-center gap-2">
                                            <Target className="h-3 w-3 text-slate-400" />
                                            <span className="text-xs font-medium text-slate-300">{sf.name}</span>
                                        </div>
                                        <span className={`text-xs font-bold ${overBudget ? 'text-red-400' : 'text-slate-400'}`}>
                                            {sf.used_hours.toFixed(1)} / {sf.budget_hours}h
                                        </span>
                                    </div>
                                    <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                                        <div
                                            className={`h-full rounded-full transition-all ${overBudget ? 'bg-red-500' : pct > 80 ? 'bg-amber-500' : 'bg-green-500'}`}
                                            style={{ width: `${Math.min(100, pct)}%` }}
                                        />
                                    </div>
                                    {overBudget && (
                                        <div className="flex items-center gap-1.5 mt-2 text-[11px] text-red-400">
                                            <AlertTriangle className="h-3 w-3" />
                                            Budget überzogen um {(sf.used_hours - sf.budget_hours).toFixed(1)}h!
                                        </div>
                                    )}
                                </div>
                            );
                        })()}
                    </div>
                )}

                <div className="flex gap-3">
                    <input
                        type="text"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Beschreibung..."
                        maxLength={300}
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
                        maxLength={200}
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
                                <select
                                    value={manualDuration}
                                    onChange={(e) => setManualDuration(Number(e.target.value))}
                                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none"
                                >
                                    <option value={15}>15 min (0,25 h)</option>
                                    <option value={30}>30 min (0,50 h)</option>
                                    <option value={45}>45 min (0,75 h)</option>
                                    <option value={60}>60 min (1,00 h)</option>
                                    <option value={90}>90 min (1,50 h)</option>
                                    <option value={120}>120 min (2,00 h)</option>
                                    <option value={180}>180 min (3,00 h)</option>
                                    <option value={240}>240 min (4,00 h)</option>
                                    <option value={300}>300 min (5,00 h)</option>
                                    <option value={360}>360 min (6,00 h)</option>
                                    <option value={420}>420 min (7,00 h)</option>
                                    <option value={480}>480 min (8,00 h)</option>
                                </select>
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
                            onClick={() => exportExcel()}
                            className="flex items-center gap-1.5 bg-green-600/20 text-green-400 hover:bg-green-600/30 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors"
                        >
                            <Download className="h-3 w-3" />
                            Excel Export
                        </button>
                    </div>
                </div>

                {/* Period Export Buttons */}
                <div className="bg-slate-900/40 border border-white/5 rounded-xl p-4">
                    <div className="flex items-center gap-2 mb-3">
                        <FileSpreadsheet className="h-3.5 w-3.5 text-slate-400" />
                        <span className="text-xs text-slate-400 font-bold uppercase tracking-wider">Schnell-Export</span>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                        {/* Diese Woche */}
                        <div className="bg-slate-800/60 border border-slate-700/50 rounded-lg overflow-hidden">
                            <div className="px-3 py-2 text-xs font-medium text-slate-300 text-center border-b border-slate-700/30">Diese Woche</div>
                            <div className="flex">
                                <button onClick={() => exportExcel("week", 0)} className="flex-1 flex items-center justify-center gap-1.5 px-2 py-2 text-[11px] text-green-400 hover:bg-green-500/10 transition-colors border-r border-slate-700/30">
                                    <Download className="h-3 w-3" /> Excel
                                </button>
                                <button
                                    onClick={() => sendEmail("week", 0)}
                                    disabled={sendingEmail === "week-0"}
                                    className="flex-1 flex items-center justify-center gap-1.5 px-2 py-2 text-[11px] text-blue-400 hover:bg-blue-500/10 transition-colors disabled:opacity-50"
                                >
                                    {sendingEmail === "week-0" ? <Loader2 className="h-3 w-3 animate-spin" /> : emailSent === "week-0" ? <Check className="h-3 w-3 text-green-400" /> : <Mail className="h-3 w-3" />}
                                    {emailSent === "week-0" ? "Gesendet!" : "Email"}
                                </button>
                            </div>
                        </div>
                        {/* Letzte Woche */}
                        <div className="bg-slate-800/60 border border-slate-700/50 rounded-lg overflow-hidden">
                            <div className="px-3 py-2 text-xs font-medium text-slate-300 text-center border-b border-slate-700/30">Letzte Woche</div>
                            <div className="flex">
                                <button onClick={() => exportExcel("week", -1)} className="flex-1 flex items-center justify-center gap-1.5 px-2 py-2 text-[11px] text-green-400 hover:bg-green-500/10 transition-colors border-r border-slate-700/30">
                                    <Download className="h-3 w-3" /> Excel
                                </button>
                                <button
                                    onClick={() => sendEmail("week", -1)}
                                    disabled={sendingEmail === "week--1"}
                                    className="flex-1 flex items-center justify-center gap-1.5 px-2 py-2 text-[11px] text-blue-400 hover:bg-blue-500/10 transition-colors disabled:opacity-50"
                                >
                                    {sendingEmail === "week--1" ? <Loader2 className="h-3 w-3 animate-spin" /> : emailSent === "week--1" ? <Check className="h-3 w-3 text-green-400" /> : <Mail className="h-3 w-3" />}
                                    {emailSent === "week--1" ? "Gesendet!" : "Email"}
                                </button>
                            </div>
                        </div>
                        {/* Dieser Monat */}
                        <div className="bg-slate-800/60 border border-slate-700/50 rounded-lg overflow-hidden">
                            <div className="px-3 py-2 text-xs font-medium text-slate-300 text-center border-b border-slate-700/30">Dieser Monat</div>
                            <div className="flex">
                                <button onClick={() => exportExcel("month", 0)} className="flex-1 flex items-center justify-center gap-1.5 px-2 py-2 text-[11px] text-green-400 hover:bg-green-500/10 transition-colors border-r border-slate-700/30">
                                    <Download className="h-3 w-3" /> Excel
                                </button>
                                <button
                                    onClick={() => sendEmail("month", 0)}
                                    disabled={sendingEmail === "month-0"}
                                    className="flex-1 flex items-center justify-center gap-1.5 px-2 py-2 text-[11px] text-blue-400 hover:bg-blue-500/10 transition-colors disabled:opacity-50"
                                >
                                    {sendingEmail === "month-0" ? <Loader2 className="h-3 w-3 animate-spin" /> : emailSent === "month-0" ? <Check className="h-3 w-3 text-green-400" /> : <Mail className="h-3 w-3" />}
                                    {emailSent === "month-0" ? "Gesendet!" : "Email"}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Entry Rows */}
                {entries.map((entry) => (
                    <div key={entry.id} className="group bg-slate-900/40 border border-white/5 rounded-xl px-5 py-3 hover:border-amber-500/10 transition-all">
                        <div className="flex items-start justify-between">
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 mb-1">
                                    <span className="text-sm font-medium text-white truncate">{entry.description || "Kein Titel"}</span>
                                    {entry.hauptleistung && (
                                        <span className="text-[10px] px-1.5 py-0.5 bg-amber-500/20 text-amber-400 rounded shrink-0">HL</span>
                                    )}
                                    {entry.ons && entry.ons !== "0" && (
                                        <span className="text-[10px] px-1.5 py-0.5 bg-green-500/20 text-green-400 rounded shrink-0">ONS</span>
                                    )}
                                </div>
                                <div className="flex items-center gap-3 text-xs text-slate-500">
                                    {entry.project_name && <span className="text-cyan-400/70">{entry.project_name}</span>}
                                    {entry.work_package_name && <span>→ {entry.work_package_name}</span>}
                                    {entry.feature_name && (
                                        <span className="flex items-center gap-1">
                                            → <Target className="h-2.5 w-2.5 text-purple-400" />
                                            <span className="text-purple-400">{entry.feature_name}</span>
                                            {entry.feature_budget_hours && entry.feature_budget_hours > 0 && (() => {
                                                const used = entry.feature_used_hours || 0;
                                                const budget = entry.feature_budget_hours;
                                                const overBudget = used > budget;
                                                return (
                                                    <span className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                                                        overBudget ? 'bg-red-500/20 text-red-400' : 'bg-purple-500/15 text-purple-400/70'
                                                    }`}>
                                                        {overBudget && '⚠ '}{used.toFixed(1)}/{budget}h
                                                    </span>
                                                );
                                            })()}
                                        </span>
                                    )}
                                    {entry.internal_note && <span className="text-slate-600 italic truncate max-w-[200px]">📝 {entry.internal_note}</span>}
                                </div>
                            </div>
                            <div className="text-right flex items-center gap-3 shrink-0">
                                <div>
                                    <p className="text-sm font-mono text-slate-300">
                                        {formatDuration(entry.duration_minutes)}
                                    </p>
                                    <p className="text-[10px] text-slate-600">
                                        {new Date(entry.start_time).toLocaleDateString("de-DE")} · {new Date(entry.start_time).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}
                                    </p>
                                </div>
                                <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-all">
                                    <button
                                        onClick={() => openEdit(entry)}
                                        className="text-slate-500 hover:text-amber-400 p-1.5 rounded-lg hover:bg-amber-400/10 transition-colors"
                                        title="Bearbeiten"
                                    >
                                        <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                        onClick={() => setDeleteId(entry.id)}
                                        className="text-slate-500 hover:text-red-400 p-1.5 rounded-lg hover:bg-red-400/10 transition-colors"
                                        title="Löschen"
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                </div>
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
