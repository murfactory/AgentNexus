"use client";

import { useEffect, useState, useCallback } from "react";
import { BarChart3, TrendingDown, TrendingUp, Clock, DollarSign, Users, Target, ChevronDown, AlertTriangle, ChevronRight, Loader2, RefreshCw } from "lucide-react";
import { MyUtilizationWidget } from "@/features/workspace/components/my-utilization-widget";

interface ProjectSummary {
    id: string;
    name: string;
    is_internal: boolean;
    budget_hours: number;
    budget_amount: number;
    used_hours: number;
    total_entries: number;
    remaining_hours: number | null;
    usage_percent: number | null;
}

interface PhaseData {
    phase: string;
    budget_hours: number;
    used_hours: number;
    wp_count: number;
}

interface TeamSplit {
    user_id: string;
    display_name: string;
    hours: number;
}

interface ProjectDashboard {
    project_id: string;
    project_name: string;
    budget_hours: number;
    budget_amount: number;
    is_internal: boolean;
    total_used_hours: number;
    total_entries: number;
    billable_hours: number;
    phases: PhaseData[];
    team_split: TeamSplit[];
}

const PHASE_LABELS: Record<string, { label: string; icon: string; color: string }> = {
    mobilization: { label: "Mobilisierung", icon: "🚀", color: "cyan" },
    design: { label: "Design", icon: "🎨", color: "purple" },
    implementation: { label: "Implementierung", icon: "⚙️", color: "amber" },
    deployment: { label: "Deployment", icon: "📦", color: "green" },
    ungrouped: { label: "Sonstige", icon: "📋", color: "slate" },
};

