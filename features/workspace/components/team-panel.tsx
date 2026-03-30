"use client";

import { useEffect, useState, useCallback } from "react";
import { Users, Clock, TrendingUp, Plus, Trash2, Loader2, ChevronLeft, ChevronRight, BarChart3, Target, AlertTriangle } from "lucide-react";

interface TeamMember {
    id: number;
    user_email: string;
    display_name: string;
    weekly_capacity_hours: number;
    is_active: boolean;
    team_role: string;
    hourly_rate: number;
}

interface WorkloadEntry {
    user_id: string;
    display_name: string;
    weekly_capacity_hours: number;
    total_hours: number;
    billable_hours: number;
    entry_count: number;
}

interface CapacityPlan {
    id: number;
    team_member_id: number;
    project_id: number;
    month: string;
    planned_hours: number;
    member_name?: string;
    member_email?: string;
    project_name?: string;
}

interface Project {
    id: number;
    name: string;
}

export function TeamPanel() {
    const [members, setMembers] = useState<TeamMember[]>([]);
    const [workload, setWorkload] = useState<WorkloadEntry[]>([]);
    const [capacityPlans, setCapacityPlans] = useState<CapacityPlan[]>([]);
    const [projects, setProjects] = useState<Project[]>([]);
    const [loading, setLoading] = useState(true);
    const [view, setView] = useState<"workload" | "capacity" | "members">("workload");
    const [monthOffset, setMonthOffset] = useState(0);

    // Add member form
    const [showAddMember, setShowAddMember] = useState(false);
    const [addEmail, setAddEmail] = useState("");
    const [addName, setAddName] = useState("");
    const [addHours, setAddHours] = useState(40);
    const [addRole, setAddRole] = useState("consultant");
    const [addRate, setAddRate] = useState(0);

    // Capacity plan form
    const [addCapMemberId, setAddCapMemberId] = useState<number | null>(null);
    const [addCapProjectId, setAddCapProjectId] = useState<number | null>(null);
    const [addCapHours, setAddCapHours] = useState(0);

    const getMonthRange = useCallback(() => {
        const now = new Date();
        const start = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
        const end = new Date(now.getFullYear(), now.getMonth() + monthOffset, 0, 23, 59, 59, 999);
        // For month end
        end.setMonth(start.getMonth() + 1);
        end.setDate(0);
        end.setHours(23, 59, 59, 999);
        return { start, end, monthStr: start.toLocaleDateString("de-DE", { month: "long", year: "numeric" }) };
    }, [monthOffset]);

    const getCapacityRange = useCallback(() => {
        const now = new Date();
        const from = new Date(now.getFullYear(), now.getMonth(), 1);
        const to = new Date(now.getFullYear(), now.getMonth() + 6, 0);
        return {
            from: from.toISOString().split("T")[0],
            to: to.toISOString().split("T")[0],
            months: Array.from({ length: 6 }, (_, i) => {
                const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
                return { date: d.toISOString().split("T")[0], label: d.toLocaleDateString("de-DE", { month: "short", year: "2-digit" }) };
            })
        };
    }, []);

    const fetchAll = useCallback(async () => {
        try {
            const [membersRes, projectsRes] = await Promise.all([
                fetch("/api/workspace/team?action=members"),
                fetch("/api/workspace/projects"),
            ]);
            if (membersRes.ok) setMembers(await membersRes.json());
            if (projectsRes.ok) setProjects(await projectsRes.json());
        } catch (e) { console.error(e); }
        finally { setLoading(false); }
    }, []);

    const fetchWorkload = useCallback(async () => {
        const { start, end } = getMonthRange();
        try {
            const res = await fetch(`/api/workspace/team?action=workload&from=${start.toISOString()}&to=${end.toISOString()}`);
            if (res.ok) setWorkload(await res.json());
        } catch (e) { console.error(e); }
    }, [getMonthRange]);

    const fetchCapacity = useCallback(async () => {
        const { from, to } = getCapacityRange();
        try {
            const res = await fetch(`/api/workspace/capacity?from=${from}&to=${to}`);
            if (res.ok) setCapacityPlans(await res.json());
        } catch (e) { console.error(e); }
    }, [getCapacityRange]);

    useEffect(() => { fetchAll(); }, [fetchAll]);
    useEffect(() => { if (view === "workload") fetchWorkload(); }, [view, fetchWorkload]);
    useEffect(() => { if (view === "capacity") fetchCapacity(); }, [view, fetchCapacity]);

    const addMember = async () => {
        if (!addEmail || !addName) return;
        await fetch("/api/workspace/team", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: addEmail, displayName: addName, weeklyHours: addHours, teamRole: addRole, hourlyRate: addRate }),
        });
        setShowAddMember(false);
        setAddEmail("");
        setAddName("");
        fetchAll();
    };

    const removeMember = async (id: number) => {
        if (!confirm("Team-Mitglied deaktivieren?")) return;
        await fetch("/api/workspace/team", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id }),
        });
        fetchAll();
    };

    const addCapacity = async (month: string) => {
        if (!addCapMemberId || !addCapProjectId) return;
        await fetch("/api/workspace/capacity", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ teamMemberId: addCapMemberId, projectId: addCapProjectId, month, plannedHours: addCapHours }),
        });
        fetchCapacity();
    };

    const { monthStr } = getMonthRange();
    const capRange = getCapacityRange();

    // Workload metrics
    const totalCapacity = workload.reduce((s, w) => s + (w.weekly_capacity_hours * 4.33), 0); // ~monthly
    const totalBooked = workload.reduce((s, w) => s + w.total_hours, 0);
    const avgUtilization = totalCapacity > 0 ? (totalBooked / totalCapacity) * 100 : 0;

    if (loading) {
        return <div className="flex items-center justify-center h-64 text-slate-500"><Loader2 className="h-5 w-5 animate-spin mr-2" /> Lade Team...</div>;
    }

    return (
        <div className="space-y-6 animate-fade-in-up">
            {/* Sub-Navigation */}
            <div className="flex gap-2">
                {(["workload", "capacity", "members"] as const).map((v) => (
                    <button
                        key={v}
                        onClick={() => setView(v)}
                        className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${view === v ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' : 'text-slate-500 hover:text-white border border-transparent hover:border-white/10'}`}
                    >
                        {v === "workload" ? "📊 Auslastung" : v === "capacity" ? "📅 Kapazitätsplanung" : "👥 Team-Mitglieder"}
                    </button>
                ))}
            </div>

            {/* ===== WORKLOAD VIEW ===== */}
            {view === "workload" && (
                <div className="space-y-4">
                    {/* Month navigation */}
                    <div className="flex items-center justify-between">
                        <h2 className="text-sm font-bold text-white flex items-center gap-2">
                            <BarChart3 className="h-4 w-4 text-amber-400" />
                            Team-Auslastung — {monthStr}
                        </h2>
                        <div className="flex items-center gap-1">
                            <button onClick={() => setMonthOffset(o => o - 1)} className="p-1 text-slate-400 hover:text-white"><ChevronLeft className="h-4 w-4" /></button>
                            <button onClick={() => setMonthOffset(0)} className="px-2 py-1 text-[10px] text-slate-400 hover:text-white">Heute</button>
                            <button onClick={() => setMonthOffset(o => o + 1)} className="p-1 text-slate-400 hover:text-white"><ChevronRight className="h-4 w-4" /></button>
                        </div>
                    </div>

                    {/* KPI Summary */}
                    <div className="grid grid-cols-3 gap-4">
                        <div className="premium-glass p-4 relative overflow-hidden group">
                            <div className="absolute inset-0 bg-blue-500/5 group-hover:bg-blue-500/10 transition-colors" />
                            <div className="relative z-10">
                                <span className="text-[10px] text-blue-300 uppercase font-black tracking-widest">Ø Auslastung</span>
                                <div className={`text-2xl font-black tabular-nums mt-1 ${avgUtilization > 95 ? 'text-red-400' : avgUtilization > 80 ? 'text-amber-400' : 'text-white'}`}>
                                    {avgUtilization.toFixed(0)}%
                                </div>
                            </div>
                        </div>
                        <div className="premium-glass p-4 relative overflow-hidden group">
                            <div className="absolute inset-0 bg-green-500/5 group-hover:bg-green-500/10 transition-colors" />
                            <div className="relative z-10">
                                <span className="text-[10px] text-green-300 uppercase font-black tracking-widest">Gebucht</span>
                                <div className="text-2xl font-black text-white tabular-nums mt-1">{totalBooked.toFixed(0)}h</div>
                            </div>
                        </div>
                        <div className="premium-glass p-4 relative overflow-hidden group">
                            <div className="absolute inset-0 bg-purple-500/5 group-hover:bg-purple-500/10 transition-colors" />
                            <div className="relative z-10">
                                <span className="text-[10px] text-purple-300 uppercase font-black tracking-widest">Fakturierbar</span>
                                <div className="text-2xl font-black text-white tabular-nums mt-1">
                                    {workload.reduce((s, w) => s + w.billable_hours, 0).toFixed(0)}h
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Per-member workload */}
                    <div className="premium-glass rounded-2xl overflow-hidden">
                        <div className="divide-y divide-white/5">
                            {workload.map((w) => {
                                const monthlyCapacity = w.weekly_capacity_hours * 4.33;
                                const utilPct = monthlyCapacity > 0 ? Math.min(120, (w.total_hours / monthlyCapacity) * 100) : 0;
                                const billPct = w.total_hours > 0 ? (w.billable_hours / w.total_hours) * 100 : 0;

                                return (
                                    <div key={w.user_id} className="px-5 py-4 flex items-center gap-4 hover:bg-white/5 transition-colors">
                                        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-cyan-500/30 to-purple-500/30 border border-white/10 flex items-center justify-center text-xs font-bold text-white">
                                            {w.display_name.charAt(0)}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2">
                                                <span className="text-sm font-bold text-white truncate">{w.display_name}</span>
                                                {utilPct > 100 && <AlertTriangle className="h-3 w-3 text-red-400 shrink-0" />}
                                            </div>
                                            <div className="flex items-center gap-3 mt-1">
                                                <span className="text-[10px] text-slate-500">{w.entry_count} Einträge</span>
                                                <span className="text-[10px] text-green-400/60">Faktura: {billPct.toFixed(0)}%</span>
                                            </div>
                                        </div>
                                        <div className="text-right shrink-0 w-24">
                                            <p className="text-sm font-bold text-white tabular-nums">{w.total_hours.toFixed(1)}h</p>
                                            <p className="text-[10px] text-slate-500">/ {monthlyCapacity.toFixed(0)}h Kapazität</p>
                                        </div>
                                        <div className="w-32 shrink-0">
                                            <div className="flex justify-between mb-1">
                                                <span className={`text-[10px] font-bold ${utilPct > 100 ? 'text-red-400' : utilPct > 85 ? 'text-amber-400' : 'text-green-400'}`}>
                                                    {utilPct.toFixed(0)}%
                                                </span>
                                            </div>
                                            <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full transition-all ${utilPct > 100 ? 'bg-red-500' : utilPct > 85 ? 'bg-amber-500' : 'bg-green-500'}`}
                                                    style={{ width: `${Math.min(100, utilPct)}%` }}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                            {workload.length === 0 && (
                                <div className="text-center py-12 text-slate-500">
                                    <Users className="h-8 w-8 mx-auto mb-2 opacity-20" />
                                    <p className="text-sm">Keine Zeiteinträge in diesem Zeitraum</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* ===== CAPACITY VIEW ===== */}
            {view === "capacity" && (
                <div className="space-y-4">
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                        <Target className="h-4 w-4 text-amber-400" />
                        Kapazitätsplanung — Nächste 6 Monate
                    </h2>

                    {/* Capacity Grid */}
                    <div className="premium-glass rounded-2xl overflow-hidden overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b border-white/10">
                                    <th className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-bold w-48">Mitarbeiter</th>
                                    {capRange.months.map(m => (
                                        <th key={m.date} className="text-center px-3 py-3 text-xs text-slate-500 uppercase tracking-wider font-bold">{m.label}</th>
                                    ))}
                                    <th className="text-center px-3 py-3 text-xs text-slate-500 uppercase tracking-wider font-bold w-24">Gesamt</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                                {members.map(member => {
                                    const memberPlans = capacityPlans.filter(cp => cp.member_email === member.user_email);
                                    const totalPlanned = memberPlans.reduce((s, cp) => s + cp.planned_hours, 0);
                                    const totalCapacity = member.weekly_capacity_hours * 4.33 * 6;

                                    return (
                                        <tr key={member.id} className="hover:bg-white/5 transition-colors">
                                            <td className="px-4 py-3">
                                                <div className="flex items-center gap-2">
                                                    <div className="w-6 h-6 rounded-full bg-gradient-to-br from-cyan-500/30 to-purple-500/30 border border-white/10 flex items-center justify-center text-[10px] font-bold text-white">
                                                        {member.display_name.charAt(0)}
                                                    </div>
                                                    <div>
                                                        <span className="text-xs font-medium text-white">{member.display_name}</span>
                                                        <p className="text-[10px] text-slate-600">{member.weekly_capacity_hours}h/Wo</p>
                                                    </div>
                                                </div>
                                            </td>
                                            {capRange.months.map(m => {
                                                const monthPlans = memberPlans.filter(cp => cp.month.startsWith(m.date.slice(0, 7)));
                                                const monthTotal = monthPlans.reduce((s, cp) => s + cp.planned_hours, 0);
                                                const monthCap = member.weekly_capacity_hours * 4.33;
                                                const pct = monthCap > 0 ? (monthTotal / monthCap) * 100 : 0;

                                                return (
                                                    <td key={m.date} className="text-center px-3 py-3">
                                                        <div className={`text-xs font-bold tabular-nums ${pct > 100 ? 'text-red-400' : pct > 85 ? 'text-amber-400' : pct > 0 ? 'text-white' : 'text-slate-700'}`}>
                                                            {monthTotal > 0 ? `${monthTotal.toFixed(0)}h` : "—"}
                                                        </div>
                                                        {monthTotal > 0 && (
                                                            <div className="w-full h-1 bg-slate-800 rounded-full mt-1 overflow-hidden mx-auto max-w-[60px]">
                                                                <div className={`h-full rounded-full ${pct > 100 ? 'bg-red-500' : pct > 85 ? 'bg-amber-500' : 'bg-green-500'}`} style={{ width: `${Math.min(100, pct)}%` }} />
                                                            </div>
                                                        )}
                                                    </td>
                                                );
                                            })}
                                            <td className="text-center px-3 py-3">
                                                <span className={`text-xs font-bold ${totalPlanned > totalCapacity ? 'text-red-400' : 'text-white'}`}>
                                                    {totalPlanned.toFixed(0)}h
                                                </span>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    {/* Quick Add Capacity */}
                    <div className="premium-glass rounded-2xl p-4 space-y-3">
                        <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Kapazität planen</p>
                        <div className="flex gap-3 items-end">
                            <div className="flex-1">
                                <label className="text-[10px] text-slate-500 block mb-1">Mitarbeiter</label>
                                <select value={addCapMemberId || ""} onChange={e => setAddCapMemberId(Number(e.target.value) || null)} className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none">
                                    <option value="">Wählen...</option>
                                    {members.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}
                                </select>
                            </div>
                            <div className="flex-1">
                                <label className="text-[10px] text-slate-500 block mb-1">Projekt</label>
                                <select value={addCapProjectId || ""} onChange={e => setAddCapProjectId(Number(e.target.value) || null)} className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none">
                                    <option value="">Wählen...</option>
                                    {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                                </select>
                            </div>
                            <div className="w-24">
                                <label className="text-[10px] text-slate-500 block mb-1">Stunden</label>
                                <input type="number" value={addCapHours} onChange={e => setAddCapHours(Number(e.target.value))} className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none" />
                            </div>
                            <div className="flex gap-1">
                                {capRange.months.slice(0, 3).map(m => (
                                    <button key={m.date} onClick={() => addCapacity(m.date)} disabled={!addCapMemberId || !addCapProjectId} className="bg-amber-500 hover:bg-amber-400 disabled:opacity-30 text-black text-[10px] font-bold rounded-lg px-2 py-2 transition-colors">
                                        {m.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ===== MEMBERS VIEW ===== */}
            {view === "members" && (
                <div className="space-y-4">
                    <div className="flex items-center justify-between">
                        <h2 className="text-sm font-bold text-white flex items-center gap-2">
                            <Users className="h-4 w-4 text-amber-400" />
                            Team-Mitglieder ({members.length})
                        </h2>
                        <button onClick={() => setShowAddMember(!showAddMember)} className="bg-amber-500 hover:bg-amber-400 text-black font-medium rounded-lg px-4 py-2 text-xs flex items-center gap-1.5 transition-colors">
                            <Plus className="h-3 w-3" /> Mitglied hinzufügen
                        </button>
                    </div>

                    {showAddMember && (
                        <div className="premium-glass rounded-2xl p-5 space-y-3 border border-amber-500/20">
                            <div className="grid grid-cols-2 gap-3">
                                <input type="email" value={addEmail} onChange={e => setAddEmail(e.target.value)} placeholder="E-Mail *" className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none" />
                                <input type="text" value={addName} onChange={e => setAddName(e.target.value)} placeholder="Anzeigename *" className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none" />
                                <div className="flex gap-3">
                                    <div className="flex-1">
                                        <label className="text-[10px] text-slate-500 block mb-1">Wochenstunden</label>
                                        <input type="number" value={addHours} onChange={e => setAddHours(Number(e.target.value))} className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none" />
                                    </div>
                                    <div className="flex-1">
                                        <label className="text-[10px] text-slate-500 block mb-1">Stundensatz (€)</label>
                                        <input type="number" value={addRate} onChange={e => setAddRate(Number(e.target.value))} className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none" />
                                    </div>
                                </div>
                                <select value={addRole} onChange={e => setAddRole(e.target.value)} className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none">
                                    <option value="consultant">Consultant</option>
                                    <option value="developer">Developer</option>
                                    <option value="projectmanager">Projektmanager</option>
                                    <option value="lead">Lead</option>
                                </select>
                            </div>
                            <div className="flex gap-2 justify-end">
                                <button onClick={() => setShowAddMember(false)} className="px-4 py-2 text-xs text-slate-400 hover:text-white">Abbrechen</button>
                                <button onClick={addMember} disabled={!addEmail || !addName} className="bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black font-medium rounded-lg px-4 py-2 text-xs transition-colors">Hinzufügen</button>
                            </div>
                        </div>
                    )}

                    {/* Members List */}
                    <div className="premium-glass rounded-2xl overflow-hidden divide-y divide-white/5">
                        {members.map(m => (
                            <div key={m.id} className="px-5 py-4 flex items-center gap-4 group hover:bg-white/5 transition-colors">
                                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-cyan-500/30 to-purple-500/30 border border-white/10 flex items-center justify-center text-sm font-bold text-white">
                                    {m.display_name.charAt(0)}
                                </div>
                                <div className="flex-1">
                                    <span className="text-sm font-bold text-white">{m.display_name}</span>
                                    <p className="text-xs text-slate-500">{m.user_email}</p>
                                </div>
                                <span className="text-[10px] px-2 py-0.5 rounded bg-slate-700/50 text-slate-400 uppercase tracking-wider">{m.team_role}</span>
                                <div className="text-right">
                                    <p className="text-xs text-white font-bold">{m.weekly_capacity_hours}h/Wo</p>
                                    {m.hourly_rate > 0 && <p className="text-[10px] text-slate-500">{m.hourly_rate.toFixed(0)} €/h</p>}
                                </div>
                                <button onClick={() => removeMember(m.id)} className="opacity-0 group-hover:opacity-100 p-1.5 text-red-400/60 hover:text-red-400 transition-all">
                                    <Trash2 className="h-3.5 w-3.5" />
                                </button>
                            </div>
                        ))}
                        {members.length === 0 && (
                            <div className="text-center py-12 text-slate-500">
                                <Users className="h-8 w-8 mx-auto mb-2 opacity-20" />
                                <p className="text-sm">Noch keine Team-Mitglieder angelegt</p>
                                <p className="text-xs text-slate-600 mt-1">Füge Mitglieder hinzu, um Auslastung und Kapazität zu planen</p>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
