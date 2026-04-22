"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, Trash2, Edit2, ChevronDown, ChevronRight, DollarSign, Clock, Package, Target, AlertTriangle, ExternalLink, MessageSquare, Calendar, CheckCircle2, X, Send, Loader2 } from "lucide-react";
import { PlannerProjectsSection } from "@/features/workspace/components/planner-projects-section";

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

interface Feature {
    id: number;
    project_id: number;
    work_package_id: number;
    name: string;
    description?: string;
    budget_hours: number;
    used_hours: number;
    deadline?: string;
    devops_work_item_id?: number;
    devops_project?: string;
    status?: string;
}

interface DevOpsWorkItem {
    id: number;
    title: string;
    state: string;
    type: string;
    description: string;
    assignedTo?: string;
    areaPath?: string;
    iterationPath?: string;
}

interface DevOpsComment {
    id: number;
    text: string;
    author: string;
    date: string;
}

export function ProjectsPanel() {
    const [projects, setProjects] = useState<Project[]>([]);
    const [expandedId, setExpandedId] = useState<number | null>(null);
    const [expandedWPs, setExpandedWPs] = useState<Set<number>>(new Set());
    const [workPackages, setWorkPackages] = useState<Record<number, WorkPackage[]>>({});
    const [loading, setLoading] = useState(true);

    // Form state
    const [showForm, setShowForm] = useState(false);
    const [editProject, setEditProject] = useState<Project | null>(null);
    const [formName, setFormName] = useState("");
    const [formDesc, setFormDesc] = useState("");
    const [formInternal, setFormInternal] = useState(false);
    const [formBudgetH, setFormBudgetH] = useState<number | string>("");
    const [formBudgetA, setFormBudgetA] = useState<number | string>("");

    // WP form
    const [wpName, setWpName] = useState("");
    const [wpCode, setWpCode] = useState("");
    const [wpBillable, setWpBillable] = useState(true);

    // Features
    const [features, setFeatures] = useState<Record<number, Feature[]>>({});
    const [featureName, setFeatureName] = useState("");
    const [featureDesc, setFeatureDesc] = useState("");
    const [featureBudget, setFeatureBudget] = useState(0);
    const [featureDeadline, setFeatureDeadline] = useState("");
    const [featureDevopsId, setFeatureDevopsId] = useState<number | undefined>();
    const [featureDevopsProject, setFeatureDevopsProject] = useState("");
    const [addFeatureWpId, setAddFeatureWpId] = useState<number | null>(null);

    // DevOps Detail Modal
    const [devopsModal, setDevopsModal] = useState<{ feature: Feature; workItem: DevOpsWorkItem; comments: DevOpsComment[] } | null>(null);
    const [devopsLoading, setDevopsLoading] = useState(false);
    const [newComment, setNewComment] = useState("");
    const [commentSubmitting, setCommentSubmitting] = useState(false);
    const [stateUpdating, setStateUpdating] = useState(false);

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
            // Auto-load features for each WP
            for (const wp of data) {
                fetchFeatures(wp.id);
            }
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

    const toggleWP = (wpId: number) => {
        setExpandedWPs(prev => {
            const next = new Set(prev);
            if (next.has(wpId)) next.delete(wpId);
            else next.add(wpId);
            return next;
        });
        if (!features[wpId]) fetchFeatures(wpId);
    };

    const fetchFeatures = async (workPackageId: number) => {
        const res = await fetch(`/api/workspace/features?workPackageId=${workPackageId}`);
        if (res.ok) {
            const data = await res.json();
            setFeatures((prev) => ({ ...prev, [workPackageId]: data }));
        }
    };

    const addFeature = async (projectId: number, workPackageId: number) => {
        if (!featureName.trim()) return;
        await fetch("/api/workspace/features", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                project_id: projectId,
                work_package_id: workPackageId,
                name: featureName,
                description: featureDesc,
                budget_hours: featureBudget,
                deadline: featureDeadline || undefined,
                devops_work_item_id: featureDevopsId || undefined,
                devops_project: featureDevopsProject || undefined,
            }),
        });
        setFeatureName("");
        setFeatureDesc("");
        setFeatureBudget(0);
        setFeatureDeadline("");
        setFeatureDevopsId(undefined);
        setFeatureDevopsProject("");
        setAddFeatureWpId(null);
        fetchFeatures(workPackageId);
    };

    const deleteFeature = async (featureId: number, workPackageId: number) => {
        await fetch("/api/workspace/features", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: featureId }),
        });
        fetchFeatures(workPackageId);
    };

    const toggleFeatureStatus = async (f: Feature) => {
        const newStatus = f.status === 'done' ? 'active' : 'done';
        await fetch("/api/workspace/features", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: f.id, name: f.name, description: f.description, budget_hours: f.budget_hours, deadline: f.deadline, devops_work_item_id: f.devops_work_item_id, devops_project: f.devops_project, status: newStatus }),
        });
        fetchFeatures(f.work_package_id);
    };

    // DevOps Modal
    const openDevopsModal = async (feature: Feature) => {
        if (!feature.devops_work_item_id || !feature.devops_project) return;
        setDevopsLoading(true);
        setDevopsModal({ feature, workItem: { id: 0, title: "Laden...", state: "", type: "", description: "" }, comments: [] });
        try {
            const res = await fetch(`/api/workspace/devops-workitem?project=${encodeURIComponent(feature.devops_project)}&id=${feature.devops_work_item_id}`);
            if (res.ok) {
                const data = await res.json();
                setDevopsModal({ feature, workItem: data.workItem, comments: data.comments });
            }
        } catch (e) { console.error(e); }
        finally { setDevopsLoading(false); }
    };

    const submitComment = async () => {
        if (!devopsModal || !newComment.trim()) return;
        setCommentSubmitting(true);
        try {
            await fetch("/api/workspace/devops-workitem", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "comment", project: devopsModal.feature.devops_project, workItemId: devopsModal.feature.devops_work_item_id, text: newComment }),
            });
            setNewComment("");
            // Refresh
            openDevopsModal(devopsModal.feature);
        } catch (e) { console.error(e); }
        finally { setCommentSubmitting(false); }
    };

    const changeWorkItemState = async (newState: string) => {
        if (!devopsModal) return;
        setStateUpdating(true);
        try {
            const res = await fetch("/api/workspace/devops-workitem", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "updateState", project: devopsModal.feature.devops_project, workItemId: devopsModal.feature.devops_work_item_id, state: newState }),
            });
            if (res.ok) {
                const data = await res.json();
                setDevopsModal(prev => prev ? { ...prev, workItem: { ...prev.workItem, state: data.newState } } : null);
            }
        } catch (e) { console.error(e); }
        finally { setStateUpdating(false); }
    };

    const openForm = (project?: Project) => {
        setEditProject(project || null);
        setFormName(project?.name || "");
        setFormDesc(project?.description || "");
        setFormInternal(project?.is_internal || false);
        setFormBudgetH(project?.budget_hours || "");
        setFormBudgetA(project?.budget_amount || "");
        setShowForm(true);
    };

    const saveProject = async () => {
        const body = {
            id: editProject?.id,
            name: formName,
            description: formDesc,
            is_internal: formInternal,
            budget_hours: formBudgetH === "" ? 0 : Number(formBudgetH),
            budget_amount: formBudgetA === "" ? 0 : Number(formBudgetA),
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

    // BC Template state
    const [showTemplateForm, setShowTemplateForm] = useState(false);
    const [templates, setTemplates] = useState<any[]>([]);
    const [tmplName, setTmplName] = useState("");
    const [tmplBudgetH, setTmplBudgetH] = useState<number | string>("");
    const [tmplBudgetA, setTmplBudgetA] = useState<number | string>("");
    const [tmplSelectedId, setTmplSelectedId] = useState<number | null>(null);
    const [tmplCreating, setTmplCreating] = useState(false);

    const fetchTemplates = async () => {
        try {
            const res = await fetch("/api/workspace/templates");
            if (res.ok) setTemplates(await res.json());
        } catch (e) { console.error(e); }
    };

    const createFromTemplate = async () => {
        if (!tmplName || !tmplSelectedId) return;
        setTmplCreating(true);
        try {
            await fetch("/api/workspace/templates", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    templateId: tmplSelectedId,
                    projectName: tmplName,
                    budgetHours: tmplBudgetH === "" ? 0 : Number(tmplBudgetH),
                    budgetAmount: tmplBudgetA === "" ? 0 : Number(tmplBudgetA),
                }),
            });
            setShowTemplateForm(false);
            setTmplName("");
            setTmplBudgetH("");
            setTmplBudgetA("");
            fetchProjects();
        } catch (e) { console.error(e); }
        finally { setTmplCreating(false); }
    };

    // Deadline helpers
    const getDeadlineBadge = (deadline?: string) => {
        if (!deadline) return null;
        const d = new Date(deadline);
        const now = new Date();
        const diffDays = Math.ceil((d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
        const dateStr = d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });
        if (diffDays < 0) return <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-500/20 text-red-400 flex items-center gap-1"><Calendar className="h-2.5 w-2.5" />{dateStr} ⚠</span>;
        if (diffDays <= 7) return <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 flex items-center gap-1"><Calendar className="h-2.5 w-2.5" />{dateStr}</span>;
        return <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700/50 text-slate-400 flex items-center gap-1"><Calendar className="h-2.5 w-2.5" />{dateStr}</span>;
    };

    const stateColor = (state: string) => {
        const s = state.toLowerCase();
        if (s === "done" || s === "closed") return "bg-green-500/20 text-green-400";
        if (s === "active" || s === "committed" || s === "in progress") return "bg-blue-500/20 text-blue-400";
        if (s === "resolved") return "bg-purple-500/20 text-purple-400";
        return "bg-slate-700 text-slate-400";
    };

    if (loading) {
        return <div className="flex items-center justify-center h-64 text-slate-500">Laden...</div>;
    }

    return (
        <div className="space-y-4">
            {/* Header */}
            <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-white">Projekte & Budget</h2>
                <div className="flex items-center gap-2">
                    <button
                        onClick={() => { setShowTemplateForm(true); fetchTemplates(); }}
                        className="bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-400 hover:to-blue-400 text-white font-medium rounded-lg px-4 py-2 text-sm flex items-center gap-2 transition-all shadow-lg shadow-cyan-500/10"
                    >
                        🚀 BC-Projekt (Schnellanlage)
                    </button>
                    <button
                        onClick={() => openForm()}
                        className="bg-amber-500 hover:bg-amber-400 text-black font-medium rounded-lg px-4 py-2 text-sm flex items-center gap-2 transition-colors"
                    >
                        <Plus className="h-4 w-4" />
                        Neues Projekt
                    </button>
                </div>
            </div>

            {/* BC Template Form */}
            {showTemplateForm && (
                <div className="bg-gradient-to-br from-slate-900/90 to-cyan-950/20 border border-cyan-500/20 rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-white flex items-center gap-2">🚀 BC-Projekt aus Template erstellen</h3>
                        <button onClick={() => setShowTemplateForm(false)} className="text-slate-400 hover:text-white transition-colors"><X className="h-4 w-4" /></button>
                    </div>

                    {templates.length > 0 ? (
                        <>
                            <div className="space-y-3">
                                {/* Template Selection */}
                                <div>
                                    <label className="text-[10px] text-slate-500 uppercase tracking-wider block mb-1">Template</label>
                                    <div className="grid gap-2">
                                        {templates.map(t => (
                                            <button
                                                key={t.id}
                                                onClick={() => setTmplSelectedId(t.id)}
                                                className={`text-left p-3 rounded-lg border transition-all ${tmplSelectedId === t.id ? 'border-cyan-500/50 bg-cyan-500/10' : 'border-white/5 bg-slate-900/60 hover:border-white/10'}`}
                                            >
                                                <span className="text-sm font-bold text-white">{t.name}</span>
                                                {t.description && <p className="text-xs text-slate-400 mt-0.5">{t.description}</p>}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div className="col-span-2">
                                        <label className="text-[10px] text-slate-500 uppercase tracking-wider block mb-1">Projektname (Kundenname) *</label>
                                        <input type="text" value={tmplName} onChange={(e) => setTmplName(e.target.value)} placeholder="z.B. Contoso GmbH – BC Implementierung" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/50" />
                                    </div>
                                    <div>
                                        <label className="text-[10px] text-slate-500 uppercase tracking-wider block mb-1 flex items-center gap-1"><Clock className="h-3 w-3 text-cyan-400" /> Gesamtbudget (Stunden)</label>
                                        <input type="number" value={tmplBudgetH} onChange={(e) => setTmplBudgetH(e.target.value)} placeholder="z.B. 250" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/50" />
                                    </div>
                                    <div>
                                        <label className="text-[10px] text-slate-500 uppercase tracking-wider block mb-1 flex items-center gap-1"><DollarSign className="h-3 w-3 text-green-400" /> Gesamtbudget (€)</label>
                                        <input type="number" value={tmplBudgetA} onChange={(e) => setTmplBudgetA(e.target.value)} placeholder="z.B. 42500" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/50" />
                                    </div>
                                </div>

                                {/* Phase Preview */}
                                {tmplSelectedId && templates.find(t => t.id === tmplSelectedId)?.template_data && (
                                    <div className="bg-slate-950/50 rounded-lg p-3 border border-white/5">
                                        <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-2">Phasen (automatisch angelegt)</p>
                                        <div className="grid grid-cols-4 gap-2">
                                            {(() => {
                                                try {
                                                    const tmplData = JSON.parse(templates.find(t => t.id === tmplSelectedId)!.template_data);
                                                    const totalH = tmplBudgetH === "" ? 0 : Number(tmplBudgetH);
                                                    return tmplData.phases.map((phase: any) => (
                                                        <div key={phase.phase} className="text-center">
                                                            <p className="text-xs font-bold text-white">{phase.name}</p>
                                                            <p className="text-[10px] text-cyan-400/60">{phase.budgetPercent}%</p>
                                                            {totalH > 0 && <p className="text-[10px] text-slate-400">{((totalH * phase.budgetPercent) / 100).toFixed(0)}h</p>}
                                                            <p className="text-[10px] text-slate-600">{phase.workPackages.length} APs</p>
                                                        </div>
                                                    ));
                                                } catch { return null; }
                                            })()}
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div className="flex gap-2 justify-end">
                                <button onClick={() => setShowTemplateForm(false)} className="px-4 py-2 text-xs text-slate-400 hover:text-white">Abbrechen</button>
                                <button
                                    onClick={createFromTemplate}
                                    disabled={!tmplName || !tmplSelectedId || tmplCreating}
                                    className="bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-400 hover:to-blue-400 disabled:opacity-50 text-white font-medium rounded-lg px-6 py-2 text-sm transition-all flex items-center gap-2"
                                >
                                    {tmplCreating ? <Loader2 className="h-3 w-3 animate-spin" /> : "🚀"} Projekt erstellen
                                </button>
                            </div>
                        </>
                    ) : (
                        <p className="text-sm text-slate-500 text-center py-4">Keine Templates vorhanden. Führe zuerst die Migration 005 aus.</p>
                    )}
                </div>
            )}

            {/* Project Form Modal */}
            {showForm && (
                <div className="bg-slate-900/80 border border-amber-500/20 rounded-xl p-5 space-y-4">
                    <h3 className="text-sm font-bold text-white">
                        {editProject ? "Projekt bearbeiten" : "Neues Projekt"}
                    </h3>
                    <div className="grid grid-cols-2 gap-3">
                        <input type="text" value={formName} onChange={(e) => setFormName(e.target.value)} placeholder="Projektname *" className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500/50 col-span-2" />
                        <input type="text" value={formDesc} onChange={(e) => setFormDesc(e.target.value)} placeholder="Beschreibung" className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500/50 col-span-2" />
                        <div className="space-y-1">
                            <label className="text-xs text-slate-400 flex items-center gap-1.5">
                                <DollarSign className="h-3.5 w-3.5 text-amber-500" />
                                Gesamtbudget (€) <span className="text-slate-600">— optional</span>
                            </label>
                            <input type="number" value={formBudgetA} onChange={(e) => setFormBudgetA(e.target.value === '' ? '' : Number(e.target.value))} placeholder="z.B. 50.000" min="0" step="100" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-500/50" />
                        </div>
                        <div className="space-y-1">
                            <label className="text-xs text-slate-400 flex items-center gap-1.5">
                                <Clock className="h-3.5 w-3.5 text-amber-500" />
                                Stundenbudget (h) <span className="text-slate-600">— optional</span>
                            </label>
                            <input type="number" value={formBudgetH} onChange={(e) => setFormBudgetH(e.target.value === '' ? '' : Number(e.target.value))} placeholder="z.B. 500" min="0" step="1" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-500/50" />
                        </div>
                        <label className="flex items-center gap-2 text-sm text-slate-400 col-span-2">
                            <input type="checkbox" checked={formInternal} onChange={(e) => setFormInternal(e.target.checked)} className="rounded bg-slate-800 border-slate-600" />
                            Internes Projekt
                        </label>
                    </div>
                    <div className="flex gap-2 justify-end">
                        <button onClick={() => setShowForm(false)} className="px-4 py-2 text-sm text-slate-400 hover:text-white transition-colors">Abbrechen</button>
                        <button onClick={saveProject} disabled={!formName.trim()} className="bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black font-medium rounded-lg px-4 py-2 text-sm transition-colors">Speichern</button>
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
                        <div className="flex items-center gap-3 px-5 py-4 cursor-pointer hover:bg-white/5 transition-colors" onClick={() => toggleExpand(project.id)}>
                            {isExpanded ? <ChevronDown className="h-4 w-4 text-amber-400" /> : <ChevronRight className="h-4 w-4 text-slate-500" />}
                            <div className="flex-1">
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-bold text-white">{project.name}</span>
                                    {project.is_internal && <span className="px-1.5 py-0.5 text-[10px] bg-purple-500/20 text-purple-400 rounded">Intern</span>}
                                </div>
                                {project.description && <p className="text-xs text-slate-500 mt-0.5">{project.description}</p>}
                            </div>
                            {project.budget_hours > 0 && (
                                <div className="flex items-center gap-3">
                                    <div className="text-right">
                                        <p className="text-xs text-slate-400">{project.used_hours.toFixed(1)} / {project.budget_hours}h</p>
                                        <div className="w-24 h-1.5 bg-slate-800 rounded-full mt-1 overflow-hidden">
                                            <div className={`h-full rounded-full transition-all ${budgetPercent > 90 ? "bg-red-500" : budgetPercent > 70 ? "bg-amber-500" : "bg-green-500"}`} style={{ width: `${budgetPercent}%` }} />
                                        </div>
                                    </div>
                                </div>
                            )}
                            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                <button onClick={() => openForm(project)} className="p-1.5 text-slate-500 hover:text-white transition-colors"><Edit2 className="h-3.5 w-3.5" /></button>
                                <button onClick={() => deleteProject(project.id)} className="p-1.5 text-red-400/50 hover:text-red-400 transition-colors"><Trash2 className="h-3.5 w-3.5" /></button>
                            </div>
                        </div>

                        {/* Work Packages */}
                        {isExpanded && (
                            <div className="border-t border-white/5 bg-slate-950/30 p-4 space-y-3">
                                <h4 className="text-xs font-medium text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                                    <Package className="h-3 w-3" /> Arbeitspakete ({wps.length})
                                </h4>

                                {wps.map((wp) => {
                                    const wpFeatures = features[wp.id] || [];
                                    const isWPExpanded = expandedWPs.has(wp.id);
                                    const featureCount = wpFeatures.length;

                                    return (
                                        <div key={wp.id} className="space-y-2">
                                            <div className="flex items-center gap-3 bg-slate-900/50 rounded-lg px-3 py-2 group">
                                                <button onClick={() => toggleWP(wp.id)} className="text-slate-500 hover:text-white transition-colors">
                                                    {isWPExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                                                </button>
                                                <span className="text-sm text-slate-300 flex-1">{wp.name}</span>
                                                {wp.code && <span className="text-xs text-slate-600 font-mono">{wp.code}</span>}
                                                {featureCount > 0 && (
                                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-400">
                                                        {featureCount} Feature{featureCount !== 1 ? 's' : ''}
                                                    </span>
                                                )}
                                                <span className={`text-[10px] px-1.5 py-0.5 rounded ${wp.is_billable ? "bg-green-500/20 text-green-400" : "bg-slate-700 text-slate-400"}`}>
                                                    {wp.is_billable ? "Abrechenbar" : "Nicht abr."}
                                                </span>
                                                <button
                                                    onClick={() => { setAddFeatureWpId(addFeatureWpId === wp.id ? null : wp.id); if (!features[wp.id]) fetchFeatures(wp.id); }}
                                                    className="text-purple-400/60 hover:text-purple-400 p-1 transition-colors"
                                                    title="Feature hinzufügen"
                                                >
                                                    <Plus className="h-3 w-3" />
                                                </button>
                                                <button onClick={() => deleteWP(wp.id, project.id)} className="opacity-0 group-hover:opacity-100 text-red-400/60 hover:text-red-400 transition-all">
                                                    <Trash2 className="h-3 w-3" />
                                                </button>
                                            </div>

                                            {/* Features under this WP */}
                                            {isWPExpanded && wpFeatures.length > 0 && (
                                                <div className="ml-6 space-y-1.5">
                                                    {wpFeatures.map((f) => {
                                                        const pct = f.budget_hours > 0 ? Math.min(100, ((f.used_hours || 0) / f.budget_hours) * 100) : 0;
                                                        const overBudget = f.budget_hours > 0 && (f.used_hours || 0) > f.budget_hours;
                                                        const isDone = f.status === 'done';
                                                        return (
                                                            <div key={f.id} className={`flex items-center gap-3 rounded-lg px-3 py-2 group/feat ${overBudget ? 'bg-red-500/5 border border-red-500/20' : isDone ? 'bg-green-500/5 border border-green-500/10' : 'bg-slate-800/30 border border-white/5'}`}>
                                                                {/* Status toggle */}
                                                                <button onClick={() => toggleFeatureStatus(f)} className={`shrink-0 transition-colors ${isDone ? 'text-green-400' : 'text-slate-600 hover:text-slate-400'}`} title={isDone ? "Als aktiv markieren" : "Als erledigt markieren"}>
                                                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                                                </button>

                                                                <div className="flex-1 min-w-0">
                                                                    <div className="flex items-center gap-2">
                                                                        <span className={`text-xs font-medium truncate ${isDone ? 'text-slate-500 line-through' : 'text-slate-300'}`}>{f.name}</span>
                                                                        {overBudget && <AlertTriangle className="h-3 w-3 text-red-400 shrink-0" />}
                                                                    </div>
                                                                    {f.description && <p className="text-[10px] text-slate-500 truncate">{f.description}</p>}
                                                                </div>

                                                                {/* Deadline badge */}
                                                                {getDeadlineBadge(f.deadline)}

                                                                {/* DevOps link */}
                                                                {f.devops_work_item_id && f.devops_project && (
                                                                    <button
                                                                        onClick={() => openDevopsModal(f)}
                                                                        className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-400 hover:bg-blue-500/25 transition-colors flex items-center gap-1 shrink-0"
                                                                        title="DevOps Work Item öffnen"
                                                                    >
                                                                        <ExternalLink className="h-2.5 w-2.5" />
                                                                        #{f.devops_work_item_id}
                                                                    </button>
                                                                )}

                                                                {/* Budget */}
                                                                {f.budget_hours > 0 && (
                                                                    <div className="flex items-center gap-2 shrink-0">
                                                                        <span className={`text-[10px] font-mono ${overBudget ? 'text-red-400' : 'text-slate-400'}`}>
                                                                            {(f.used_hours || 0).toFixed(1)}/{f.budget_hours}h
                                                                        </span>
                                                                        <div className="w-16 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                                                                            <div className={`h-full rounded-full ${overBudget ? 'bg-red-500' : pct > 80 ? 'bg-amber-500' : 'bg-green-500'}`} style={{ width: `${pct}%` }} />
                                                                        </div>
                                                                    </div>
                                                                )}

                                                                <button onClick={() => deleteFeature(f.id, wp.id)} className="opacity-0 group-hover/feat:opacity-100 text-red-400/60 hover:text-red-400 transition-all">
                                                                    <Trash2 className="h-3 w-3" />
                                                                </button>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}

                                            {/* Add Feature Form */}
                                            {addFeatureWpId === wp.id && (
                                                <div className="ml-6 bg-purple-500/5 border border-purple-500/20 rounded-lg p-3 space-y-2">
                                                    <p className="text-[10px] uppercase tracking-wider text-purple-400 font-medium">Neues Feature</p>
                                                    <div className="grid grid-cols-2 gap-2">
                                                        <input type="text" value={featureName} onChange={(e) => setFeatureName(e.target.value)} placeholder="Feature Name *" className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500/50" />
                                                        <input type="text" value={featureDesc} onChange={(e) => setFeatureDesc(e.target.value)} placeholder="Beschreibung" className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none" />
                                                        <div className="flex gap-2">
                                                            <input type="number" value={featureBudget || ''} onChange={(e) => setFeatureBudget(Number(e.target.value))} placeholder="Budget (h)" className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none" />
                                                            <input type="date" value={featureDeadline} onChange={(e) => setFeatureDeadline(e.target.value)} className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none" />
                                                        </div>
                                                        <div className="flex gap-2">
                                                            <input type="text" value={featureDevopsProject} onChange={(e) => setFeatureDevopsProject(e.target.value)} placeholder="DevOps Projekt" className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none" />
                                                            <input type="number" value={featureDevopsId || ''} onChange={(e) => setFeatureDevopsId(Number(e.target.value) || undefined)} placeholder="Work Item #" className="w-24 bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none" />
                                                        </div>
                                                    </div>
                                                    <div className="flex justify-end gap-2">
                                                        <button onClick={() => setAddFeatureWpId(null)} className="text-xs text-slate-400 hover:text-white px-3 py-1.5 transition-colors">Abbrechen</button>
                                                        <button onClick={() => addFeature(project.id, wp.id)} disabled={!featureName.trim()} className="bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white rounded-lg px-3 py-1.5 text-xs transition-colors flex items-center gap-1">
                                                            <Plus className="h-3 w-3" /> Erstellen
                                                        </button>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}

                                {/* Add Work Package */}
                                <div className="flex gap-2 mt-2">
                                    <input type="text" value={wpName} onChange={(e) => setWpName(e.target.value)} placeholder="Neues Arbeitspaket..." className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500/50" />
                                    <input type="text" value={wpCode} onChange={(e) => setWpCode(e.target.value)} placeholder="Code" className="w-24 bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none" />
                                    <label className="flex items-center gap-1 text-xs text-slate-400">
                                        <input type="checkbox" checked={wpBillable} onChange={(e) => setWpBillable(e.target.checked)} className="rounded bg-slate-800 border-slate-600" />
                                        Abr.
                                    </label>
                                    <button onClick={() => addWP(project.id)} disabled={!wpName.trim()} className="bg-slate-700 hover:bg-slate-600 disabled:opacity-50 text-white rounded-lg px-3 py-1.5 text-xs transition-colors">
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

            {/* DevOps Work Item Detail Modal */}
            {devopsModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setDevopsModal(null)}>
                    <div className="bg-slate-900 border border-white/10 rounded-2xl w-[680px] max-h-[85vh] overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
                        {/* Modal Header */}
                        <div className="flex items-center justify-between px-6 py-4 border-b border-white/5">
                            <div className="flex items-center gap-3">
                                <div className="bg-blue-500/20 rounded-lg p-2">
                                    <ExternalLink className="h-4 w-4 text-blue-400" />
                                </div>
                                <div>
                                    <p className="text-xs text-slate-500">DevOps Work Item #{devopsModal.workItem.id}</p>
                                    <h3 className="text-sm font-bold text-white">{devopsModal.workItem.title}</h3>
                                </div>
                            </div>
                            <button onClick={() => setDevopsModal(null)} className="p-2 text-slate-500 hover:text-white transition-colors">
                                <X className="h-4 w-4" />
                            </button>
                        </div>

                        {devopsLoading ? (
                            <div className="flex items-center justify-center py-16 text-slate-500">
                                <Loader2 className="h-5 w-5 animate-spin mr-2" /> Laden...
                            </div>
                        ) : (
                            <div className="overflow-y-auto max-h-[calc(85vh-80px)]">
                                {/* Work Item Info */}
                                <div className="px-6 py-4 space-y-3 border-b border-white/5">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className={`text-[10px] px-2 py-0.5 rounded font-medium ${stateColor(devopsModal.workItem.state)}`}>{devopsModal.workItem.state}</span>
                                        <span className="text-[10px] px-2 py-0.5 rounded bg-slate-700 text-slate-400">{devopsModal.workItem.type}</span>
                                        {devopsModal.workItem.assignedTo && <span className="text-[10px] text-slate-500">→ {devopsModal.workItem.assignedTo}</span>}
                                    </div>

                                    {/* Change State */}
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs text-slate-500">Status ändern:</span>
                                        {["New", "Active", "Resolved", "Closed"].map((s) => (
                                            <button
                                                key={s}
                                                onClick={() => changeWorkItemState(s)}
                                                disabled={stateUpdating || devopsModal.workItem.state === s}
                                                className={`text-[10px] px-2 py-1 rounded transition-colors ${devopsModal.workItem.state === s ? 'bg-white/10 text-white font-medium' : 'bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-white'} disabled:opacity-50`}
                                            >
                                                {s}
                                            </button>
                                        ))}
                                        {stateUpdating && <Loader2 className="h-3 w-3 animate-spin text-blue-400" />}
                                    </div>

                                    {/* Description */}
                                    {devopsModal.workItem.description && (
                                        <div className="bg-slate-800/50 rounded-lg p-4">
                                            <p className="text-xs text-slate-500 uppercase tracking-wider mb-2">Beschreibung</p>
                                            <div className="text-xs text-slate-300 prose prose-invert prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: devopsModal.workItem.description }} />
                                        </div>
                                    )}
                                </div>

                                {/* Comments */}
                                <div className="px-6 py-4 space-y-3">
                                    <h4 className="text-xs font-medium text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                                        <MessageSquare className="h-3 w-3" /> Kommentare ({devopsModal.comments.length})
                                    </h4>

                                    {devopsModal.comments.length === 0 && (
                                        <p className="text-xs text-slate-600 italic">Keine Kommentare vorhanden.</p>
                                    )}

                                    {devopsModal.comments.map((c) => (
                                        <div key={c.id} className="bg-slate-800/30 border border-white/5 rounded-lg p-3 space-y-1">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[10px] font-medium text-blue-400">{c.author}</span>
                                                <span className="text-[10px] text-slate-600">{new Date(c.date).toLocaleString("de-DE")}</span>
                                            </div>
                                            <div className="text-xs text-slate-300" dangerouslySetInnerHTML={{ __html: c.text }} />
                                        </div>
                                    ))}

                                    {/* Add Comment */}
                                    <div className="flex gap-2 pt-2">
                                        <input
                                            type="text"
                                            value={newComment}
                                            onChange={(e) => setNewComment(e.target.value)}
                                            onKeyDown={(e) => e.key === 'Enter' && submitComment()}
                                            placeholder="Kommentar schreiben..."
                                            className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500/50"
                                        />
                                        <button
                                            onClick={submitComment}
                                            disabled={!newComment.trim() || commentSubmitting}
                                            className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg px-3 py-2 text-xs transition-colors flex items-center gap-1"
                                        >
                                            {commentSubmitting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Projekte aus Projektplaner (neue UUID-Welt; Legacy INT-Projekte bleiben oben) */}
            <PlannerProjectsSection />
        </div>
    );
}