export function DashboardPanel() {
    const [projects, setProjects] = useState<ProjectSummary[]>([]);
    const [selectedProject, setSelectedProject] = useState<string | null>(null);
    const [dashboard, setDashboard] = useState<ProjectDashboard | null>(null);
    const [loading, setLoading] = useState(true);
    const [dashLoading, setDashLoading] = useState(false);

    const fetchProjects = useCallback(async () => {
        try {
            const res = await fetch("/api/workspace/dashboard?all=true");
            if (res.ok) setProjects(await res.json());
        } catch (e) { console.error(e); }
        finally { setLoading(false); }
    }, []);

    useEffect(() => { fetchProjects(); }, [fetchProjects]);

    const fetchDashboard = useCallback(async (projectId: string) => {
        setDashLoading(true);
        try {
            const res = await fetch(`/api/workspace/dashboard?projectId=${projectId}`);
            if (res.ok) setDashboard(await res.json());
        } catch (e) { console.error(e); }
        finally { setDashLoading(false); }
    }, []);

    useEffect(() => {
        if (selectedProject) fetchDashboard(selectedProject);
        else setDashboard(null);
    }, [selectedProject, fetchDashboard]);

    // KPI calculations
    const totalBudget = projects.reduce((s, p) => s + (p.budget_hours || 0), 0);
    const totalUsed = projects.reduce((s, p) => s + p.used_hours, 0);
    const totalRemaining = totalBudget - totalUsed;
    const activeProjects = projects.filter(p => !p.is_internal && p.budget_hours > 0);
    const criticalProjects = activeProjects.filter(p => (p.usage_percent || 0) > 85);

    if (loading) {
        return <div className="flex items-center justify-center h-64 text-slate-500"><Loader2 className="h-5 w-5 animate-spin mr-2" /> Lade Dashboard...</div>;
    }

    return (
        <div className="space-y-6 animate-fade-in-up">
            {/* Personal utilization widget (sourced from Resource Planner) */}
            <MyUtilizationWidget />

            {/* Global KPI Cards */}
            <div className="grid grid-cols-4 gap-4">
                <KPICard icon={<BarChart3 />} label="Aktive Projekte" value={activeProjects.length.toString()} color="blue" />
                <KPICard icon={<Clock />} label="Gesamt gebucht" value={`${totalUsed.toFixed(1)}h`} color="green" />
                <KPICard icon={<TrendingDown />} label="Restbudget" value={totalBudget > 0 ? `${totalRemaining.toFixed(1)}h` : "—"} color={totalRemaining < 0 ? "red" : "amber"} />
                <KPICard icon={<AlertTriangle />} label="Kritische Projekte" value={criticalProjects.length.toString()} color={criticalProjects.length > 0 ? "red" : "green"} subtitle="> 85% Budget" />
            </div>

            {/* Project Overview Grid */}
            <div className="premium-glass rounded-2xl overflow-hidden">
                <div className="px-6 py-4 border-b border-white/5 flex items-center justify-between">
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                        <Target className="h-4 w-4 text-amber-400" />
                        Projekte — Invertierte Budget-Übersicht
                    </h2>
                    <button onClick={fetchProjects} className="text-slate-500 hover:text-white p-1.5 transition-colors">
                        <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                </div>

                <div className="divide-y divide-white/5">
                    {projects.map((p) => {
                        const isSelected = selectedProject === p.id;
                        const pct = p.usage_percent || 0;
                        const remaining = p.remaining_hours;
                        const overBudget = remaining !== null && remaining < 0;

                        return (
                            <div key={p.id}>
                                <button
                                    onClick={() => setSelectedProject(isSelected ? null : p.id)}
                                    className={`w-full text-left px-6 py-4 hover:bg-white/5 transition-colors flex items-center gap-4 ${isSelected ? 'bg-white/5' : ''}`}
                                >
                                    {isSelected ? <ChevronDown className="h-4 w-4 text-amber-400 shrink-0" /> : <ChevronRight className="h-4 w-4 text-slate-600 shrink-0" />}

                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2">
                                            <span className="text-sm font-bold text-white">{p.name}</span>
                                            {p.is_internal && <span className="px-1.5 py-0.5 text-[9px] bg-purple-500/20 text-purple-400 rounded">Intern</span>}
                                            {overBudget && <span className="px-1.5 py-0.5 text-[9px] bg-red-500/20 text-red-400 rounded flex items-center gap-1"><AlertTriangle className="h-2.5 w-2.5" />Überzogen</span>}
                                        </div>
                                    </div>

                                    {p.budget_hours > 0 && (
                                        <div className="flex items-center gap-4 shrink-0">
                                            {/* Used */}
                                            <div className="text-right">
                                                <p className="text-xs text-slate-500">Verbraucht</p>
                                                <p className="text-sm font-bold text-white tabular-nums">{p.used_hours.toFixed(1)}h</p>
                                            </div>
                                            {/* Remaining (inverted) */}
                                            <div className="text-right">
                                                <p className="text-xs text-slate-500">Rest</p>
                                                <p className={`text-sm font-bold tabular-nums ${overBudget ? 'text-red-400' : 'text-green-400'}`}>
                                                    {remaining !== null ? `${remaining.toFixed(1)}h` : '—'}
                                                </p>
                                            </div>
                                            {/* Progress Bar */}
                                            <div className="w-28">
                                                <div className="flex items-center justify-between mb-1">
                                                    <span className="text-[10px] text-slate-500">{p.budget_hours}h</span>
                                                    <span className={`text-[10px] font-bold ${pct > 90 ? 'text-red-400' : pct > 70 ? 'text-amber-400' : 'text-green-400'}`}>{pct}%</span>
                                                </div>
                                                <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                                                    <div
                                                        className={`h-full rounded-full transition-all ${pct > 90 ? 'bg-red-500' : pct > 70 ? 'bg-amber-500' : 'bg-green-500'}`}
                                                        style={{ width: `${Math.min(100, pct)}%` }}
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                    {!p.budget_hours && (
                                        <span className="text-xs text-slate-600">{p.used_hours.toFixed(1)}h gebucht</span>
                                    )}
                                </button>

                                {/* Expanded Project Dashboard */}
                                {isSelected && (
                                    <div className="px-6 pb-6 bg-slate-950/30 border-t border-white/5">
                                        {dashLoading ? (
                                            <div className="flex items-center justify-center py-8 text-slate-500">
                                                <Loader2 className="h-4 w-4 animate-spin mr-2" /> Lade Projektdaten...
                                            </div>
                                        ) : dashboard ? (
                                            <div className="pt-4 space-y-5">
                                                {/* Phase Breakdown */}
                                                {dashboard.phases.length > 0 && (
                                                    <div>
                                                        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">Phasen-Übersicht</h3>
                                                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                                                            {dashboard.phases.map((phase) => {
                                                                const info = PHASE_LABELS[phase.phase] || PHASE_LABELS.ungrouped;
                                                                const phasePct = phase.budget_hours > 0 ? Math.min(100, (phase.used_hours / phase.budget_hours) * 100) : 0;
                                                                const phaseRemaining = phase.budget_hours - phase.used_hours;
                                                                const phaseOver = phaseRemaining < 0;
                                                                return (
                                                                    <div key={phase.phase} className={`bg-slate-900/60 border rounded-xl p-4 ${phaseOver ? 'border-red-500/30' : 'border-white/5'}`}>
                                                                        <div className="flex items-center gap-2 mb-2">
                                                                            <span className="text-lg">{info.icon}</span>
                                                                            <span className="text-xs font-bold text-white">{info.label}</span>
                                                                        </div>
                                                                        <div className="flex items-center justify-between mb-1">
                                                                            <span className="text-[10px] text-slate-500">{phase.used_hours.toFixed(1)} / {phase.budget_hours}h</span>
                                                                            <span className={`text-[10px] font-bold ${phaseOver ? 'text-red-400' : 'text-slate-400'}`}>
                                                                                Rest: {phaseRemaining.toFixed(1)}h
                                                                            </span>
                                                                        </div>
                                                                        <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                                                                            <div
                                                                                className={`h-full rounded-full ${phaseOver ? 'bg-red-500' : phasePct > 80 ? 'bg-amber-500' : 'bg-green-500'}`}
                                                                                style={{ width: `${Math.min(100, phasePct)}%` }}
                                                                            />
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                )}

                                                {/* Team Split */}
                                                {dashboard.team_split.length > 0 && (
                                                    <div>
                                                        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                                                            <Users className="h-3 w-3" /> Team-Aufteilung
                                                        </h3>
                                                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                                                            {dashboard.team_split.map((member) => {
                                                                const memberPct = dashboard.total_used_hours > 0 ? (member.hours / dashboard.total_used_hours) * 100 : 0;
                                                                return (
                                                                    <div key={member.user_id} className="bg-slate-900/40 border border-white/5 rounded-lg p-3">
                                                                        <div className="flex items-center justify-between mb-1.5">
                                                                            <span className="text-xs font-medium text-slate-300 truncate">{member.display_name}</span>
                                                                            <span className="text-xs font-bold text-white tabular-nums">{member.hours.toFixed(1)}h</span>
                                                                        </div>
                                                                        <div className="w-full h-1 bg-slate-800 rounded-full overflow-hidden">
                                                                            <div className="h-full rounded-full bg-cyan-500" style={{ width: `${memberPct}%` }} />
                                                                        </div>
                                                                        <span className="text-[10px] text-slate-600">{memberPct.toFixed(0)}% Anteil</span>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                )}

                                                {/* Summary KPIs */}
                                                <div className="grid grid-cols-3 gap-3">
                                                    <div className="bg-slate-900/40 border border-white/5 rounded-lg p-3 text-center">
                                                        <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Fakturierbar</p>
                                                        <p className="text-lg font-black text-green-400 tabular-nums">{dashboard.billable_hours.toFixed(1)}h</p>
                                                    </div>
                                                    <div className="bg-slate-900/40 border border-white/5 rounded-lg p-3 text-center">
                                                        <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Einträge</p>
                                                        <p className="text-lg font-black text-white tabular-nums">{dashboard.total_entries}</p>
                                                    </div>
                                                    <div className="bg-slate-900/40 border border-white/5 rounded-lg p-3 text-center">
                                                        <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Faktura-Quote</p>
                                                        <p className="text-lg font-black text-purple-400 tabular-nums">
                                                            {dashboard.total_used_hours > 0 ? ((dashboard.billable_hours / dashboard.total_used_hours) * 100).toFixed(0) : 0}%
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>
                                        ) : null}
                                    </div>
                                )}
                            </div>
                        );
                    })}

                    {projects.length === 0 && (
                        <div className="text-center py-12 text-slate-500">
                            <BarChart3 className="h-12 w-12 mx-auto mb-3 opacity-20" />
                            <p className="text-sm">Keine Projekte vorhanden</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

function KPICard({ icon, label, value, color, subtitle }: { icon: React.ReactNode; label: string; value: string; color: string; subtitle?: string }) {
    const colors: Record<string, { bg: string; text: string; icon: string }> = {
        blue: { bg: "bg-blue-500/5 group-hover:bg-blue-500/10", text: "text-blue-300", icon: "bg-blue-500/20 text-blue-400" },
        green: { bg: "bg-green-500/5 group-hover:bg-green-500/10", text: "text-green-300", icon: "bg-green-500/20 text-green-400" },
        amber: { bg: "bg-amber-500/5 group-hover:bg-amber-500/10", text: "text-amber-300", icon: "bg-amber-500/20 text-amber-400" },
        red: { bg: "bg-red-500/5 group-hover:bg-red-500/10", text: "text-red-300", icon: "bg-red-500/20 text-red-400" },
        purple: { bg: "bg-purple-500/5 group-hover:bg-purple-500/10", text: "text-purple-300", icon: "bg-purple-500/20 text-purple-400" },
    };
    const c = colors[color] || colors.blue;

    return (
        <div className="premium-glass p-5 relative overflow-hidden group">
            <div className={`absolute inset-0 ${c.bg} transition-colors`} />
            <div className="relative z-10">
                <div className="flex items-center gap-2 mb-3">
                    <div className={`p-1.5 rounded-lg ${c.icon}`}>
                        <span className="h-3.5 w-3.5 block">{icon}</span>
                    </div>
                    <span className={`text-[10px] uppercase font-black tracking-widest ${c.text}`}>{label}</span>
                </div>
                <div className="text-3xl font-black text-white tabular-nums tracking-tighter">{value}</div>
                {subtitle && <p className="text-[10px] text-slate-600 mt-1">{subtitle}</p>}
            </div>
        </div>
    );
}
