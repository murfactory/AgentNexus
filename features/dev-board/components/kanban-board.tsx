"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useSession } from "next-auth/react";
import { KanbanLane } from "./kanban-lane";
import { CardDetailDrawer } from "./card-detail-drawer";
import { BoardConfigDialog } from "./board-config-dialog";
import { RefreshCw, Settings, Loader2, AlertCircle, Clock, User, LayoutGrid, LayoutList, Filter, Check, ChevronDown, Minimize2 } from "lucide-react";

export interface BoardCard {
    id: string;
    user_id: string;
    devops_project: string;
    work_item_id: number;
    work_item_type: string | null;
    title: string | null;
    description: string | null;
    priority: number;
    assigned_to: string | null;
    area_path: string | null;
    iteration_path: string | null;
    lane: string;
    lane_order: number;
    ai_analysis: string | null;
    ai_analyzed_at: string | null;
    repo_url: string | null;
    local_repo_path: string | null;
    base_branch: string;
    target_branch: string | null;
    automation_status: string | null;
    automation_log: string | null;
    automation_started: string | null;
    automation_finished: string | null;
    pr_url: string | null;
    reviewer_email: string | null;
    auto_development: boolean;
    devops_state: string | null;
    customer_contact: string | null;
    consultant_contact: string | null;
    developer_contact: string | null;
    last_synced_at: string | null;
    created_at: string;
    updated_at: string;
}

export interface BoardConfig {
    watched_projects: string[];
    watched_work_item_types: string[];
    project_repo_map: Record<string, {
        repoUrl: string;
        localPath: string;
        baseBranch?: string;
        patSecret?: string;
        knowledgeIndex?: string;
        environments?: {
            test?: { branch: string; workflow?: string; url?: string };
            uat?: { branch: string; workflow?: string; url?: string };
            prod?: { branch: string; workflow?: string; url?: string };
        };
    }>;
    cron_enabled: boolean;
    cron_interval_min: number;
    auto_analyze: boolean;
    auto_start: boolean;
    default_reviewer: string | null;
}

const LANES = [
    { id: "design", title: "Design", color: "slate", description: "Konzeption & Anforderungen" },
    { id: "analysis", title: "Analyse", color: "amber", description: "KI prüft Vollständigkeit" },
    { id: "approval", title: "Approval", color: "orange", description: "Kunde gibt Freigabe" },
    { id: "coding", title: "Coding", color: "cyan", description: "Claude Code programmiert" },
    { id: "code_review", title: "Code Review", color: "indigo", description: "Review Agent prüft" },
    { id: "optimizing", title: "Optimizing", color: "rose", description: "Fehleranalyse im Dialog" },
    { id: "consultant_test", title: "Berater Test", color: "purple", description: "Berater testet in TEST" },
    { id: "failed_consultant", title: "Failed Consultant", color: "red", description: "Berater hat Fehler gefunden" },
    { id: "customer_test", title: "Kunden Test", color: "pink", description: "Kunde testet in UAT" },
    { id: "failed_customer", title: "Failed Customer", color: "red", description: "Kunde hat Fehler gefunden" },
    { id: "go_live", title: "Go Live", color: "emerald", description: "Deployment auf PROD" },
    { id: "done", title: "Done", color: "green", description: "Abgeschlossen" },
] as const;

// Step label for lane header: main-flow lanes get numbered 1..N; "failed_*"
// lanes are side-branches off the main flow and get the ↳ glyph instead.
const MAIN_FLOW_LANE_IDS = LANES.filter(l => !l.id.startsWith("failed_")).map(l => l.id);
function laneStepLabel(laneId: string): string {
    if (laneId.startsWith("failed_")) return "↩";
    const idx = MAIN_FLOW_LANE_IDS.indexOf(laneId as typeof MAIN_FLOW_LANE_IDS[number]);
    return idx >= 0 ? `${idx + 1}.` : "";
}

// Divisors of n that are ≥ 2 and < n. For prime-ish lane counts the list is
// empty and the caller falls back to the ideal column count (accepting a
// jagged last row rather than collapsing to 1 column).
function divisorsBetween(n: number): number[] {
    const out: number[] = [];
    for (let i = 2; i < n; i++) if (n % i === 0) out.push(i);
    return out;
}

