"use client";

import React, { useState, useEffect, useRef } from "react";
import { Link } from "@/i18n/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
    FileText,
    ClipboardCheck,
    Loader2,
    FolderOpen,
    ChevronDown,
    ChevronRight,
    Sparkles,
    RefreshCw,
    Upload,
    Copy,
    Check,
    Settings,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Textarea } from "@/shared/components/ui/textarea";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/shared/components/ui/select";
import { Badge } from "@/shared/components/ui/badge";
import { Checkbox } from "@/shared/components/ui/checkbox";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/shared/components/ui/dialog";
import { KnowledgeSourcePicker, EMPTY_SELECTION } from "@/shared/components/knowledge-source-picker";
import type { KnowledgeSelection } from "@/shared/components/knowledge-source-picker";

import type { DevOpsProject, WorkItem, DocumentType, DocGeneratorResponse, UsedSource } from "../lib/types";
import { MODELS, WI_COLORS } from "../lib/types";
import { CLIENT_DEFAULT_MODEL } from "@/shared/config/models";

// ── Main Component ────────────────────────────────────────────

export function DocGeneratorDashboard() {
    // Document config
    const [docType, setDocType] = useState<DocumentType>("brd");
    const [selectedModel, setSelectedModel] = useState(CLIENT_DEFAULT_MODEL);
    const [additionalContext, setAdditionalContext] = useState("");
    const [customTemplate, setCustomTemplate] = useState("");
    const [showTemplateInput, setShowTemplateInput] = useState(false);

    // DevOps data
    const [projects, setProjects] = useState<DevOpsProject[]>([]);
    const [selectedProject, setSelectedProject] = useState<string>("");
    const [workItems, setWorkItems] = useState<WorkItem[]>([]);
    const [selectedWorkItemIds, setSelectedWorkItemIds] = useState<Set<number>>(new Set());
    const [loadingProjects, setLoadingProjects] = useState(false);
    const [loadingWorkItems, setLoadingWorkItems] = useState(false);

    // Generation state
    const [generating, setGenerating] = useState(false);
    const [generatedDocument, setGeneratedDocument] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);

    // Sidebar
    const [sidebarWidth, setSidebarWidth] = useState(420);
    const [isResizing, setIsResizing] = useState(false);

    // Admin flag for template-management link
    const [isAdmin, setIsAdmin] = useState(false);

    // Knowledge-Source-Picker + RAG
    const [knowledgeSelection, setKnowledgeSelection] = useState<KnowledgeSelection>(EMPTY_SELECTION);
    const [topK, setTopK] = useState(5);
    const [searchHint, setSearchHint] = useState("");
    const [showRegenerateForm, setShowRegenerateForm] = useState(false);
    const [usedSources, setUsedSources] = useState<UsedSource[]>([]);
    // Captured at generate-time so the empty-state doesn't flicker when the user
    // changes the picker after generating. 0 = no RAG ran for the visible result.
    const [lastGenerateKnowledgeCount, setLastGenerateKnowledgeCount] = useState(0);
    const [showInlineUpload, setShowInlineUpload] = useState(false);

    const resultRef = useRef<HTMLDivElement>(null);
    const abortControllerRef = useRef<AbortController | null>(null);

    // ── Load DevOps Projects ───────────────────────────────────

    useEffect(() => {
        loadProjects();
    }, []);

    // ── Detect admin role for template-management link ─────────

    useEffect(() => {
        fetch("/api/workspace/users/me")
            .then((r) => r.ok ? r.json() : null)
            .then((u) => { if (u?.role === "admin") setIsAdmin(true); })
            .catch(() => { /* not admin, non-fatal */ });
    }, []);

    const loadProjects = async () => {
        setLoadingProjects(true);
        try {
            const res = await fetch("/api/devops/projects");
            if (!res.ok) {
                setError("Projekte konnten nicht geladen werden.");
                return;
            }
            const data = await res.json();
            setProjects(Array.isArray(data) ? data : data.projects ?? []);
        } catch {
            setError("Netzwerkfehler beim Laden der Projekte.");
        } finally {
            setLoadingProjects(false);
        }
    };

    // ── Load Work Items ────────────────────────────────────────

    const loadWorkItems = async (projectId: string) => {
        setLoadingWorkItems(true);
        setWorkItems([]);
        setSelectedWorkItemIds(new Set());
        try {
            const res = await fetch(`/api/devops/workitems?projectId=${encodeURIComponent(projectId)}`);
            if (!res.ok) {
                setError("Work Items konnten nicht geladen werden.");
                return;
            }
            const data = await res.json();
            setWorkItems(Array.isArray(data) ? data : data.workItems ?? []);
        } catch {
            setError("Netzwerkfehler beim Laden der Work Items.");
        } finally {
            setLoadingWorkItems(false);
        }
    };

    // ── Toggle Work Item Selection ─────────────────────────────

    const toggleWorkItem = (id: number) => {
        setSelectedWorkItemIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const selectAll = () => {
        if (selectedWorkItemIds.size === workItems.length) {
            setSelectedWorkItemIds(new Set());
        } else {
            setSelectedWorkItemIds(new Set(workItems.map((wi) => wi.id)));
        }
    };

    // ── Generate Document ──────────────────────────────────────

    const handleGenerate = async () => {
        abortControllerRef.current?.abort();
        const controller = new AbortController();
        abortControllerRef.current = controller;

        setGenerating(true);
        setError(null);
        setGeneratedDocument(null);

        const selectedItems = workItems.filter((wi) => selectedWorkItemIds.has(wi.id));
        const projectName = projects.find((p) => p.id === selectedProject)?.name;

        try {
            const res = await fetch("/api/doc-generator", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                signal: controller.signal,
                body: JSON.stringify({
                    documentType: docType,
                    model: selectedModel,
                    workItems: selectedItems.length > 0 ? selectedItems : undefined,
                    context: additionalContext || undefined,
                    projectName: projectName || undefined,
                    template: showTemplateInput && customTemplate ? customTemplate : undefined,
                    knowledgeSelection: totalKnowledge > 0 ? knowledgeSelection : undefined,
                    searchHint: searchHint || undefined,
                    topK,
                }),
            });

            const data: DocGeneratorResponse = await res.json();
            if (data.success && data.document) {
                setGeneratedDocument(data.document);
                setUsedSources(data.usedSources ?? []);
                setLastGenerateKnowledgeCount(totalKnowledge);
                setTimeout(() => resultRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
            } else {
                setError(data.error || "Fehler bei der Dokumentgenerierung");
            }
        } catch (e: unknown) {
            if (e instanceof DOMException && e.name === "AbortError") return;
            const message = e instanceof Error ? e.message : "Netzwerkfehler";
            setError(message);
        } finally {
            setGenerating(false);
            abortControllerRef.current = null;
        }
    };

    const handleCancel = () => {
        abortControllerRef.current?.abort();
        setGenerating(false);
    };

    // ── Copy to Clipboard ──────────────────────────────────────

    const handleCopy = async () => {
        if (!generatedDocument) return;
        try {
            await navigator.clipboard.writeText(generatedDocument);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            setError("Kopieren in die Zwischenablage fehlgeschlagen.");
        }
    };

    // ── Resizing Logic ─────────────────────────────────────────

    useEffect(() => {
        const resize = (e: MouseEvent) => {
            if (isResizing) {
                const w = e.clientX;
                if (w > 300 && w < 700) setSidebarWidth(w);
            }
        };
        const stop = () => setIsResizing(false);
        if (isResizing) {
            window.addEventListener("mousemove", resize);
            window.addEventListener("mouseup", stop);
        }
        return () => {
            window.removeEventListener("mousemove", resize);
            window.removeEventListener("mouseup", stop);
        };
    }, [isResizing]);

    // ── Derived ────────────────────────────────────────────────

    const totalKnowledge =
        knowledgeSelection.customerHubs.length +
        knowledgeSelection.sharedHubs.length +
        knowledgeSelection.transcriptIds.length +
        knowledgeSelection.inlineFiles.length;

    const canGenerate = !generating && (
        selectedWorkItemIds.size > 0 ||
        additionalContext.trim().length > 0 ||
        totalKnowledge > 0
    );

    // ── Render ─────────────────────────────────────────────────

    return (
        <div className="h-[calc(100vh-3.5rem-2.5rem)] bg-[#020617] text-white flex overflow-hidden">
            {/* ══════════════════════ SIDEBAR ══════════════════════ */}
            <div
                style={{ width: sidebarWidth }}
                className="flex-shrink-0 bg-slate-950/50 border-r border-slate-700 flex flex-col relative"
            >
                {/* Header */}
                <div className="p-4 border-b border-slate-700">
                    <div className="flex items-center gap-3 mb-4">
                        <div className="flex-1">
                            <h1 className="font-bold text-lg">Doc Generator</h1>
                            <p className="text-xs text-slate-300">BRD & SVD per KI erstellen</p>
                        </div>
                        {isAdmin && (
                            <Link href="/doc-generator/admin/templates">
                                <Button variant="ghost" size="icon" title="Vorlagen verwalten" className="text-slate-400 hover:text-white">
                                    <Settings className="w-4 h-4" />
                                </Button>
                            </Link>
                        )}
                    </div>

                    {/* Document Type Toggle */}
                    <div className="flex gap-2 mb-4">
                        <button
                            onClick={() => setDocType("brd")}
                            className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl border transition-all text-sm font-medium ${
                                docType === "brd"
                                    ? "bg-rose-500/15 border-rose-500/40 text-rose-400"
                                    : "bg-slate-900/50 border-slate-700 text-slate-300 hover:text-slate-300 hover:border-slate-700"
                            }`}
                        >
                            <FileText className="w-4 h-4" />
                            BRD
                        </button>
                        <button
                            onClick={() => setDocType("svd")}
                            className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl border transition-all text-sm font-medium ${
                                docType === "svd"
                                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-400"
                                    : "bg-slate-900/50 border-slate-700 text-slate-300 hover:text-slate-300 hover:border-slate-700"
                            }`}
                        >
                            <ClipboardCheck className="w-4 h-4" />
                            SVD
                        </button>
                    </div>

                    {/* Model Selector */}
                    <div className="mb-4">
                        <label className="text-xs text-slate-300 mb-1.5 block">KI-Modell</label>
                        <Select value={selectedModel} onValueChange={setSelectedModel}>
                            <SelectTrigger className="bg-slate-900/50 border-slate-700 text-sm">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {MODELS.map((m) => (
                                    <SelectItem key={m.value} value={m.value}>
                                        {m.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    {/* Project Selector */}
                    <div className="mb-4">
                        <label className="text-xs text-slate-300 mb-1.5 block">DevOps-Projekt</label>
                        <div className="flex gap-2">
                            <Select
                                value={selectedProject}
                                onValueChange={(v) => {
                                    setSelectedProject(v);
                                    loadWorkItems(v);
                                }}
                            >
                                <SelectTrigger className="bg-slate-900/50 border-slate-700 text-sm flex-1">
                                    <SelectValue placeholder={loadingProjects ? "Lade..." : "Projekt wählen..."} />
                                </SelectTrigger>
                                <SelectContent>
                                    {projects.map((p) => (
                                        <SelectItem key={p.id} value={p.id}>
                                            {p.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <Button
                                variant="ghost"
                                size="icon"
                                onClick={loadProjects}
                                className="text-slate-400 hover:text-white"
                                title="Projekte neu laden"
                            >
                                <RefreshCw className={`w-4 h-4 ${loadingProjects ? "animate-spin" : ""}`} />
                            </Button>
                        </div>
                    </div>
                </div>

                {/* Knowledge-Source-Picker */}
                <div className="px-4 py-3 border-b border-slate-700">
                    <KnowledgeSourcePicker value={knowledgeSelection} onChange={setKnowledgeSelection} topK={topK} />
                    <button
                        onClick={() => setShowInlineUpload(true)}
                        className="mt-2 text-xs text-slate-400 hover:text-cyan-300 flex items-center gap-1 transition-colors"
                    >
                        + Transcript hochladen
                    </button>
                </div>

                {/* Work Items List */}
                <div className="flex-1 flex flex-col overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-700 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <FolderOpen className="w-4 h-4 text-slate-300" />
                            <span className="text-sm font-medium text-slate-300">Work Items</span>
                            {workItems.length > 0 && (
                                <Badge variant="outline" className="text-[10px] border-slate-700 text-slate-300">
                                    {selectedWorkItemIds.size}/{workItems.length}
                                </Badge>
                            )}
                        </div>
                        {workItems.length > 0 && (
                            <button onClick={selectAll} className="text-xs text-slate-300 hover:text-slate-300 transition-colors">
                                {selectedWorkItemIds.size === workItems.length ? "Keine" : "Alle"}
                            </button>
                        )}
                    </div>

                    <ScrollArea className="flex-1">
                        {loadingWorkItems ? (
                            <div className="flex items-center justify-center py-12 text-slate-300">
                                <Loader2 className="w-5 h-5 animate-spin mr-2" />
                                Lade Work Items...
                            </div>
                        ) : workItems.length === 0 ? (
                            <div className="text-center py-12 px-4">
                                <FolderOpen className="w-8 h-8 text-slate-500 mx-auto mb-3" />
                                <p className="text-sm text-slate-400">
                                    {selectedProject
                                        ? "Keine Work Items gefunden."
                                        : "Wähle ein DevOps-Projekt, um Work Items zu laden."}
                                </p>
                            </div>
                        ) : (
                            <div className="p-2 space-y-1">
                                {workItems.map((wi) => {
                                    const isSelected = selectedWorkItemIds.has(wi.id);
                                    const typeColor = WI_COLORS[wi.fields["System.WorkItemType"]] || "bg-slate-500/20 text-slate-400 border-slate-500/30";
                                    return (
                                        <button
                                            key={wi.id}
                                            onClick={() => toggleWorkItem(wi.id)}
                                            className={`w-full text-left p-3 rounded-lg border transition-all ${
                                                isSelected
                                                    ? "bg-slate-800/80 border-rose-500/30"
                                                    : "bg-transparent border-transparent hover:bg-slate-900/50"
                                            }`}
                                        >
                                            <div className="flex items-start gap-2.5">
                                                <div className="mt-0.5">
                                                    <Checkbox checked={isSelected} className="border-slate-600" />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center gap-2 mb-1">
                                                        <span className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${typeColor}`}>
                                                            {wi.fields["System.WorkItemType"]}
                                                        </span>
                                                        <span className="text-[10px] text-slate-400">#{wi.id}</span>
                                                    </div>
                                                    <p className={`text-sm truncate ${isSelected ? "text-white" : "text-slate-400"}`}>
                                                        {wi.fields["System.Title"]}
                                                    </p>
                                                    <p className="text-[10px] text-slate-400 mt-0.5">
                                                        {wi.fields["System.State"]}
                                                        {wi.fields["System.AssignedTo"]?.displayName && ` • ${wi.fields["System.AssignedTo"].displayName}`}
                                                    </p>
                                                </div>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </ScrollArea>
                </div>

                {/* Resize Handle */}
                <div
                    onMouseDown={(e) => { setIsResizing(true); e.preventDefault(); }}
                    className={`absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-rose-500/50 transition-colors z-50 ${
                        isResizing ? "bg-rose-500" : "bg-transparent"
                    }`}
                />
            </div>

            {/* ══════════════════════ MAIN CONTENT ══════════════════════ */}
            <div className="flex-1 flex flex-col h-full overflow-hidden">
                {/* Header */}
                <div className="h-16 border-b border-slate-700 bg-slate-950/30 backdrop-blur-sm flex items-center justify-between px-6 shrink-0">
                    <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${docType === "brd" ? "bg-rose-500/15 text-rose-400" : "bg-emerald-500/15 text-emerald-400"}`}>
                            {docType === "brd" ? <FileText className="w-5 h-5" /> : <ClipboardCheck className="w-5 h-5" />}
                        </div>
                        <div>
                            <h2 className="font-bold text-white">
                                {docType === "brd" ? "Business Requirements Document" : "Solution Verification Document"}
                            </h2>
                            <p className="text-xs text-slate-300">
                                {docType === "brd"
                                    ? "Anforderungsdokument aus DevOps Work Items generieren"
                                    : "Abnahme- & Verifikationsdokument aus DevOps Work Items generieren"}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        {generatedDocument && (
                            <>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={handleCopy}
                                    className="text-slate-400 hover:text-white"
                                >
                                    {copied ? <Check className="w-4 h-4 mr-1.5 text-green-400" /> : <Copy className="w-4 h-4 mr-1.5" />}
                                    {copied ? "Kopiert!" : "Kopieren"}
                                </Button>
                            </>
                        )}
                    </div>
                </div>

                {/* Content Area */}
                <ScrollArea className="flex-1">
                    <div className="max-w-5xl mx-auto p-8">
                        {/* Context & Template Inputs */}
                        <div className="mb-8 space-y-4">
                            <div>
                                <label className="text-sm text-slate-400 mb-2 block font-medium">
                                    Zusätzlicher Kontext (optional)
                                </label>
                                <Textarea
                                    value={additionalContext}
                                    onChange={(e) => setAdditionalContext(e.target.value)}
                                    placeholder="Beschreibe den Hintergrund, spezielle Anforderungen oder Rahmenbedingungen für das Dokument..."
                                    className="bg-slate-900/50 border-slate-700 text-slate-200 min-h-[100px] text-sm placeholder:text-slate-400 focus:border-rose-500/50 focus:ring-rose-500/20"
                                />
                            </div>

                            {/* Template Toggle */}
                            <button
                                onClick={() => setShowTemplateInput(!showTemplateInput)}
                                className="flex items-center gap-2 text-sm text-slate-300 hover:text-slate-300 transition-colors"
                            >
                                {showTemplateInput ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                <Upload className="w-4 h-4" />
                                Eigene Word-Vorlage / Template einfügen
                            </button>

                            {showTemplateInput && (
                                <Textarea
                                    value={customTemplate}
                                    onChange={(e) => setCustomTemplate(e.target.value)}
                                    placeholder="Füge hier deine Dokumentvorlage ein (Struktur, Platzhalter, Formatvorgaben)..."
                                    className="bg-slate-900/50 border-slate-700 text-slate-200 min-h-[150px] text-sm placeholder:text-slate-400 focus:border-amber-500/50 focus:ring-amber-500/20"
                                />
                            )}

                            {/* Generate / Cancel Button */}
                            {generating ? (
                                <Button
                                    onClick={handleCancel}
                                    className="w-full h-14 text-base font-semibold rounded-xl bg-slate-700 hover:bg-slate-600 transition-all"
                                >
                                    <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                                    Generierung abbrechen
                                </Button>
                            ) : (
                                <Button
                                    onClick={handleGenerate}
                                    disabled={!canGenerate}
                                    className={`w-full h-14 text-base font-semibold rounded-xl transition-all ${
                                        docType === "brd"
                                            ? "bg-rose-600 hover:bg-rose-500 disabled:bg-slate-800"
                                            : "bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800"
                                    } disabled:text-slate-400 disabled:cursor-not-allowed`}
                                >
                                    <Sparkles className="w-5 h-5 mr-2" />
                                    {docType === "brd" ? "BRD generieren" : "SVD generieren"}
                                    {selectedWorkItemIds.size > 0 && (
                                        <span className="ml-2 text-sm opacity-70">
                                            ({selectedWorkItemIds.size} Work Items)
                                        </span>
                                    )}
                                </Button>
                            )}
                        </div>

                        {/* Error */}
                        {error && (
                            <div className="mb-8 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
                                <strong>Fehler:</strong> {error}
                            </div>
                        )}

                        {/* Generated Document */}
                        {generatedDocument && (
                            <div ref={resultRef} className="animate-in fade-in slide-in-from-bottom-4 duration-500">
                                <div className="flex items-center gap-3 mb-4">
                                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${docType === "brd" ? "bg-rose-500/15 text-rose-400" : "bg-emerald-500/15 text-emerald-400"}`}>
                                        {docType === "brd" ? <FileText className="w-4 h-4" /> : <ClipboardCheck className="w-4 h-4" />}
                                    </div>
                                    <h3 className="text-lg font-bold text-white">
                                        Generiertes {docType === "brd" ? "BRD" : "SVD"}
                                    </h3>
                                    <Badge className={docType === "brd" ? "bg-rose-500/20 text-rose-400 border-rose-500/30" : "bg-emerald-500/20 text-emerald-400 border-emerald-500/30"}>
                                        Fertig
                                    </Badge>
                                </div>

                                <div className="bg-slate-900/60 border border-slate-700 rounded-2xl p-8 prose prose-invert prose-sm max-w-none
                                    prose-headings:text-white prose-headings:font-bold
                                    prose-h1:text-2xl prose-h1:mb-4 prose-h1:mt-8 prose-h1:border-b prose-h1:border-slate-700 prose-h1:pb-3
                                    prose-h2:text-xl prose-h2:mb-3 prose-h2:mt-6
                                    prose-h3:text-base prose-h3:mb-2 prose-h3:mt-4 prose-h3:text-slate-300
                                    prose-p:text-slate-300 prose-p:leading-relaxed
                                    prose-li:text-slate-300
                                    prose-strong:text-white
                                    prose-table:border-slate-700
                                    prose-th:bg-slate-800/50 prose-th:text-slate-300 prose-th:border-slate-700 prose-th:px-3 prose-th:py-2
                                    prose-td:border-slate-700 prose-td:px-3 prose-td:py-2
                                    prose-code:bg-slate-800 prose-code:text-rose-300 prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded
                                    prose-a:text-cyan-400
                                ">
                                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                        {generatedDocument}
                                    </ReactMarkdown>
                                </div>

                                {/* Empty-state: knowledge sources picked but RAG returned nothing */}
                                {usedSources.length === 0 && lastGenerateKnowledgeCount > 0 && (
                                    <div className="mt-8 rounded-lg border border-amber-700/40 bg-amber-950/20 p-4">
                                        <h3 className="text-sm font-semibold text-amber-300">📚 Verwendete Quellen</h3>
                                        <p className="text-xs text-amber-200/80 mt-1">
                                            Keine relevanten Treffer in den ausgewählten Quellen für diese Generierung. Versuche
                                            einen Suchhinweis oder einen höheren topK über „Mit erweiterter Suche neu generieren".
                                        </p>
                                        <button
                                            onClick={() => setShowRegenerateForm((v) => !v)}
                                            className="mt-2 text-xs text-cyan-400 hover:text-cyan-300 transition-colors"
                                        >
                                            {showRegenerateForm ? "Abbrechen" : "Mit erweiterter Suche neu generieren ▾"}
                                        </button>
                                        {showRegenerateForm && (
                                            <div className="space-y-2 pt-2 mt-2 border-t border-amber-800/40">
                                                <div>
                                                    <label className="text-[10px] text-amber-200/70">Suchhinweis (optional)</label>
                                                    <input
                                                        value={searchHint}
                                                        onChange={(e) => setSearchHint(e.target.value)}
                                                        placeholder="z.B. 'Approval-Workflow', 'Posting-Setup'..."
                                                        className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-white mt-1"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="text-[10px] text-amber-200/70">Treffer pro Quelle: {topK}</label>
                                                    <input type="range" min={1} max={20} value={topK} onChange={(e) => setTopK(Number(e.target.value))} className="w-full" />
                                                </div>
                                                <button onClick={() => { setShowRegenerateForm(false); void handleGenerate(); }} className="w-full bg-cyan-600 hover:bg-cyan-500 text-white text-xs px-3 py-1.5 rounded">
                                                    Neu generieren
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* Used Sources Panel */}
                                {usedSources.length > 0 && (
                                    <div className="mt-8 rounded-lg border border-slate-700 bg-slate-900/50 p-4 space-y-2">
                                        <h3 className="text-sm font-semibold text-slate-200">Verwendete Quellen ({usedSources.length})</h3>
                                        <ul className="space-y-1 text-xs text-slate-400">
                                            {usedSources.map((s, i) => (
                                                <li key={i} className="flex items-start gap-2">
                                                    <span className="text-slate-500">•</span>
                                                    <span>
                                                        <span className="text-slate-300">[{s.source}{s.object ? ` — ${s.object}` : ""}]</span>
                                                        <span className="ml-2 text-slate-500">Score {s.score.toFixed(2)} · {s.originIndex}</span>
                                                        <div className="text-slate-500 italic mt-0.5 truncate max-w-xl">{s.contentSnippet}…</div>
                                                    </span>
                                                </li>
                                            ))}
                                        </ul>
                                        <button
                                            onClick={() => setShowRegenerateForm((v) => !v)}
                                            className="mt-2 text-xs text-cyan-400 hover:text-cyan-300 transition-colors"
                                        >
                                            {showRegenerateForm ? "Abbrechen" : "Mit erweiterter Suche neu generieren ▾"}
                                        </button>
                                        {showRegenerateForm && (
                                            <div className="space-y-2 pt-2 border-t border-slate-700">
                                                <div>
                                                    <label className="text-[10px] text-slate-400">Suchhinweis (optional)</label>
                                                    <input
                                                        value={searchHint}
                                                        onChange={(e) => setSearchHint(e.target.value)}
                                                        placeholder="z.B. 'Approval-Workflow', 'Posting-Setup'..."
                                                        className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-white mt-1"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="text-[10px] text-slate-400">Treffer pro Quelle: {topK}</label>
                                                    <input
                                                        type="range"
                                                        min={1}
                                                        max={20}
                                                        value={topK}
                                                        onChange={(e) => setTopK(Number(e.target.value))}
                                                        className="w-full"
                                                    />
                                                </div>
                                                <button
                                                    onClick={() => { setShowRegenerateForm(false); void handleGenerate(); }}
                                                    className="w-full bg-cyan-600 hover:bg-cyan-500 text-white text-xs px-3 py-1.5 rounded transition-colors"
                                                >
                                                    Neu generieren
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Empty State */}
                        {!generatedDocument && !generating && !error && (
                            <div className="text-center py-24">
                                <div className="w-20 h-20 rounded-2xl bg-slate-900/50 border border-slate-700 flex items-center justify-center mx-auto mb-6">
                                    <span className="text-4xl">📄</span>
                                </div>
                                <h3 className="text-xl font-bold text-white mb-2">Dokument erstellen</h3>
                                <p className="text-slate-300 max-w-md mx-auto text-sm leading-relaxed">
                                    Wähle ein DevOps-Projekt, selektiere relevante Work Items und lass die KI
                                    ein professionelles {docType === "brd" ? "Business Requirements Document" : "Solution Verification Document"} generieren.
                                </p>
                                <div className="flex items-center justify-center gap-6 mt-8 text-xs text-slate-400">
                                    <span className="flex items-center gap-1.5">
                                        <div className="w-2 h-2 rounded-full bg-rose-500/40" />
                                        Work Items als Input
                                    </span>
                                    <span className="flex items-center gap-1.5">
                                        <div className="w-2 h-2 rounded-full bg-amber-500/40" />
                                        Eigene Vorlagen
                                    </span>
                                    <span className="flex items-center gap-1.5">
                                        <div className="w-2 h-2 rounded-full bg-emerald-500/40" />
                                        Konsistentes Format
                                    </span>
                                </div>
                            </div>
                        )}
                    </div>
                </ScrollArea>
            </div>

            {/* Inline Transcript Upload Dialog */}
            <Dialog open={showInlineUpload} onOpenChange={(o) => { if (!o) setShowInlineUpload(false); }}>
                <DialogContent className="bg-slate-900 border-slate-700 text-white max-w-xl">
                    <DialogHeader>
                        <DialogTitle>Transcript hochladen</DialogTitle>
                        <DialogDescription className="text-slate-400">
                            Persistierte Uploads stehen in zukünftigen Generierungen wieder zur Verfügung.
                            Inline-Mode injiziert den Text einmalig in den Prompt (max 8k Tokens).
                        </DialogDescription>
                    </DialogHeader>
                    <InlineUploadForm
                        onClose={() => setShowInlineUpload(false)}
                        onPersisted={(transcriptId) => {
                            setShowInlineUpload(false);
                            setKnowledgeSelection((prev) => ({
                                ...prev,
                                transcriptIds: [...prev.transcriptIds, transcriptId],
                            }));
                        }}
                        onInline={(file) => {
                            setShowInlineUpload(false);
                            setKnowledgeSelection((prev) => ({
                                ...prev,
                                inlineFiles: [...prev.inlineFiles, file],
                            }));
                        }}
                    />
                </DialogContent>
            </Dialog>
        </div>
    );
}

// ── Inline Upload Form (not exported) ────────────────────────

function InlineUploadForm({
    onClose,
    onPersisted,
    onInline,
}: {
    onClose: () => void;
    onPersisted: (id: string) => void;
    onInline: (f: { name: string; rawText: string; tokens: number }) => void;
}) {
    const [persist, setPersist] = useState(true);
    const [title, setTitle] = useState("");
    const [pasteText, setPasteText] = useState("");
    const [file, setFile] = useState<File | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const submit = async () => {
        setBusy(true);
        setError(null);
        try {
            const fd = new FormData();
            fd.append("persist", String(persist));
            if (title) fd.append("title", title);
            if (file) fd.append("file", file);
            else fd.append("raw_text", pasteText);
            const res = await fetch("/api/doc-generator/upload-transcript", { method: "POST", body: fd });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
            if (data.persist) onPersisted(data.transcript_id);
            else onInline({ name: data.name, rawText: data.rawText, tokens: data.tokens });
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : "Upload fehlgeschlagen");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-3">
            <div className="flex items-center gap-2">
                <input
                    type="checkbox"
                    id="inline-persist"
                    checked={persist}
                    onChange={(e) => setPersist(e.target.checked)}
                    className="rounded"
                />
                <label htmlFor="inline-persist" className="text-sm text-slate-200">
                    Zum dauerhaften Wissen hinzufügen
                </label>
            </div>
            {persist && (
                <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Titel (Pflicht)"
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-sm text-white placeholder:text-slate-500"
                />
            )}
            <input
                type="file"
                accept=".vtt,.docx,.md,.txt"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="text-sm text-slate-300"
            />
            <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="…oder Text einfügen"
                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-sm text-white placeholder:text-slate-500 min-h-[120px]"
                disabled={!!file}
            />
            {error && <p className="text-xs text-red-400">{error}</p>}
            <div className="flex gap-2 justify-end">
                <Button variant="ghost" onClick={onClose}>
                    Abbrechen
                </Button>
                <Button onClick={submit} disabled={busy || (!file && !pasteText.trim())}>
                    {busy ? "Lade hoch…" : "Hochladen"}
                </Button>
            </div>
        </div>
    );
}
