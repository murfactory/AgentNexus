"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, Trash2, Edit2, ChevronDown, ChevronRight, DollarSign, Clock, Package } from "lucide-react";

interface Project {
    id: number;
    name: string;
    description?: string;
    is_internal: boolean;
    budget_hours: number;
    budget_amount: number;
    used_hours: number;
    total_entries: number;
    created_by: string;
    created_at: string;
}

interface WorkPackage {
    id: number;
    project_id: number;
    name: string;
    code?: string;
    is_billable: boolean;
}

export function ProjectsPanel() {
    const [projects, setProjects] = useState<Project[]>([]);
    const [expandedId, setExpandedId] = useState<number | null>(null);
    const [workPackages, setWorkPackages] = useState<Record<number, WorkPackage[]>>({});
    const [loading, setLoading] = useState(true);

    // Form state
    const [showForm, setShowForm] = useState(false);
    const [editProject, setEditProject] = useState<Project | null>(null);
    const [formName, setFormName] = useState("");
    const [formDesc, setFormDesc] = useState("");
    const [formInternal, setFormInternal] = useState(false);
    const [formBudgetH, setFormBudgetH] = useState(0);
    const [formBudgetA, setFormBudgetA] = useState(0);

    // WP form
    const [wpName, setWpName] = useState("");
    const [wpCode, setWpCode] = useState("");
    const [wpBillable, setWpBillable] = useState(true);

    const fetchProjects = useCallback(async () => {
        try {
            const res = await fetch("/api/workspace/projects");
            if (res.ok) setProjects(await res.json());
        } catch (e) { console.error(e); }
        finally { setLoading(false); }
    }, []);

    useEffect(() => { fetchProjects(); }, [fetchProjects]);

    const fetchWPs = async (projectId: number) => {
        const res = await fetch(`/api/workspace/work-packages?projectId=${projectId}`);
        if (res.ok) {
            const data = await res.json();
            setWorkPackages((prev) => ({ ...prev, [projectId]: data }));
        }
    };

    const toggleExpand = (projectId: number) => {
        if (expandedId === projectId) {
            setExpandedId(null);
        } else {
            setExpandedId(projectId);
            if (!workPackages[projectId]) fetchWPs(projectId);
        }
    };

    const openForm = (project?: Project) => {
        setEditProject(project || null);
        setFormName(project?.name || "");
        setFormDesc(project?.description || "");
        setFormInternal(project?.is_internal || false);
        setFormBudgetH(project?.budget_hours || 0);
        setFormBudgetA(project?.budget_amount || 0);
        setShowForm(true);
    };

    const saveProject = async () => {
        const body = {
            id: editProject?.id,
            name: formName,
            description: formDesc,
            is_internal: formInternal,
            budget_hours: formBudgetH,
            budget_amount: formBudgetA,
        };
        await fetch("/api/workspace/projects", {
            method: editProject ? "PATCH" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        });
        setShowForm(false);
        fetchProjects();
    };

    const deleteProject = async (id: number) => {
        if (!confirm("Projekt und alle Arbeitspakete wirklich löschen?")) return;
        await fetch("/api/workspace/projects", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id }),
        });
        fetchProjects();
    };

    const addWP = async (projectId: number) => {
        if (!wpName.trim()) return;
        await fetch("/api/workspace/work-packages", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ project_id: projectId, name: wpName, code: wpCode, is_billable: wpBillable }),
        });
        setWpName("");
        setWpCode("");
        setWpBillable(true);
        fetchWPs(projectId);
    };

    const deleteWP = async (id: number, projectId: number) => {
        await fetch("/api/workspace/work-packages", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id }),
        });
        fetchWPs(projectId);
    };

    if (loading) {
        return <div className="flex items-center justify-center h-64 text-slate-500">Laden...</div>;
    }

    return (
        <div className="space-y-4">
            {/* Header */}
            <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-white">Projekte & Budget</h2>
                <button
                    onClick={() => openForm()}
                    className="bg-amber-500 hover:bg-amber-400 text-black font-medium rounded-lg px-4 py-2 text-sm flex items-center gap-2 transition-colors"
                >
                    <Plus className="h-4 w-4" />
                    Neues Projekt
                </button>
            </div>

            {/* Project Form Modal */}
            {showForm && (
                <div className="bg-slate-900/80 border border-amber-500/20 rounded-xl p-5 space-y-4">
                    <h3 className="text-sm font-bold text-white">
                        {editProject ? "Projekt bearbeiten" : "Neues Projekt"}
                    </h3>
                    <div className="grid grid-cols-2 gap-3">
                        <input
                            type="text"
                            value={formName}
                            onChange={(e) => setFormName(e.target.value)}
                            placeholder="Projektname *"
                            className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500/50 col-span-2"
                        />
                        <input
                            type="text"
                            value={formDesc}
                            onChange={(e) => setFormDesc(e.target.value)}
                            placeholder="Beschreibung"
                            className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500/50 col-span-2"
                        />
                        <div className="flex items-center gap-2">
                            <DollarSign className="h-4 w-4 text-slate-500" />
                            <input
                                type="number"
                                value={formBudgetA}
                                onChange={(e) => setFormBudgetA(Number(e.target.value))}
                                placeholder="Budget (€)"
                                className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500/50"
                            />
                        </div>
                        <div className="flex items-center gap-2">
                            <Clock className="h-4 w-4 text-slate-500" />
                            <input
                                type="number"
                                value={formBudgetH}
                                onChange={(e) => setFormBudgetH(Number(e.target.value))}
                                placeholder="Budget (Stunden)"
                                className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500/50"
                            />
                        </div>
                        <label className="flex items-center gap-2 text-sm text-slate-400 col-span-2">
                            <input
                                type="checkbox"
                                checked={formInternal}
                                onChange={(e) => setFormInternal(e.target.checked)}
                                className="rounded bg-slate-800 border-slate-600"
                            />
                            Internes Projekt
                        </label>
                    </div>
                    <div className="flex gap-2 justify-end">
                        <button onClick={() => setShowForm(false)} className="px-4 py-2 text-sm text-slate-400 hover:text-white transition-colors">
                            Abbrechen
                        </button>
                        <button
                            onClick={saveProject}
                            disabled={!formName.trim()}
                            className="bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black font-medium rounded-lg px-4 py-2 text-sm transition-colors"
                        >
                            Speichern
                        </button>
                    </div>
                </div>
            )}

            {/* Projects List */}
            {projects.map((project) => {
                const isExpanded = expandedId === project.id;
                const budgetPercent = project.budget_hours > 0 ? Math.min(100, (project.used_hours / project.budget_hours) * 100) : 0;
                const wps = workPackages[project.id] || [];

                return (
                    <div key={project.id} className="bg-slate-900/60 border border-white/5 rounded-xl overflow-hidden">
                        {/* Project Header */}
                        <div
                            className="flex items-center gap-3 px-5 py-4 cursor-pointer hover:bg-white/5 transition-colors"
                            onClick={() => toggleExpand(project.id)}
                        >
                            {isExpanded ? <ChevronDown className="h-4 w-4 text-amber-400" /> : <ChevronRight className="h-4 w-4 text-slate-500" />}
                            <div className="flex-1">
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-bold text-white">{project.name}</span>
                                    {project.is_internal && (
                                        <span className="px-1.5 py-0.5 text-[10px] bg-purple-500/20 text-purple-400 rounded">Intern</span>
                                    )}
                                </div>
                                {project.description && <p className="text-xs text-slate-500 mt-0.5">{project.description}</p>}
                            </div>

                            {/* Budget display */}
                            {project.budget_hours > 0 && (
                                <div className="flex items-center gap-3">
                                    <div className="text-right">
                                        <p className="text-xs text-slate-400">
                                            {project.used_hours.toFixed(1)} / {project.budget_hours}h
                                        </p>
                                        <div className="w-24 h-1.5 bg-slate-800 rounded-full mt-1 overflow-hidden">
                                            <div
                                                className={`h-full rounded-full transition-all ${
                                                    budgetPercent > 90 ? "bg-red-500" : budgetPercent > 70 ? "bg-amber-500" : "bg-green-500"
                                                }`}
                                                style={{ width: `${budgetPercent}%` }}
                                            />
                                        </div>
                                    </div>
                                </div>
                            )}

                            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                <button onClick={() => openForm(project)} className="p-1.5 text-slate-500 hover:text-white transition-colors">
                                    <Edit2 className="h-3.5 w-3.5" />
                                </button>
                                <button onClick={() => deleteProject(project.id)} className="p-1.5 text-red-400/50 hover:text-red-400 transition-colors">
                                    <Trash2 className="h-3.5 w-3.5" />
                                </button>
                            </div>
                        </div>

                        {/* Work Packages */}
                        {isExpanded && (
                            <div className="border-t border-white/5 bg-slate-950/30 p-4 space-y-3">
                                <h4 className="text-xs font-medium text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                                    <Package className="h-3 w-3" /> Arbeitspakete ({wps.length})
                                </h4>

                                {wps.map((wp) => (
                                    <div key={wp.id} className="flex items-center gap-3 bg-slate-900/50 rounded-lg px-3 py-2 group">
                                        <span className="text-sm text-slate-300 flex-1">{wp.name}</span>
                                        {wp.code && <span className="text-xs text-slate-600 font-mono">{wp.code}</span>}
                                        <span className={`text-[10px] px-1.5 py-0.5 rounded ${wp.is_billable ? "bg-green-500/20 text-green-400" : "bg-slate-700 text-slate-400"}`}>
                                            {wp.is_billable ? "Abrechenbar" : "Nicht abr."}
                                        </span>
                                        <button
                                            onClick={() => deleteWP(wp.id, project.id)}
                                            className="opacity-0 group-hover:opacity-100 text-red-400/60 hover:text-red-400 transition-all"
                                        >
                                            <Trash2 className="h-3 w-3" />
                                        </button>
                                    </div>
                                ))}

                                {/* Add Work Package */}
                                <div className="flex gap-2 mt-2">
                                    <input
                                        type="text"
                                        value={wpName}
                                        onChange={(e) => setWpName(e.target.value)}
                                        placeholder="Neues Arbeitspaket..."
                                        className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500/50"
                                    />
                                    <input
                                        type="text"
                                        value={wpCode}
                                        onChange={(e) => setWpCode(e.target.value)}
                                        placeholder="Code"
                                        className="w-24 bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none"
                                    />
                                    <label className="flex items-center gap-1 text-xs text-slate-400">
                                        <input
                                            type="checkbox"
                                            checked={wpBillable}
                                            onChange={(e) => setWpBillable(e.target.checked)}
                                            className="rounded bg-slate-800 border-slate-600"
                                        />
                                        Abr.
                                    </label>
                                    <button
                                        onClick={() => addWP(project.id)}
                                        disabled={!wpName.trim()}
                                        className="bg-slate-700 hover:bg-slate-600 disabled:opacity-50 text-white rounded-lg px-3 py-1.5 text-xs transition-colors"
                                    >
                                        <Plus className="h-3 w-3" />
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                );
            })}

            {projects.length === 0 && (
                <div className="text-center py-16 text-slate-500">
                    <p className="text-4xl mb-3">📁</p>
                    <p className="text-sm">Keine Projekte vorhanden. Projekte werden von allen Nutzern geteilt.</p>
                </div>
            )}
        </div>
    );
}