// Pick a column count close to `idealCols` that divides `laneCount` evenly,
// so every row has the same number of lanes. If no suitable divisor exists
// (e.g. prime lane counts), fall back to ideal to avoid a single huge column.
function chooseBalancedCols(laneCount: number, idealCols: number): number {
    if (laneCount <= 1) return Math.max(1, laneCount);
    const ideal = Math.max(1, Math.min(idealCols, laneCount));
    if (ideal === laneCount) return laneCount;
    const divs = divisorsBetween(laneCount);
    if (divs.length === 0) return ideal;
    let best = divs[0];
    let bestDiff = Math.abs(best - ideal);
    for (const d of divs) {
        const diff = Math.abs(d - ideal);
        if (diff < bestDiff) { best = d; bestDiff = diff; }
    }
    return best;
}

const MIN_LANE_HEIGHT_PX = 180;
const MIN_LANE_WIDTH_PX = 300;

export function KanbanBoard() {
    const { data: session } = useSession();
    const [cards, setCards] = useState<BoardCard[]>([]);
    const [config, setConfig] = useState<BoardConfig | null>(null);
    const [selectedCard, setSelectedCard] = useState<BoardCard | null>(null);
    const [showConfig, setShowConfig] = useState(false);
    const [syncing, setSyncing] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [draggedCard, setDraggedCard] = useState<string | null>(null);
    const [onlyMyTickets, setOnlyMyTickets] = useState(false);
    // Default to vertical for first-time users — horizontal view with many
    // lanes is dense and benefits from the user opting in explicitly.
    const [layout, setLayout] = useState<"horizontal" | "vertical">("vertical");
    const [horizontalRows, setHorizontalRows] = useState<"auto" | 1 | 2 | 3 | 4 | 6>("auto");
    const [rowsMenuOpen, setRowsMenuOpen] = useState(false);
    const rowsMenuRef = useRef<HTMLDivElement>(null);
    const [visibleLanes, setVisibleLanes] = useState<Set<string>>(() => new Set(LANES.map(l => l.id)));
    const [laneFilterOpen, setLaneFilterOpen] = useState(false);
    const laneFilterRef = useRef<HTMLDivElement>(null);
    const [compactMode, setCompactMode] = useState(false);
    // Measure the grid container to pick a balanced column count in auto mode
    const [gridEl, setGridEl] = useState<HTMLDivElement | null>(null);
    const [gridWidth, setGridWidth] = useState(0);

    // Persist layout + visible lanes in localStorage so the user's choice sticks across reloads
    useEffect(() => {
        try {
            const savedLayout = localStorage.getItem("devBoard.layout");
            if (savedLayout === "horizontal" || savedLayout === "vertical") setLayout(savedLayout);
            const savedRows = localStorage.getItem("devBoard.horizontalRows");
            if (savedRows === "auto") setHorizontalRows("auto");
            else if (savedRows && /^[12346]$/.test(savedRows)) {
                setHorizontalRows(Number(savedRows) as 1 | 2 | 3 | 4 | 6);
            }
            const savedLanes = localStorage.getItem("devBoard.visibleLanes");
            if (savedLanes) {
                const parsed = JSON.parse(savedLanes);
                if (Array.isArray(parsed) && parsed.length > 0) setVisibleLanes(new Set(parsed));
            }
            const savedCompact = localStorage.getItem("devBoard.compactMode");
            if (savedCompact === "true") setCompactMode(true);
        } catch {}
    }, []);
    useEffect(() => { try { localStorage.setItem("devBoard.layout", layout); } catch {} }, [layout]);
    useEffect(() => { try { localStorage.setItem("devBoard.horizontalRows", String(horizontalRows)); } catch {} }, [horizontalRows]);
    useEffect(() => { try { localStorage.setItem("devBoard.visibleLanes", JSON.stringify([...visibleLanes])); } catch {} }, [visibleLanes]);
    useEffect(() => { try { localStorage.setItem("devBoard.compactMode", String(compactMode)); } catch {} }, [compactMode]);

    // Observe grid container width for the auto-balance calculation
    useEffect(() => {
        if (!gridEl) return;
        setGridWidth(gridEl.clientWidth);
        const ro = new ResizeObserver(entries => {
            for (const entry of entries) setGridWidth(entry.contentRect.width);
        });
        ro.observe(gridEl);
        return () => ro.disconnect();
    }, [gridEl]);

    // Close lane filter popover when clicking outside
    useEffect(() => {
        if (!laneFilterOpen) return;
        function onClick(e: MouseEvent) {
            if (laneFilterRef.current && !laneFilterRef.current.contains(e.target as Node)) {
                setLaneFilterOpen(false);
            }
        }
        document.addEventListener("mousedown", onClick);
        return () => document.removeEventListener("mousedown", onClick);
    }, [laneFilterOpen]);

    // Close rows menu when clicking outside
    useEffect(() => {
        if (!rowsMenuOpen) return;
        function onClick(e: MouseEvent) {
            if (rowsMenuRef.current && !rowsMenuRef.current.contains(e.target as Node)) {
                setRowsMenuOpen(false);
            }
        }
        document.addEventListener("mousedown", onClick);
        return () => document.removeEventListener("mousedown", onClick);
    }, [rowsMenuOpen]);

    const toggleLane = (laneId: string) => {
        setVisibleLanes(prev => {
            const next = new Set(prev);
            if (next.has(laneId)) next.delete(laneId); else next.add(laneId);
            // Never allow an empty filter — fall back to all lanes
            return next.size === 0 ? new Set(LANES.map(l => l.id)) : next;
        });
    };

    const lanesToRender = useMemo(() => LANES.filter(l => visibleLanes.has(l.id)), [visibleLanes]);

    const myEmail = session?.user?.email?.toLowerCase() || "";
    const myName = (session?.user?.name || "").toLowerCase();

    const isMyCard = (card: BoardCard) => {
        if (!myEmail && !myName) return false;
        const fields = [
            card.assigned_to,
            card.consultant_contact,
            card.developer_contact,
            card.customer_contact,
            card.reviewer_email,
        ].filter(Boolean).map(v => (v || "").toLowerCase());
        return fields.some(f =>
            (myEmail && f.includes(myEmail)) ||
            (myName && myName.length > 2 && f.includes(myName))
        );
    };

    const filteredCards = useMemo(() => {
        let result = cards;
        // Apply work item type filter from config (hides cards synced before the
        // filter was tightened — the WIQL filter only gates future syncs)
        const typeFilter = config?.watched_work_item_types || [];
        if (typeFilter.length > 0) {
            const allowed = new Set(typeFilter);
            result = result.filter(c => c.work_item_type && allowed.has(c.work_item_type));
        }
        if (onlyMyTickets) result = result.filter(isMyCard);
        return result;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cards, onlyMyTickets, myEmail, myName, config?.watched_work_item_types]);

    const myCardCount = useMemo(() => cards.filter(isMyCard).length, [cards, myEmail, myName]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchCards = useCallback(async () => {
        try {
            const res = await fetch("/api/dev-board/cards");
            const data = await res.json();
            setCards(data.cards || []);
        } catch (err: any) {
            // Network error — don't block the UI
            console.warn("Cards fetch failed:", err.message);
            setCards([]);
        }
    }, []);

    const fetchConfig = useCallback(async () => {
        try {
            const res = await fetch("/api/dev-board/config");
            const data = await res.json();
            // Always use the config from response, even on non-ok (server returns defaults)
            if (data.config) {
                setConfig(data.config);
            }
        } catch (err: any) {
            // Network error — use client-side defaults silently
            console.warn("Config fetch failed, using defaults:", err.message);
            setConfig({
                watched_projects: [],
                watched_work_item_types: [],
                project_repo_map: {},
                cron_enabled: false,
                cron_interval_min: 15,
                auto_analyze: true,
                auto_start: false,
                default_reviewer: null,
            });
        }
    }, []);

    useEffect(() => {
        Promise.all([fetchCards(), fetchConfig()]).finally(() => setLoading(false));
    }, [fetchCards, fetchConfig]);

    // Poll for running automations every 5 seconds
    const pollingRef = useRef<NodeJS.Timeout | null>(null);
    useEffect(() => {
        const hasRunning = cards.some(c => c.automation_status === 'running');
        if (hasRunning && !pollingRef.current) {
            pollingRef.current = setInterval(() => {
                fetchCards();
            }, 5000);
        } else if (!hasRunning && pollingRef.current) {
            clearInterval(pollingRef.current);
            pollingRef.current = null;
        }
        return () => {
            if (pollingRef.current) clearInterval(pollingRef.current);
        };
    }, [cards, fetchCards]);

    // Periodic DevOps sync while the tab is open, driven by config.cron_enabled/cron_interval_min.
    // Skips if config is off or interval is invalid. Minimum interval clamped to 1 min to avoid
    // accidentally hammering the DevOps API.
    const syncingRef = useRef(false);
    useEffect(() => { syncingRef.current = syncing; }, [syncing]);
    useEffect(() => {
        if (!config?.cron_enabled) return;
        const minutes = Math.max(1, config.cron_interval_min || 15);
        const intervalMs = minutes * 60 * 1000;
        const id = setInterval(() => {
            if (document.visibilityState !== "visible") return;
            if (syncingRef.current) return;
            handleSync();
        }, intervalMs);
        return () => clearInterval(id);
        // handleSync is stable enough for this scope; we only care about config changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [config?.cron_enabled, config?.cron_interval_min]);

    // Refresh on tab focus when the last sync is stale (>60s old). Keeps the board up-to-date
    // when the user comes back from another tab without hitting DevOps on every focus event.
    useEffect(() => {
        function onVisible() {
            if (document.visibilityState !== "visible") return;
            if (syncingRef.current) return;
            const age = Date.now() - lastSyncAtRef.current;
            if (age < 60_000) return;
            handleSync();
        }
        document.addEventListener("visibilitychange", onVisible);
        return () => document.removeEventListener("visibilitychange", onVisible);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const lastSyncAtRef = useRef<number>(0);
    const handleSync = async () => {
        setSyncing(true);
        setError(null);
        try {
            const res = await fetch("/api/dev-board/sync", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({}),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Sync failed");
            setCards(data.cards || []);
            lastSyncAtRef.current = Date.now();
        } catch (err: any) {
            setError(err.message);
        } finally {
            setSyncing(false);
        }
    };

    const handleMoveCard = async (cardId: string, targetLane: string) => {
        // Optimistic update
        setCards(prev => prev.map(c => c.id === cardId ? { ...c, lane: targetLane } : c));

        try {
            const res = await fetch(`/api/dev-board/cards/${cardId}/move`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ lane: targetLane }),
            });
            if (!res.ok) {
                // Revert on error
                await fetchCards();
                return;
            }
            // Surface DevOps-sync failures so the user notices the drag didn't
            // propagate to the work item state (next sync would otherwise revert it).
            const data = await res.json().catch(() => null);
            if (data?.devopsSyncError) {
                setError(`Lane geändert, aber DevOps-State konnte nicht gesetzt werden: ${data.devopsSyncError}`);
                // Refresh to reflect real DevOps state
                await fetchCards();
            }
        } catch {
            await fetchCards();
        }
    };

    const handleAnalyze = async (cardId: string) => {
        try {
            const res = await fetch(`/api/dev-board/cards/${cardId}/analyze`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Analysis failed");
            await fetchCards();
            if (data.card) setSelectedCard(data.card);
        } catch (err: any) {
            setError(err.message);
        }
    };

    const handleAutomate = async (cardId: string) => {
        try {
            const res = await fetch(`/api/dev-board/cards/${cardId}/automate`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Automation failed");
            await fetchCards();
            if (data.card) setSelectedCard(data.card);
        } catch (err: any) {
            setError(err.message);
        }
    };

    const handleDragStart = (cardId: string) => {
        setDraggedCard(cardId);
    };

    const handleDragEnd = () => {
        setDraggedCard(null);
    };

    const handleDrop = (targetLane: string) => {
        if (draggedCard) {
            handleMoveCard(draggedCard, targetLane);
            setDraggedCard(null);
        }
    };

    const handleCronTick = async () => {
        setSyncing(true);
        setError(null);
        try {
            const res = await fetch("/api/dev-board/cron/tick", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Cron tick failed");
            await fetchCards();
        } catch (err: any) {
            setError(err.message);
        } finally {
            setSyncing(false);
        }
    };

    const handleConfigSave = async (newConfig: Partial<BoardConfig>) => {
        try {
            const res = await fetch("/api/dev-board/config", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(newConfig),
            });
            if (!res.ok) throw new Error("Failed to save config");
            const data = await res.json();
            setConfig(data.config);
            setShowConfig(false);
            // Kick off a sync so new filter/project selections are reflected immediately
            handleSync();
        } catch (err: any) {
            setError(err.message);
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center h-64">
                <Loader2 className="h-8 w-8 animate-spin text-cyan-400" />
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {/* Toolbar */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <button
                        onClick={handleSync}
                        disabled={syncing}
                        className="flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-600/20 border border-cyan-500/30 text-cyan-300 hover:bg-cyan-600/30 hover:border-cyan-400/50 transition-all text-sm font-medium disabled:opacity-50"
                    >
                        <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
                        {syncing ? "Synchronisiere..." : "DevOps Sync"}
                    </button>
                    <button
                        onClick={handleCronTick}
                        disabled={syncing}
                        className="flex items-center gap-2 px-3 py-2 rounded-lg bg-purple-600/15 border border-purple-500/25 text-purple-300 hover:bg-purple-600/25 transition-all text-sm disabled:opacity-50"
                        title="Cron Tick: Sync + Auto-Analyse + Status-Check"
                    >
                        <Clock className="h-4 w-4" />
                        Cron Tick
                    </button>
                    {config && config.watched_projects.length > 0 && (
                        <span className="text-xs text-slate-500">
                            {config.watched_projects.length} Projekt(e) überwacht
                        </span>
                    )}
                    <button
                        onClick={() => setOnlyMyTickets(v => !v)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border transition-all text-sm ${
                            onlyMyTickets
                                ? 'bg-emerald-600/20 border-emerald-500/30 text-emerald-300'
                                : 'bg-slate-800/50 border-white/5 text-slate-400 hover:text-white hover:bg-slate-700/50'
                        }`}
                        title="Nur Tickets wo du als Berater, Entwickler, Kunde oder Reviewer beteiligt bist"
                    >
                        <User className="h-4 w-4" />
                        {onlyMyTickets ? 'Meine Tickets' : 'Alle Tickets'}
                        {myCardCount > 0 && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900/50">{myCardCount}</span>
                        )}
                    </button>
                </div>
                <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">
                        {filteredCards.length} Karte(n){onlyMyTickets && ` / ${cards.length}`}
                    </span>
                    {/* Lane filter */}
                    <div className="relative" ref={laneFilterRef}>
                        <button
                            onClick={() => setLaneFilterOpen(v => !v)}
                            className={`flex items-center gap-2 px-3 py-2 rounded-lg border transition-all text-sm ${
                                visibleLanes.size < LANES.length
                                    ? 'bg-emerald-600/20 border-emerald-500/30 text-emerald-300'
                                    : 'bg-slate-800/50 border-slate-700/50 text-slate-400 hover:text-white hover:bg-slate-700/50'
                            }`}
                            title="Sichtbare Status filtern"
                        >
                            <Filter className="h-4 w-4" />
                            Status
                            {visibleLanes.size < LANES.length && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900/50">{visibleLanes.size}/{LANES.length}</span>
                            )}
                        </button>
                        {laneFilterOpen && (
                            <div className="absolute right-0 mt-1 w-56 bg-slate-900 border border-slate-700 rounded-lg shadow-xl z-40 py-1">
                                <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800">
                                    <span className="text-xs text-slate-500">Sichtbare Status</span>
                                    <button
                                        onClick={() => setVisibleLanes(new Set(LANES.map(l => l.id)))}
                                        className="text-xs text-cyan-400 hover:text-cyan-300"
                                    >Alle</button>
                                </div>
                                {LANES.map(l => {
                                    const checked = visibleLanes.has(l.id);
                                    return (
                                        <label key={l.id} className="flex items-center gap-2 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 cursor-pointer">
                                            <span className={`inline-flex h-4 w-4 items-center justify-center rounded border ${checked ? 'bg-cyan-600 border-cyan-500' : 'border-slate-600'}`}>
                                                {checked && <Check className="h-3 w-3 text-white" />}
                                            </span>
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={() => toggleLane(l.id)}
                                                className="sr-only"
                                            />
                                            <span>{l.title}</span>
                                        </label>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                    {/* Layout toggle */}
                    <div className="flex items-center rounded-lg border border-slate-700/50 bg-slate-800/50 p-0.5">
                        <div className="relative flex items-center" ref={rowsMenuRef}>
                            <button
                                onClick={() => setLayout("horizontal")}
                                className={`flex items-center gap-1 pl-2 pr-1.5 py-1.5 rounded-l-md text-sm transition-all ${layout === "horizontal" ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'}`}
                                title={`Spalten nebeneinander${layout === "horizontal" ? ` (${horizontalRows === "auto" ? "Auto" : `${horizontalRows} Zeile${horizontalRows === 1 ? "" : "n"}`})` : ""}`}
                            >
                                <LayoutGrid className="h-4 w-4" />
                            </button>
                            <button
                                onClick={() => { setLayout("horizontal"); setRowsMenuOpen(v => !v); }}
                                className={`flex items-center px-1 py-1.5 rounded-r-md text-sm transition-all ${layout === "horizontal" ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'}`}
                                title="Anzahl Zeilen wählen"
                            >
                                <ChevronDown className="h-3 w-3" />
                            </button>
                            {rowsMenuOpen && (
                                <div className="absolute right-0 top-full mt-1 w-40 bg-slate-900 border border-slate-700 rounded-lg shadow-xl z-40 py-1">
                                    <div className="px-3 py-1.5 text-xs text-slate-500 border-b border-slate-800">Zeilen</div>
                                    {(["auto", 1, 2, 3, 4, 6] as const).map(opt => {
                                        const selected = horizontalRows === opt;
                                        const label = opt === "auto" ? "Auto" : `${opt} Zeile${opt === 1 ? "" : "n"}`;
                                        return (
                                            <button
                                                key={String(opt)}
                                                onClick={() => { setHorizontalRows(opt); setRowsMenuOpen(false); }}
                                                className={`w-full flex items-center gap-2 px-3 py-1.5 text-sm text-left transition-colors ${selected ? 'bg-slate-800 text-white' : 'text-slate-300 hover:bg-slate-800'}`}
                                            >
                                                <span className="inline-flex h-4 w-4 items-center justify-center">
                                                    {selected && <Check className="h-3 w-3 text-cyan-400" />}
                                                </span>
                                                <span>{label}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                        <button
                            onClick={() => setLayout("vertical")}
                            className={`flex items-center gap-1 px-2 py-1.5 rounded-md text-sm transition-all ${layout === "vertical" ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'}`}
                            title="Spalten untereinander"
                        >
                            <LayoutList className="h-4 w-4" />
                        </button>
                    </div>
                    <button
                        onClick={() => setCompactMode(v => !v)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border transition-all text-sm ${
                            compactMode
                                ? 'bg-cyan-600/20 border-cyan-500/30 text-cyan-300'
                                : 'bg-slate-800/50 border-slate-700/50 text-slate-400 hover:text-white hover:bg-slate-700/50'
                        }`}
                        title="Karten kompakt darstellen (nur Titel & Symbole)"
                    >
                        <Minimize2 className="h-4 w-4" />
                        Kompakt
                    </button>
                    <button
                        onClick={() => setShowConfig(true)}
                        className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-800/50 border border-slate-700/50 text-slate-400 hover:text-white hover:bg-slate-700/50 transition-all text-sm"
                    >
                        <Settings className="h-4 w-4" />
                        Einstellungen
                    </button>
                </div>
            </div>

            {/* Error Banner */}
            {error && (
                <div className="flex items-center gap-2 px-4 py-3 rounded-lg bg-red-900/20 border border-red-500/30 text-red-300 text-sm">
                    <AlertCircle className="h-4 w-4 flex-shrink-0" />
                    <span>{error}</span>
                    <button onClick={() => setError(null)} className="ml-auto text-red-400 hover:text-red-200">&times;</button>
                </div>
            )}

            {/* Empty state */}
            {cards.length === 0 && !syncing && (
                <div className="text-center py-16 text-slate-500">
                    <p className="text-lg mb-2">Noch keine Karten auf dem Board</p>
                    <p className="text-sm mb-4">Konfiguriere deine DevOps-Projekte und synchronisiere deine Tickets.</p>
                    <div className="flex items-center justify-center gap-3">
                        <button
                            onClick={() => setShowConfig(true)}
                            className="px-4 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-700 transition-all text-sm"
                        >
                            Projekte konfigurieren
                        </button>
                        <button
                            onClick={handleSync}
                            className="px-4 py-2 rounded-lg bg-cyan-600/20 border border-cyan-500/30 text-cyan-300 hover:bg-cyan-600/30 transition-all text-sm"
                        >
                            Jetzt synchronisieren
                        </button>
                    </div>
                </div>
            )}

            {/* Kanban Board */}
            {cards.length > 0 && (() => {
                const isHorizontal = layout === "horizontal";
                const laneCount = Math.max(1, lanesToRender.length);
                // In auto mode, pick a column count that divides laneCount evenly so
                // every row has the same number of lanes (no 5+5+2 leftovers). The
                // ideal count is derived from the measured container width.
                const idealCols = Math.max(1, Math.floor((gridWidth || 1200) / MIN_LANE_WIDTH_PX));
                const cols = !isHorizontal
                    ? 1
                    : horizontalRows === "auto"
                        ? chooseBalancedCols(laneCount, idealCols)
                        : Math.ceil(laneCount / horizontalRows);
                const rows = !isHorizontal
                    ? laneCount
                    : horizontalRows === "auto"
                        ? Math.ceil(laneCount / cols)
                        : horizontalRows;
                const gridTemplateColumns = isHorizontal
                    ? `repeat(${cols}, minmax(0, 1fr))`
                    : undefined;
                // Enforce equal row heights via explicit grid-template-rows. Each row
                // has a floor of MIN_LANE_HEIGHT_PX so a single-card lane never gets
                // squeezed small enough to trigger an inner scrollbar; rows grow
                // together (1fr) to share available space above that floor.
                const gridTemplateRows = isHorizontal
                    ? `repeat(${rows}, minmax(${MIN_LANE_HEIGHT_PX}px, 1fr))`
                    : undefined;
                return (
                    <div
                        ref={setGridEl}
                        className={isHorizontal ? "grid gap-2 pb-4" : "flex flex-col gap-3 pb-4"}
                        style={isHorizontal ? { gridTemplateColumns, gridTemplateRows } : undefined}
                    >
                        {lanesToRender.map(lane => (
                            <KanbanLane
                                key={lane.id}
                                id={lane.id}
                                title={lane.title}
                                color={lane.color}
                                description={lane.description}
                                stepLabel={laneStepLabel(lane.id)}
                                cards={filteredCards.filter(c => c.lane === lane.id)}
                                orientation={layout}
                                compact={compactMode}
                                onCardClick={setSelectedCard}
                                onAnalyze={handleAnalyze}
                                onAutomate={handleAutomate}
                                onDragStart={handleDragStart}
                                onDragEnd={handleDragEnd}
                                onDrop={handleDrop}
                                isDragTarget={draggedCard !== null}
                            />
                        ))}
                    </div>
                );
            })()}

            {/* Card Detail Drawer */}
            {selectedCard && (
                <CardDetailDrawer
                    card={selectedCard}
                    config={config}
                    onClose={() => setSelectedCard(null)}
                    onAnalyze={handleAnalyze}
                    onAutomate={handleAutomate}
                    onMove={handleMoveCard}
                    onRefresh={fetchCards}
                />
            )}

            {/* Config Dialog */}
            {showConfig && (
                <BoardConfigDialog
                    config={config}
                    onSave={handleConfigSave}
                    onClose={() => setShowConfig(false)}
                />
            )}
        </div>
    );
}
