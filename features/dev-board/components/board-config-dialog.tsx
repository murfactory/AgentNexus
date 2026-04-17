"use client";

import { useState, useEffect } from "react";
import { X, Plus, Trash2, Save, ChevronDown, ChevronRight, Server, Key } from "lucide-react";
import type { BoardConfig } from "./kanban-board";
import { customerApi, type CustomerSummary } from "@/features/knowledge/lib/customer-api";

interface BoardConfigDialogProps {
    config: BoardConfig | null;
    onSave: (config: Partial<BoardConfig>) => void;
    onClose: () => void;
}

const KNOWN_WORK_ITEM_TYPES = [
    "Development",
    "Bug",
    "Task",
    "User Story",
    "Feature",
    "Epic",
    "Issue",
    "Requirement",
];

export function BoardConfigDialog({ config, onSave, onClose }: BoardConfigDialogProps) {
    const [watchedProjects, setWatchedProjects] = useState<string[]>(config?.watched_projects || []);
    const [watchedWorkItemTypes, setWatchedWorkItemTypes] = useState<string[]>(config?.watched_work_item_types || []);
    const [newProject, setNewProject] = useState("");
    const [repoMap, setRepoMap] = useState<BoardConfig['project_repo_map']>(config?.project_repo_map || {});
    const [cronEnabled, setCronEnabled] = useState(config?.cron_enabled || false);
    const [cronInterval, setCronInterval] = useState(config?.cron_interval_min || 15);
    const [autoAnalyze, setAutoAnalyze] = useState(config?.auto_analyze ?? true);
    const [autoStart, setAutoStart] = useState(config?.auto_start || false);
    const [defaultReviewer, setDefaultReviewer] = useState(config?.default_reviewer || "");
    const [availableProjects, setAvailableProjects] = useState<string[]>([]);
    const [loadingProjects, setLoadingProjects] = useState(false);
    const [customType, setCustomType] = useState("");
    const [customers, setCustomers] = useState<CustomerSummary[]>([]);

    useEffect(() => {
        // Fetch available ADO projects
        setLoadingProjects(true);
        fetch("/api/dev-board/projects")
            .then(res => res.json())
            .then(data => {
                // API returns array directly (not wrapped in { projects: [] })
                const projects = Array.isArray(data) ? data : data.projects || data.value || [];
                if (projects.length > 0) {
                    setAvailableProjects(projects.map((p: any) => p.name).sort());
                }
            })
            .catch(() => {})
            .finally(() => setLoadingProjects(false));
    }, []);

    useEffect(() => {
        void customerApi.list().then((r) => setCustomers(r.customers)).catch(() => {});
    }, []);

    const addProject = (name?: string) => {
        const proj = name || newProject.trim();
        if (proj && !watchedProjects.includes(proj)) {
            setWatchedProjects([...watchedProjects, proj]);
            if (!repoMap[proj]) {
                setRepoMap({ ...repoMap, [proj]: { repoUrl: "", localPath: "", baseBranch: "main" } });
            }
        }
        setNewProject("");
    };

    const removeProject = (proj: string) => {
        setWatchedProjects(watchedProjects.filter(p => p !== proj));
        const newMap = { ...repoMap };
        delete newMap[proj];
        setRepoMap(newMap);
    };

    const updateRepoMap = (proj: string, field: string, value: string) => {
        setRepoMap({
            ...repoMap,
            [proj]: { ...repoMap[proj], [field]: value },
        });
    };

    const [expandedProjects, setExpandedProjects] = useState<Set<string>>(new Set());
    const toggleProjectExpand = (proj: string) => {
        setExpandedProjects(prev => {
            const next = new Set(prev);
            if (next.has(proj)) next.delete(proj); else next.add(proj);
            return next;
        });
    };

    const updateEnvironment = (proj: string, env: 'test' | 'uat' | 'prod', field: 'branch' | 'workflow' | 'url', value: string) => {
        const current = repoMap[proj] || { repoUrl: '', localPath: '' };
        const envs = current.environments || {};
        const envObj = (envs as any)[env] || { branch: '' };
        setRepoMap({
            ...repoMap,
            [proj]: {
                ...current,
                environments: {
                    ...envs,
                    [env]: { ...envObj, [field]: value },
                },
            },
        });
    };

    const toggleWorkItemType = (type: string) => {
        setWatchedWorkItemTypes(prev =>
            prev.includes(type) ? prev.filter(t => t !== type) : [...prev, type]
        );
    };

    const addCustomType = () => {
        const t = customType.trim();
        if (t && !watchedWorkItemTypes.includes(t)) {
            setWatchedWorkItemTypes([...watchedWorkItemTypes, t]);
        }
        setCustomType("");
    };

    const handleSave = () => {
        onSave({
            watched_projects: watchedProjects,
            watched_work_item_types: watchedWorkItemTypes,
            project_repo_map: repoMap,
            cron_enabled: cronEnabled,
            cron_interval_min: cronInterval,
            auto_analyze: autoAnalyze,
            auto_start: autoStart,
            default_reviewer: defaultReviewer || null,
        });
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={onClose}>
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
            <div
                className="relative w-full max-w-2xl bg-[#0D1526] border border-white/10 rounded-2xl max-h-[85vh] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="sticky top-0 bg-[#0D1526] border-b border-white/5 px-6 py-4 flex items-center justify-between rounded-t-2xl">
                    <h2 className="text-lg font-semibold text-white">Board-Einstellungen</h2>
                    <button onClick={onClose} className="text-slate-500 hover:text-white transition-colors">
                        <X className="h-5 w-5" />
                    </button>
                </div>

                <div className="px-6 py-4 space-y-6">
                    {/* Watched Projects */}
                    <div>
                        <h3 className="text-sm font-semibold text-slate-300 mb-3">DevOps-Projekte</h3>
                        <p className="text-xs text-slate-500 mb-3">Wähle die Projekte aus, deren Work Items synchronisiert werden sollen.</p>

                        {/* Available projects from ADO */}
                        {availableProjects.length > 0 && (
                            <div className="mb-3">
                                <div className="flex items-center justify-between mb-2">
                                    <p className="text-xs text-slate-400">Verfügbare Projekte ({availableProjects.length}):</p>
                                    <div className="flex gap-1.5">
                                        {availableProjects.filter(p => !watchedProjects.includes(p)).length > 0 && (
                                            <button
                                                onClick={() => {
                                                    const allNew = availableProjects.filter(p => !watchedProjects.includes(p));
                                                    const merged = [...watchedProjects, ...allNew];
                                                    setWatchedProjects(merged);
                                                    const newMap = { ...repoMap };
                                                    allNew.forEach(p => {
                                                        if (!newMap[p]) newMap[p] = { repoUrl: "", localPath: "", baseBranch: "main" };
                                                    });
                                                    setRepoMap(newMap);
                                                }}
                                                className="px-2 py-0.5 rounded text-[10px] bg-cyan-600/15 border border-cyan-500/25 text-cyan-300 hover:bg-cyan-600/25 transition-all"
                                            >
                                                Alle hinzufügen
                                            </button>
                                        )}
                                        {watchedProjects.length > 0 && (
                                            <button
                                                onClick={() => { setWatchedProjects([]); setRepoMap({}); }}
                                                className="px-2 py-0.5 rounded text-[10px] bg-red-600/10 border border-red-500/20 text-red-300 hover:bg-red-600/20 transition-all"
                                            >
                                                Alle entfernen
                                            </button>
                                        )}
                                    </div>
                                </div>
                                <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                                    {availableProjects.map(proj => {
                                        const isSelected = watchedProjects.includes(proj);
                                        return (
                                            <button
                                                key={proj}
                                                onClick={() => isSelected ? removeProject(proj) : addProject(proj)}
                                                className={`px-2.5 py-1 rounded text-xs transition-all ${
                                                    isSelected
                                                        ? 'bg-cyan-600/20 border border-cyan-500/30 text-cyan-300'
                                                        : 'bg-slate-800/50 border border-white/5 text-slate-400 hover:text-white hover:bg-slate-700/50'
                                                }`}
                                            >
                                                {isSelected ? '✓ ' : '+ '}{proj}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                        {loadingProjects && (
                            <p className="text-xs text-slate-500 mb-3">Lade Projekte aus DevOps...</p>
                        )}

                        {/* Manual add */}
                        <div className="flex gap-2 mb-3">
                            <input
                                type="text"
                                value={newProject}
                                onChange={(e) => setNewProject(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && addProject()}
                                placeholder="Projektname manuell eingeben..."
                                className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-white/10 text-sm text-white placeholder-slate-600 focus:border-cyan-500/50 focus:outline-none"
                            />
                            <button
                                onClick={() => addProject()}
                                className="px-3 py-2 rounded-lg bg-slate-800 border border-white/10 text-slate-400 hover:text-white transition-all"
                            >
                                <Plus className="h-4 w-4" />
                            </button>
                        </div>

                        {/* Watched list with repo mapping */}
                        <div className="space-y-3">
                            {watchedProjects.map(proj => (
                                <div key={proj} className="p-3 rounded-lg bg-slate-900/50 border border-white/5 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="text-sm font-medium text-white">{proj}</span>
                                        <button onClick={() => removeProject(proj)} className="text-slate-600 hover:text-red-400 transition-colors">
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <div>
                                            <label className="text-[10px] text-slate-500 uppercase">Lokaler Repo-Pfad</label>
                                            <input
                                                type="text"
                                                value={repoMap[proj]?.localPath || ""}
                                                onChange={(e) => updateRepoMap(proj, 'localPath', e.target.value)}
                                                placeholder="C:/Repos/Kunde-ABC"
                                                className="w-full px-2 py-1.5 rounded bg-slate-800 border border-white/5 text-xs text-slate-300 font-mono placeholder-slate-600 focus:border-cyan-500/50 focus:outline-none"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] text-slate-500 uppercase">Repo URL</label>
                                            <input
                                                type="text"
                                                value={repoMap[proj]?.repoUrl || ""}
                                                onChange={(e) => updateRepoMap(proj, 'repoUrl', e.target.value)}
                                                placeholder="https://github.com/org/repo"
                                                className="w-full px-2 py-1.5 rounded bg-slate-800 border border-white/5 text-xs text-slate-300 font-mono placeholder-slate-600 focus:border-cyan-500/50 focus:outline-none"
                                            />
                                        </div>
                                    </div>
                                    <div>
                                        <label className="text-[10px] text-slate-500 uppercase">Base Branch</label>
                                        <input
                                            type="text"
                                            value={repoMap[proj]?.baseBranch || "main"}
                                            onChange={(e) => updateRepoMap(proj, 'baseBranch', e.target.value)}
                                            className="w-full px-2 py-1.5 rounded bg-slate-800 border border-white/5 text-xs text-slate-300 font-mono focus:border-cyan-500/50 focus:outline-none"
                                        />
                                    </div>

                                    <button
                                        onClick={() => toggleProjectExpand(proj)}
                                        className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded bg-slate-800/50 border border-white/5 text-xs text-slate-400 hover:text-white transition-all"
                                    >
                                        {expandedProjects.has(proj) ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                                        <Server className="h-3 w-3" />
                                        Environments & PAT
                                    </button>

                                    {expandedProjects.has(proj) && (
                                        <div className="space-y-2 pl-2 border-l-2 border-slate-700/50">
                                            <div>
                                                <label className="text-[10px] text-slate-500 uppercase flex items-center gap-1">
                                                    <Key className="h-3 w-3" /> Personal Access Token (AES-256 verschlüsselt)
                                                </label>
                                                <div className="flex gap-1.5">
                                                    <input
                                                        type="password"
                                                        value={repoMap[proj]?.patSecret || ""}
                                                        onChange={(e) => updateRepoMap(proj, 'patSecret', e.target.value)}
                                                        placeholder={repoMap[proj]?.patSecret === '***encrypted***' ? '(PAT gespeichert — Feld leeren um zu ändern)' : "ghp_... oder ghs_..."}
                                                        className="flex-1 px-2 py-1.5 rounded bg-slate-800 border border-white/5 text-xs text-slate-300 font-mono placeholder-slate-600 focus:border-cyan-500/50 focus:outline-none"
                                                    />
                                                    {repoMap[proj]?.patSecret === '***encrypted***' && (
                                                        <button
                                                            onClick={() => updateRepoMap(proj, 'patSecret', '')}
                                                            className="px-2 py-1 rounded bg-slate-700 border border-white/5 text-[10px] text-slate-300 hover:text-white"
                                                            title="PAT neu eingeben"
                                                        >
                                                            Ändern
                                                        </button>
                                                    )}
                                                </div>
                                                <p className="text-[10px] text-slate-600 mt-0.5">
                                                    {repoMap[proj]?.patSecret === '***encrypted***'
                                                        ? '✓ PAT gespeichert und verschlüsselt. Zum Ändern "Ändern" klicken.'
                                                        : 'Optional. Pro Repo oder Org-PAT. Falls leer: globaler GH_TOKEN.'}
                                                </p>
                                            </div>

                                            <div>
                                                <label className="text-[10px] text-slate-500 uppercase flex items-center gap-1">
                                                    📚 Knowledge Index (Azure AI Search)
                                                </label>
                                                <div className="space-y-1">
                                                    <select
                                                        value={repoMap[proj]?.knowledgeIndex || ""}
                                                        onChange={(e) => updateRepoMap(proj, 'knowledgeIndex', e.target.value)}
                                                        className="w-full px-2 py-1.5 rounded bg-slate-800 border border-white/5 text-xs text-slate-300 font-mono focus:border-cyan-500/50 focus:outline-none"
                                                    >
                                                        <option value="">— Kein Index —</option>
                                                        {customers.map((c) => (
                                                            <option key={c.id} value={c.primary_index}>{c.name} ({c.primary_index})</option>
                                                        ))}
                                                        {/* allow existing non-customer value to survive */}
                                                        {repoMap[proj]?.knowledgeIndex && !customers.some((c) => c.primary_index === repoMap[proj]!.knowledgeIndex) && (
                                                            <option value={repoMap[proj]?.knowledgeIndex}>{repoMap[proj]?.knowledgeIndex} (unbekannter Index)</option>
                                                        )}
                                                    </select>
                                                    <input
                                                        type="text"
                                                        value={repoMap[proj]?.knowledgeIndex || ""}
                                                        onChange={(e) => updateRepoMap(proj, 'knowledgeIndex', e.target.value)}
                                                        placeholder={`oder freitext: customer-${proj.toLowerCase().replace(/[^a-z0-9]/g, '-')}`}
                                                        className="w-full px-2 py-1.5 rounded bg-slate-800 border border-white/5 text-xs text-slate-300 font-mono placeholder-slate-600 focus:border-cyan-500/50 focus:outline-none"
                                                    />
                                                </div>
                                                <p className="text-[10px] text-slate-600 mt-0.5">
                                                    Index-Name im Azure AI Search. Claude nutzt ihn als Kontext. Leer = kein Kunden-RAG.
                                                </p>
                                            </div>

                                            {(['test', 'uat', 'prod'] as const).map(env => {
                                                const envObj = repoMap[proj]?.environments?.[env];
                                                const envColor = env === 'test' ? 'amber' : env === 'uat' ? 'purple' : 'red';
                                                return (
                                                    <div key={env} className={`p-2 rounded bg-${envColor}-900/10 border border-${envColor}-700/20`}>
                                                        <p className={`text-[10px] font-semibold text-${envColor}-400 uppercase mb-1.5`}>{env.toUpperCase()}</p>
                                                        <div className="grid grid-cols-2 gap-1.5">
                                                            <input
                                                                type="text"
                                                                value={envObj?.branch || ""}
                                                                onChange={(e) => updateEnvironment(proj, env, 'branch', e.target.value)}
                                                                placeholder={env === 'test' ? 'test' : env === 'uat' ? 'uat' : 'main'}
                                                                className="px-2 py-1 rounded bg-slate-800 border border-white/5 text-[11px] text-slate-300 font-mono placeholder-slate-600 focus:border-cyan-500/50 focus:outline-none"
                                                            />
                                                            <input
                                                                type="text"
                                                                value={envObj?.workflow || ""}
                                                                onChange={(e) => updateEnvironment(proj, env, 'workflow', e.target.value)}
                                                                placeholder={`deploy-${env}.yml`}
                                                                className="px-2 py-1 rounded bg-slate-800 border border-white/5 text-[11px] text-slate-300 font-mono placeholder-slate-600 focus:border-cyan-500/50 focus:outline-none"
                                                            />
                                                        </div>
                                                        <input
                                                            type="url"
                                                            value={envObj?.url || ""}
                                                            onChange={(e) => updateEnvironment(proj, env, 'url', e.target.value)}
                                                            placeholder={`https://${env}.kunde.de`}
                                                            className="mt-1.5 w-full px-2 py-1 rounded bg-slate-800 border border-white/5 text-[11px] text-slate-300 font-mono placeholder-slate-600 focus:border-cyan-500/50 focus:outline-none"
                                                        />
                                                        <p className="text-[9px] text-slate-600 mt-0.5">Branch · Workflow · URL</p>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Work Item Type Filter */}
                    <div>
                        <h3 className="text-sm font-semibold text-slate-300 mb-3">Work Item Types</h3>
                        <p className="text-xs text-slate-500 mb-3">
                            Welche Typen sollen synchronisiert werden? Wenn nichts ausgewählt ist, werden alle Typen geholt.
                        </p>
                        <div className="flex flex-wrap gap-1.5 mb-3">
                            {KNOWN_WORK_ITEM_TYPES.map(type => {
                                const isSelected = watchedWorkItemTypes.includes(type);
                                return (
                                    <button
                                        key={type}
                                        onClick={() => toggleWorkItemType(type)}
                                        className={`px-2.5 py-1 rounded text-xs transition-all ${
                                            isSelected
                                                ? 'bg-cyan-600/20 border border-cyan-500/30 text-cyan-300'
                                                : 'bg-slate-800/50 border border-white/5 text-slate-400 hover:text-white hover:bg-slate-700/50'
                                        }`}
                                    >
                                        {isSelected ? '✓ ' : '+ '}{type}
                                    </button>
                                );
                            })}
                            {/* Show custom types that aren't in KNOWN list */}
                            {watchedWorkItemTypes.filter(t => !KNOWN_WORK_ITEM_TYPES.includes(t)).map(type => (
                                <button
                                    key={type}
                                    onClick={() => toggleWorkItemType(type)}
                                    className="px-2.5 py-1 rounded text-xs bg-cyan-600/20 border border-cyan-500/30 text-cyan-300 transition-all"
                                >
                                    ✓ {type}
                                </button>
                            ))}
                        </div>
                        <div className="flex gap-2">
                            <input
                                type="text"
                                value={customType}
                                onChange={(e) => setCustomType(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && addCustomType()}
                                placeholder="Eigenen Typ hinzufügen..."
                                className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-white/10 text-sm text-white placeholder-slate-600 focus:border-cyan-500/50 focus:outline-none"
                            />
                            <button
                                onClick={addCustomType}
                                className="px-3 py-2 rounded-lg bg-slate-800 border border-white/10 text-slate-400 hover:text-white transition-all"
                            >
                                <Plus className="h-4 w-4" />
                            </button>
                        </div>
                        {watchedWorkItemTypes.length > 0 && (
                            <p className="text-[10px] text-cyan-400/60 mt-2">
                                Filter aktiv: {watchedWorkItemTypes.join(', ')}
                            </p>
                        )}
                    </div>

                    {/* Automation Settings */}
                    <div>
                        <h3 className="text-sm font-semibold text-slate-300 mb-3">Automatisierung</h3>
                        <div className="space-y-3">
                            <label className="flex items-center justify-between p-3 rounded-lg bg-slate-900/50 border border-white/5 cursor-pointer">
                                <div>
                                    <p className="text-sm text-slate-200">Auto-Analyse</p>
                                    <p className="text-xs text-slate-500">Neue Tickets automatisch durch AI analysieren</p>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={autoAnalyze}
                                    onChange={(e) => setAutoAnalyze(e.target.checked)}
                                    className="rounded border-slate-600 text-cyan-500 focus:ring-cyan-500"
                                />
                            </label>
                            <label className="flex items-center justify-between p-3 rounded-lg bg-slate-900/50 border border-white/5 cursor-pointer">
                                <div>
                                    <p className="text-sm text-slate-200">Auto-Start</p>
                                    <p className="text-xs text-red-400/70">Ready-Tickets automatisch programmieren (Vorsicht!)</p>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={autoStart}
                                    onChange={(e) => setAutoStart(e.target.checked)}
                                    className="rounded border-slate-600 text-cyan-500 focus:ring-cyan-500"
                                />
                            </label>
                            <label className="flex items-center justify-between p-3 rounded-lg bg-slate-900/50 border border-white/5 cursor-pointer">
                                <div>
                                    <p className="text-sm text-slate-200">Cron-Job aktiviert</p>
                                    <p className="text-xs text-slate-500">Periodisch nach neuen Tickets suchen</p>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={cronEnabled}
                                    onChange={(e) => setCronEnabled(e.target.checked)}
                                    className="rounded border-slate-600 text-cyan-500 focus:ring-cyan-500"
                                />
                            </label>
                            {cronEnabled && (
                                <div className="pl-3">
                                    <label className="text-[10px] text-slate-500 uppercase">Intervall (Minuten)</label>
                                    <input
                                        type="number"
                                        min={5}
                                        max={60}
                                        value={cronInterval}
                                        onChange={(e) => setCronInterval(parseInt(e.target.value) || 15)}
                                        className="w-24 px-2 py-1.5 rounded bg-slate-800 border border-white/5 text-xs text-slate-300 font-mono focus:border-cyan-500/50 focus:outline-none"
                                    />
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Default Reviewer */}
                    <div>
                        <h3 className="text-sm font-semibold text-slate-300 mb-3">Standard-Reviewer</h3>
                        <input
                            type="email"
                            value={defaultReviewer}
                            onChange={(e) => setDefaultReviewer(e.target.value)}
                            placeholder="berater@firma.de"
                            className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-white/10 text-sm text-white placeholder-slate-600 focus:border-cyan-500/50 focus:outline-none"
                        />
                        <p className="text-xs text-slate-500 mt-1">Email des Beraters, der nach Fertigstellung testen soll.</p>
                    </div>
                </div>

                {/* Footer */}
                <div className="sticky bottom-0 bg-[#0D1526] border-t border-white/5 px-6 py-4 flex justify-end gap-3 rounded-b-2xl">
                    <button
                        onClick={onClose}
                        className="px-4 py-2 rounded-lg text-sm text-slate-400 hover:text-white transition-colors"
                    >
                        Abbrechen
                    </button>
                    <button
                        onClick={handleSave}
                        className="flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-600/20 border border-cyan-500/30 text-cyan-300 hover:bg-cyan-600/30 transition-all text-sm font-medium"
                    >
                        <Save className="h-4 w-4" />
                        Speichern
                    </button>
                </div>
            </div>
        </div>
    );
}
