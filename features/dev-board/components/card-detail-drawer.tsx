"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { X, Brain, Play, ChevronRight, ExternalLink, Clock, GitBranch, MessageSquare, CheckCircle, AlertTriangle, XCircle, FileText, Shield, Zap, History, RefreshCw, Trash2, Sparkles, TrendingUp } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import type { BoardCard, BoardConfig } from "./kanban-board";
import { customerApi } from "@/features/knowledge/lib/customer-api";

const LANE_LABELS: Record<string, string> = {
    design: "Design",
    analysis: "Analyse",
    approval: "Approval",
    coding: "Coding",
    code_review: "Code Review",
    optimizing: "Optimizing",
    consultant_test: "Berater Test",
    failed_consultant: "Failed Consultant",
    customer_test: "Kunden Test (UAT)",
    failed_customer: "Failed Customer",
    go_live: "Go Live",
    done: "Done",
};

interface CardDetailDrawerProps {
    card: BoardCard;
    config?: BoardConfig | null;
    onClose: () => void;
    onAnalyze: (cardId: string) => void;
    onAutomate: (cardId: string) => void;
    onMove: (cardId: string, lane: string) => void;
    onRefresh: () => void;
}

interface CardEvent {
    id: string;
    event_type: string;
    field_name: string | null;
    from_value: string | null;
    to_value: string | null;
    source: string | null;
    actor: string | null;
    message: string | null;
    metadata: string | null;
    created_at: string;
}

const EVENT_TYPE_LABELS: Record<string, string> = {
    state_change: 'Status geändert',
    lane_change: 'Spalte gewechselt',
    field_change: 'Feld geändert',
    analysis: 'KI-Analyse',
    automation: 'Automation',
    comment_posted: 'Kommentar gepostet',
    reminder: 'Erinnerung',
    optimizing_started: 'Optimizing gestartet',
    uat_triggered: 'UAT Deploy',
    prod_triggered: 'PROD Deploy',
    auto_dev_triggered: 'Auto-Development',
};

const SOURCE_LABELS: Record<string, string> = {
    devops: 'DevOps',
    board: 'Board',
    claude: 'Claude',
    cron: 'Cron',
    user: 'User',
};

export function CardDetailDrawer({ card, config, onClose, onAnalyze, onAutomate, onMove, onRefresh }: CardDetailDrawerProps) {
    const locale = useLocale();
    const [activeTab, setActiveTab] = useState<'details' | 'insights' | 'analysis' | 'brief' | 'automation' | 'history'>('details');
    const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set());
    const [events, setEvents] = useState<CardEvent[]>([]);
    const [eventsLoading, setEventsLoading] = useState(false);
    const analysis = card.ai_analysis ? JSON.parse(card.ai_analysis) : null;
    const automationLogs = card.automation_log ? JSON.parse(card.automation_log) : [];

    // ── Analyse-Status: Zeit-Counter, sichtbar im UI während des AI-Calls ──
    // Der gpt-5.4-Reasoning-Call dauert 30–120s; ohne Feedback wirkt das UI tot.
    const [analyzing, setAnalyzing] = useState(false);
    const [analyzeElapsed, setAnalyzeElapsed] = useState(0);
    const TYPICAL_ANALYZE_SECONDS = 60;

    useEffect(() => {
        if (!analyzing) { setAnalyzeElapsed(0); return; }
        const startedAt = Date.now();
        const interval = setInterval(() => {
            setAnalyzeElapsed(Math.floor((Date.now() - startedAt) / 1000));
        }, 1000);
        return () => clearInterval(interval);
    }, [analyzing]);

    const runAnalyze = async () => {
        setAnalyzing(true);
        try {
            await onAnalyze(card.id);
        } finally {
            setAnalyzing(false);
        }
    };

    // Resolve knowledgeIndex from board config for this card's project
    const knowledgeIndex = config?.project_repo_map?.[card.devops_project]?.knowledgeIndex ?? null;

    // Look up the customer slug so we can deep-link to the Kunden-Hub
    const [customerSlug, setCustomerSlug] = useState<string | null>(null);
    useEffect(() => {
        if (!knowledgeIndex) { setCustomerSlug(null); return; }
        void customerApi.list().then((r) => {
            const c = r.customers.find((x) => x.primary_index === knowledgeIndex);
            setCustomerSlug(c?.slug ?? null);
        }).catch(() => {});
    }, [knowledgeIndex]);

    const loadEvents = async () => {
        setEventsLoading(true);
        try {
            const res = await fetch(`/api/dev-board/cards/${card.id}/events`);
            const data = await res.json();
            setEvents(data.events || []);
        } catch {
            setEvents([]);
        } finally {
            setEventsLoading(false);
        }
    };

    useEffect(() => {
        if (activeTab === 'history') loadEvents();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTab, card.id]);

    // AI Insights state
    const [insights, setInsights] = useState<any>(null);
    const [insightsLoading, setInsightsLoading] = useState(false);
    const [insightsError, setInsightsError] = useState<string | null>(null);

    const loadInsights = async () => {
        setInsightsLoading(true);
        setInsightsError(null);
        try {
            const res = await fetch(`/api/dev-board/cards/${card.id}/insights`, { method: 'POST' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Insights generation failed');
            setInsights(data);
        } catch (err: any) {
            setInsightsError(err.message);
        } finally {
            setInsightsLoading(false);
        }
    };

    const [cancelling, setCancelling] = useState(false);
    const handleCancel = async (force: boolean = false) => {
        const reason = window.prompt(force
            ? "⚠️ FORCE-Cancel. Code kann in PROD sein! Grund eingeben:"
            : "Grund für das Verwerfen des Tickets?");
        if (reason === null) return;
        if (!confirm(`Ticket AB#${card.work_item_id} wirklich verwerfen?`)) return;
        setCancelling(true);
        try {
            const res = await fetch(`/api/dev-board/cards/${card.id}/cancel`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ reason, force }),
            });
            const data = await res.json();
            if (!res.ok) {
                // 409 = blocked — offer force option
                if (res.status === 409 && !force) {
                    if (confirm(`${data.strategyReason}\n\n${data.hint}\n\nTrotzdem verwerfen (Force)?`)) {
                        await handleCancel(true);
                        return;
                    }
                } else {
                    alert(`Fehler: ${data.error || 'unbekannt'}`);
                }
            } else {
                alert(`Cancel erfolgreich (${data.strategy}).\n\n${data.strategyReason}\n\nLogs:\n${(data.logs || []).join('\n')}`);
                onRefresh();
                onClose();
            }
        } catch (err: any) {
            alert(`Fehler: ${err.message}`);
        } finally {
            setCancelling(false);
        }
    };

    const toggleSection = (key: string) => {
        setExpandedSections(prev => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key); else next.add(key);
            return next;
        });
    };

    const sectionStatusIcon = (status: string) => {
        if (status === 'present') return <CheckCircle className="h-4 w-4 text-emerald-400" />;
        if (status === 'partial') return <AlertTriangle className="h-4 w-4 text-amber-400" />;
        return <XCircle className="h-4 w-4 text-red-400" />;
    };

    return (
        <div className="fixed inset-0 z-50 flex justify-end" onClick={onClose}>
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
            <div
                className="relative w-full max-w-lg bg-[#0D1526] border-l border-white/10 h-full overflow-y-auto animate-in slide-in-from-right"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="sticky top-0 bg-[#0D1526]/95 backdrop-blur-md z-10 border-b border-white/5 px-6 py-4">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-mono text-slate-500">#{card.work_item_id}</span>
                            <Badge variant="outline" className="text-[10px] text-white">{card.work_item_type}</Badge>
                            <Badge variant="secondary" className="text-[10px]">{LANE_LABELS[card.lane]}</Badge>
                            <a
                                href={`https://${process.env.NEXT_PUBLIC_AZURE_DEVOPS_ORG || 'rsmesmicrosoft'}.visualstudio.com/${encodeURIComponent(card.devops_project)}/_workitems/edit/${card.work_item_id}/`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] text-white bg-blue-600/20 border border-blue-500/30 hover:bg-blue-600/30 transition-colors"
                                title="Work Item in Azure DevOps öffnen"
                            >
                                <ExternalLink className="h-3 w-3" />
                                DevOps
                            </a>
                        </div>
                        <button onClick={onClose} className="text-slate-500 hover:text-white transition-colors">
                            <X className="h-5 w-5" />
                        </button>
                    </div>
                    <h2 className="text-lg font-semibold text-white mt-2">{card.title}</h2>
                    <p className="text-xs text-slate-500 mt-1">
                        {card.devops_project} / {card.iteration_path?.split("\\").pop()}
                        {customerSlug && (
                            <Link
                                href={`/${locale}/knowledge/customers/${customerSlug}`}
                                className="ml-2 text-xs text-blue-400 hover:underline"
                                target="_blank"
                            >
                                → Kunden-Hub
                            </Link>
                        )}
                    </p>
                </div>

                {/* Tabs */}
                <div className="flex border-b border-white/5 px-6">
                    {([
                        { id: 'details', label: 'Details' },
                        { id: 'insights', label: '✨ Insights' },
                        { id: 'analysis', label: 'BC-Analyse' },
                        { id: 'brief', label: 'Brief' },
                        { id: 'automation', label: 'Automation' },
                        { id: 'history', label: 'History' },
                    ] as const).map(tab => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={`px-3 py-2.5 text-xs font-medium border-b-2 transition-colors ${
                                activeTab === tab.id
                                    ? 'border-cyan-500 text-cyan-300'
                                    : 'border-transparent text-slate-500 hover:text-slate-300'
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>

                {/* Tab Content */}
                <div className="px-6 py-4 space-y-4">
                    {activeTab === 'details' && (
                        <>
                            {/* Description */}
                            <div>
                                <h4 className="text-xs font-semibold text-slate-400 uppercase mb-2">Beschreibung</h4>
                                <div
                                    className="text-sm text-slate-300 prose prose-invert prose-sm max-w-none"
                                    dangerouslySetInnerHTML={{ __html: card.description || '<span class="text-slate-600">Keine Beschreibung</span>' }}
                                />
                            </div>

                            {/* Metadata */}
                            <div className="grid grid-cols-2 gap-3">
                                <div className="p-3 rounded-lg bg-slate-800/30 border border-white/5">
                                    <p className="text-[10px] text-slate-500 uppercase mb-1">Priorität</p>
                                    <p className="text-sm text-slate-200">{card.priority === 1 ? 'Kritisch' : card.priority === 2 ? 'Hoch' : card.priority === 3 ? 'Mittel' : 'Niedrig'}</p>
                                </div>
                                <div className="p-3 rounded-lg bg-slate-800/30 border border-white/5">
                                    <p className="text-[10px] text-slate-500 uppercase mb-1">Zugewiesen</p>
                                    <p className="text-sm text-slate-200 truncate">{card.assigned_to || '-'}</p>
                                </div>
                                <div className="p-3 rounded-lg bg-slate-800/30 border border-white/5">
                                    <p className="text-[10px] text-slate-500 uppercase mb-1">Area Path</p>
                                    <p className="text-sm text-slate-200 truncate">{card.area_path || '-'}</p>
                                </div>
                                <div className="p-3 rounded-lg bg-slate-800/30 border border-white/5">
                                    <p className="text-[10px] text-slate-500 uppercase mb-1">Letzter Sync</p>
                                    <p className="text-sm text-slate-200">{card.last_synced_at ? new Date(card.last_synced_at).toLocaleString('de-DE') : '-'}</p>
                                </div>
                            </div>

                            {/* Cancel / Out of Scope */}
                            {card.lane !== 'done' && (
                                <div>
                                    <button
                                        onClick={() => handleCancel(false)}
                                        disabled={cancelling}
                                        className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-red-600/10 border border-red-500/20 text-red-300 hover:bg-red-600/20 hover:border-red-500/40 transition-all text-xs disabled:opacity-50"
                                    >
                                        {cancelling ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                                        Ticket verwerfen
                                    </button>
                                    <p className="text-[10px] text-slate-500 mt-1">
                                        Strategie hängt von Lane ab: nur State / Branch+PR löschen / Revert TEST / Revert UAT / blockiert in Go-Live
                                    </p>
                                </div>
                            )}

                            {/* Quick Actions */}
                            <div>
                                <h4 className="text-xs font-semibold text-slate-400 uppercase mb-2">Verschieben nach</h4>
                                <div className="flex flex-wrap gap-1.5">
                                    {Object.entries(LANE_LABELS).map(([laneId, label]) => (
                                        <button
                                            key={laneId}
                                            onClick={() => { onMove(card.id, laneId); onClose(); }}
                                            disabled={card.lane === laneId}
                                            className={`flex items-center gap-1 px-2.5 py-1.5 rounded text-xs transition-all ${
                                                card.lane === laneId
                                                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                                                    : 'bg-slate-800/50 text-slate-400 hover:text-white hover:bg-slate-700/50 border border-white/5'
                                            }`}
                                        >
                                            <ChevronRight className="h-3 w-3" />
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </>
                    )}

                    {activeTab === 'analysis' && (
                        <>
                            {analyzing && (
                                <div className="p-4 rounded-lg bg-amber-500/10 border border-amber-500/30">
                                    <div className="flex items-center gap-3 mb-2">
                                        <RefreshCw className="h-5 w-5 text-amber-300 animate-spin" />
                                        <div className="flex-1">
                                            <p className="text-sm font-medium text-amber-200">BC-Analyse läuft</p>
                                            <p className="text-xs text-amber-300/70">
                                                {analyzeElapsed}s vergangen · typisch 30–120s (gpt-5.4 prüft 12 Sektionen, Anhänge & RAG-Kontext)
                                            </p>
                                        </div>
                                    </div>
                                    <div className="h-1.5 bg-slate-800/50 rounded-full overflow-hidden">
                                        <div
                                            className="h-full bg-amber-400/60 transition-all duration-1000"
                                            style={{ width: `${Math.min(100, (analyzeElapsed / TYPICAL_ANALYZE_SECONDS) * 100)}%` }}
                                        />
                                    </div>
                                </div>
                            )}
                            {analysis ? (
                                <>
                                    {/* Score Header */}
                                    <div className="p-4 rounded-lg bg-slate-800/30 border border-white/5">
                                        <div className="flex items-center justify-between mb-3">
                                            <div>
                                                <span className="text-sm font-medium text-slate-300">BC-Analyse</span>
                                                {analysis.summary && (
                                                    <p className="text-xs text-slate-400 mt-1">{analysis.summary}</p>
                                                )}
                                            </div>
                                            <span className={`text-2xl font-bold ${
                                                analysis.score >= 80 ? 'text-emerald-400' :
                                                analysis.score >= 50 ? 'text-amber-400' : 'text-red-400'
                                            }`}>
                                                {analysis.score}/100
                                            </span>
                                        </div>
                                        <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                                            <div
                                                className={`h-full rounded-full ${
                                                    analysis.score >= 80 ? 'bg-emerald-500' :
                                                    analysis.score >= 50 ? 'bg-amber-500' : 'bg-red-500'
                                                }`}
                                                style={{ width: `${analysis.score}%` }}
                                            />
                                        </div>
                                        <div className="mt-2 flex items-center gap-2 flex-wrap">
                                            <Badge variant={analysis.status === 'ready' ? 'default' : 'outline'} className="text-[10px] text-white">
                                                {analysis.status === 'ready' ? 'Bereit' : analysis.status === 'needs_clarification' ? 'Klärungsbedarf' : 'Unvollständig'}
                                            </Badge>
                                            <Badge variant="outline" className="text-[10px] text-white">
                                                Komplexität: {analysis.estimatedComplexity}
                                            </Badge>
                                            {analysis.estimatedObjects?.length > 0 && (
                                                <Badge variant="outline" className="text-[10px] text-white">
                                                    ~{analysis.estimatedObjects.length} AL-Objekte
                                                </Badge>
                                            )}
                                        </div>
                                    </div>

                                    {/* 12 Sections Checklist */}
                                    {analysis.sections && (
                                        <div>
                                            <h4 className="text-xs font-semibold text-slate-400 uppercase mb-2">
                                                BC-Entwicklungs-Checkliste ({analysis.sections.filter((s: any) => s.status === 'present').length}/{analysis.sections.length} vollständig)
                                            </h4>
                                            <div className="space-y-1">
                                                {analysis.sections.map((section: any) => (
                                                    <div key={section.key} className="rounded-lg border border-white/5 overflow-hidden">
                                                        <button
                                                            onClick={() => toggleSection(section.key)}
                                                            className="w-full flex items-center gap-2 px-3 py-2 hover:bg-slate-800/30 transition-colors text-left"
                                                        >
                                                            {sectionStatusIcon(section.status)}
                                                            <span className="text-xs font-medium text-slate-200 flex-1">{section.label}</span>
                                                            <span className={`text-[10px] font-mono ${
                                                                section.score >= 80 ? 'text-emerald-400' :
                                                                section.score >= 50 ? 'text-amber-400' : 'text-red-400'
                                                            }`}>
                                                                {section.score}%
                                                            </span>
                                                            <ChevronRight className={`h-3 w-3 text-slate-600 transition-transform ${expandedSections.has(section.key) ? 'rotate-90' : ''}`} />
                                                        </button>
                                                        {expandedSections.has(section.key) && (
                                                            <div className="px-3 pb-3 pt-1 space-y-2 border-t border-white/5 bg-slate-900/30">
                                                                {section.found && (
                                                                    <div>
                                                                        <p className="text-[10px] text-emerald-400/70 uppercase mb-0.5">Gefunden</p>
                                                                        <p className="text-xs text-slate-300">{section.found}</p>
                                                                    </div>
                                                                )}
                                                                {section.missing && (
                                                                    <div>
                                                                        <p className="text-[10px] text-red-400/70 uppercase mb-0.5">Fehlt</p>
                                                                        <p className="text-xs text-slate-300">{section.missing}</p>
                                                                    </div>
                                                                )}
                                                                {section.suggestion && (
                                                                    <div>
                                                                        <p className="text-[10px] text-amber-400/70 uppercase mb-0.5">Vorschlag</p>
                                                                        <p className="text-xs text-slate-300">{section.suggestion}</p>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* Estimated Objects */}
                                    {analysis.estimatedObjects?.length > 0 && (
                                        <div>
                                            <h4 className="text-xs font-semibold text-slate-400 uppercase mb-2">Geschätzte AL-Objekte</h4>
                                            <div className="flex flex-wrap gap-1.5">
                                                {analysis.estimatedObjects.map((obj: string, i: number) => (
                                                    <span key={i} className="text-[10px] px-2 py-1 rounded bg-cyan-900/20 border border-cyan-500/20 text-cyan-300">
                                                        {obj}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* Risk Areas */}
                                    {analysis.riskAreas?.length > 0 && (
                                        <div>
                                            <h4 className="text-xs font-semibold text-red-400/70 uppercase mb-2 flex items-center gap-1">
                                                <Shield className="h-3 w-3" /> Risikobereiche
                                            </h4>
                                            <ul className="space-y-1">
                                                {analysis.riskAreas.map((risk: string, i: number) => (
                                                    <li key={i} className="text-xs text-slate-300 flex items-start gap-2">
                                                        <AlertTriangle className="h-3 w-3 text-red-400 mt-0.5 flex-shrink-0" />
                                                        {risk}
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}

                                    {/* Re-analyze Button */}
                                    <div className="flex items-center justify-between">
                                        <p className="text-[10px] text-slate-600">
                                            Analysiert: {card.ai_analyzed_at ? new Date(card.ai_analyzed_at).toLocaleString('de-DE') : '-'}
                                        </p>
                                        <button
                                            onClick={runAnalyze}
                                            disabled={analyzing}
                                            className="text-[10px] px-2 py-1 rounded bg-slate-800 border border-white/5 text-slate-400 hover:text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            {analyzing ? 'Läuft…' : 'Erneut analysieren'}
                                        </button>
                                    </div>
                                </>
                            ) : !analyzing ? (
                                <div className="text-center py-8">
                                    <Brain className="h-10 w-10 text-slate-600 mx-auto mb-3" />
                                    <p className="text-slate-400 text-sm mb-2">Noch keine BC-Analyse durchgeführt</p>
                                    <p className="text-slate-500 text-xs mb-4 max-w-xs mx-auto">
                                        Die KI prüft das Ticket auf 12 Pflicht-Sektionen für BC-Entwicklung und erstellt einen Implementation Brief.
                                    </p>
                                    <button
                                        onClick={runAnalyze}
                                        className="px-4 py-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 hover:bg-amber-500/20 transition-all text-sm"
                                    >
                                        <Brain className="h-4 w-4 inline mr-2" />
                                        BC-Analyse starten
                                    </button>
                                </div>
                            ) : null}
                        </>
                    )}

                    {activeTab === 'brief' && (
                        <>
                            {analysis?.implementationBrief ? (
                                <div>
                                    <div className="flex items-center justify-between mb-3">
                                        <h4 className="text-xs font-semibold text-slate-400 uppercase flex items-center gap-1">
                                            <FileText className="h-3 w-3" /> Implementation Brief für Claude Code
                                        </h4>
                                        <button
                                            onClick={() => {
                                                navigator.clipboard.writeText(analysis.implementationBrief);
                                            }}
                                            className="text-[10px] px-2 py-1 rounded bg-slate-800 border border-white/5 text-slate-400 hover:text-white transition-all"
                                        >
                                            Kopieren
                                        </button>
                                    </div>
                                    <div className="bg-slate-950 rounded-lg p-4 overflow-y-auto max-h-[60vh] text-xs text-slate-300 leading-relaxed whitespace-pre-wrap font-mono">
                                        {analysis.implementationBrief}
                                    </div>
                                    <p className="text-[10px] text-slate-600 mt-2">
                                        Dieses Briefing wird Claude Code als Arbeitsanweisung übergeben wenn die Automation startet.
                                    </p>
                                </div>
                            ) : (
                                <div className="text-center py-8">
                                    <FileText className="h-10 w-10 text-slate-600 mx-auto mb-3" />
                                    <p className="text-slate-400 text-sm mb-2">Kein Implementation Brief vorhanden</p>
                                    <p className="text-slate-500 text-xs">Führe zuerst eine BC-Analyse durch, um das Brief zu generieren.</p>
                                </div>
                            )}
                        </>
                    )}

                    {activeTab === 'automation' && (
                        <>
                            {/* Automation Config */}
                            <div className="space-y-3">
                                <div className="p-3 rounded-lg bg-slate-800/30 border border-white/5">
                                    <p className="text-[10px] text-slate-500 uppercase mb-1">Repository</p>
                                    <p className="text-sm text-slate-300 font-mono truncate">{card.local_repo_path || card.repo_url || 'Nicht konfiguriert'}</p>
                                </div>
                                {card.target_branch && (
                                    <div className="p-3 rounded-lg bg-slate-800/30 border border-white/5">
                                        <div className="flex items-center gap-2">
                                            <GitBranch className="h-4 w-4 text-cyan-400" />
                                            <p className="text-sm text-slate-300 font-mono">{card.target_branch}</p>
                                        </div>
                                    </div>
                                )}
                                {card.pr_url && (
                                    <a
                                        href={card.pr_url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center gap-2 p-3 rounded-lg bg-cyan-900/20 border border-cyan-500/20 text-cyan-300 hover:bg-cyan-900/30 transition-all text-sm"
                                    >
                                        <ExternalLink className="h-4 w-4" />
                                        Pull Request öffnen
                                    </a>
                                )}
                            </div>

                            {/* Status */}
                            {card.automation_status && (
                                <div className="p-3 rounded-lg bg-slate-800/30 border border-white/5">
                                    <div className="flex items-center justify-between mb-2">
                                        <span className="text-xs text-slate-400">Status</span>
                                        <Badge variant="outline" className="text-[10px]">{card.automation_status}</Badge>
                                    </div>
                                    {card.automation_started && (
                                        <div className="flex items-center gap-1 text-[10px] text-slate-500">
                                            <Clock className="h-3 w-3" />
                                            Gestartet: {new Date(card.automation_started).toLocaleString('de-DE')}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Logs */}
                            {automationLogs.length > 0 && (
                                <div>
                                    <h4 className="text-xs font-semibold text-slate-400 uppercase mb-2">Automation Log</h4>
                                    <div className="bg-slate-950 rounded-lg p-3 max-h-60 overflow-y-auto font-mono text-[11px] leading-relaxed text-slate-400 space-y-0.5">
                                        {automationLogs.map((log: string, i: number) => (
                                            <div key={i}>{log}</div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Start Button */}
                            {card.lane === 'coding' && (
                                <button
                                    onClick={() => onAutomate(card.id)}
                                    className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-cyan-600/20 border border-cyan-500/30 text-cyan-300 hover:bg-cyan-600/30 transition-all text-sm font-medium"
                                >
                                    <Play className="h-4 w-4" />
                                    Automation starten
                                </button>
                            )}
                        </>
                    )}

                    {activeTab === 'insights' && (
                        <>
                            {!insights && !insightsLoading && !insightsError && (
                                <div className="text-center py-8">
                                    <Sparkles className="h-10 w-10 text-cyan-400 mx-auto mb-3" />
                                    <p className="text-slate-300 text-sm mb-2">AI Insights für dieses Ticket</p>
                                    <p className="text-slate-500 text-xs mb-4 max-w-xs mx-auto">
                                        Claude analysiert Status, Blockers, nächste Schritte, Risiken und Aufwand — mit Kunden-Kontext aus dem Knowledge-Index.
                                    </p>
                                    <button
                                        onClick={loadInsights}
                                        className="px-4 py-2 rounded-lg bg-cyan-600/20 border border-cyan-500/30 text-cyan-300 hover:bg-cyan-600/30 transition-all text-sm"
                                    >
                                        <Sparkles className="h-4 w-4 inline mr-2" />
                                        Insights generieren
                                    </button>
                                </div>
                            )}

                            {insightsLoading && (
                                <div className="text-center py-8">
                                    <RefreshCw className="h-8 w-8 text-cyan-400 mx-auto mb-3 animate-spin" />
                                    <p className="text-slate-400 text-sm">Analysiere Ticket...</p>
                                </div>
                            )}

                            {insightsError && (
                                <div className="p-3 rounded-lg bg-red-900/20 border border-red-500/30 text-red-300 text-sm">
                                    {insightsError}
                                    <button onClick={loadInsights} className="ml-2 underline">Nochmal</button>
                                </div>
                            )}

                            {insights?.insights && (
                                <>
                                    {/* Summary */}
                                    <div className="p-4 rounded-lg bg-gradient-to-br from-cyan-900/20 to-indigo-900/10 border border-cyan-500/20">
                                        <div className="flex items-start justify-between mb-2">
                                            <div className="flex items-center gap-1.5 text-cyan-400 text-xs font-semibold uppercase">
                                                <Sparkles className="h-3 w-3" /> Executive Summary
                                            </div>
                                            <span className={`text-2xl font-bold ${
                                                insights.insights.healthScore >= 75 ? 'text-emerald-400' :
                                                insights.insights.healthScore >= 50 ? 'text-amber-400' : 'text-red-400'
                                            }`}>
                                                {insights.insights.healthScore}
                                                <span className="text-xs text-slate-500 ml-1">/100</span>
                                            </span>
                                        </div>
                                        <p className="text-sm text-slate-200">{insights.insights.summary}</p>
                                    </div>

                                    {/* Status */}
                                    <div className="p-3 rounded-lg bg-slate-800/30 border border-white/5">
                                        <p className="text-[10px] text-slate-500 uppercase mb-1">Aktueller Status</p>
                                        <p className="text-sm text-slate-200">{insights.insights.status}</p>
                                    </div>

                                    {/* Blockers */}
                                    {insights.insights.blockers?.length > 0 && (
                                        <div>
                                            <h4 className="text-xs font-semibold text-red-400/80 uppercase mb-2 flex items-center gap-1">
                                                <AlertTriangle className="h-3 w-3" /> Blockers
                                            </h4>
                                            <ul className="space-y-1">
                                                {insights.insights.blockers.map((b: string, i: number) => (
                                                    <li key={i} className="text-xs text-slate-300 p-2 rounded bg-red-900/10 border border-red-500/20">
                                                        {b}
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}

                                    {/* Next Steps */}
                                    {insights.insights.nextSteps?.length > 0 && (
                                        <div>
                                            <h4 className="text-xs font-semibold text-cyan-400/80 uppercase mb-2 flex items-center gap-1">
                                                <TrendingUp className="h-3 w-3" /> Nächste Schritte
                                            </h4>
                                            <div className="space-y-2">
                                                {insights.insights.nextSteps.map((s: any, i: number) => (
                                                    <div key={i} className="p-2 rounded bg-slate-800/30 border border-white/5">
                                                        <div className="flex items-center gap-2 mb-1">
                                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                                                                {s.role}
                                                            </span>
                                                            <span className="text-xs font-medium text-slate-200">{s.action}</span>
                                                        </div>
                                                        {s.reason && <p className="text-[11px] text-slate-400 italic">→ {s.reason}</p>}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* Risks */}
                                    {insights.insights.risks?.length > 0 && (
                                        <div>
                                            <h4 className="text-xs font-semibold text-amber-400/80 uppercase mb-2 flex items-center gap-1">
                                                <Shield className="h-3 w-3" /> Risiken
                                            </h4>
                                            <div className="space-y-1">
                                                {insights.insights.risks.map((r: any, i: number) => (
                                                    <div key={i} className={`p-2 rounded border text-xs ${
                                                        r.level === 'high' ? 'bg-red-900/10 border-red-500/30 text-red-300' :
                                                        r.level === 'medium' ? 'bg-amber-900/10 border-amber-500/30 text-amber-300' :
                                                        'bg-slate-800/30 border-white/5 text-slate-300'
                                                    }`}>
                                                        <div className="flex items-center gap-1.5">
                                                            <span className="text-[10px] uppercase font-bold">{r.level}</span>
                                                            <span>{r.description}</span>
                                                        </div>
                                                        {r.mitigation && <p className="text-[11px] opacity-80 italic mt-1">↳ {r.mitigation}</p>}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* Effort Estimate */}
                                    {insights.insights.effortEstimate && (
                                        <div className="p-3 rounded-lg bg-slate-800/30 border border-white/5">
                                            <p className="text-[10px] text-slate-500 uppercase mb-1">Aufwand</p>
                                            <div className="flex items-center gap-2 mb-1">
                                                <span className="text-sm font-bold text-slate-200 uppercase">{insights.insights.effortEstimate.size}</span>
                                                <span className="text-xs text-slate-400">· {insights.insights.effortEstimate.hours}</span>
                                            </div>
                                            <p className="text-[11px] text-slate-400">{insights.insights.effortEstimate.reasoning}</p>
                                        </div>
                                    )}

                                    {/* Key Findings */}
                                    {insights.insights.keyFindings?.length > 0 && (
                                        <div>
                                            <h4 className="text-xs font-semibold text-slate-400 uppercase mb-2">Wichtigste Erkenntnisse</h4>
                                            <ul className="space-y-1">
                                                {insights.insights.keyFindings.map((f: string, i: number) => (
                                                    <li key={i} className="text-xs text-slate-300 flex gap-2">
                                                        <span className="text-cyan-400">•</span>
                                                        {f}
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}

                                    {/* Footer */}
                                    <div className="flex items-center justify-between pt-2 border-t border-white/5">
                                        <span className="text-[10px] text-slate-600">
                                            {insights.usedKnowledgeIndex ? '✓ Mit Kunden-Kontext' : '○ Ohne Kunden-Kontext'} · {new Date(insights.generatedAt).toLocaleString('de-DE')}
                                        </span>
                                        <button
                                            onClick={loadInsights}
                                            disabled={insightsLoading}
                                            className="text-[10px] px-2 py-1 rounded bg-slate-800 border border-white/5 text-slate-400 hover:text-white transition-all"
                                        >
                                            Neu generieren
                                        </button>
                                    </div>
                                </>
                            )}
                        </>
                    )}

                    {activeTab === 'history' && (
                        <>
                            <div className="flex items-center justify-between mb-3">
                                <h4 className="text-xs font-semibold text-slate-400 uppercase flex items-center gap-1">
                                    <History className="h-3 w-3" /> Änderungshistorie
                                </h4>
                                <button
                                    onClick={loadEvents}
                                    disabled={eventsLoading}
                                    className="text-[10px] px-2 py-1 rounded bg-slate-800 border border-white/5 text-slate-400 hover:text-white transition-all flex items-center gap-1"
                                >
                                    <RefreshCw className={`h-3 w-3 ${eventsLoading ? 'animate-spin' : ''}`} />
                                    Aktualisieren
                                </button>
                            </div>

                            {eventsLoading && events.length === 0 && (
                                <div className="text-center py-8 text-slate-500 text-xs">Lade Events...</div>
                            )}

                            {!eventsLoading && events.length === 0 && (
                                <div className="text-center py-8 text-slate-500">
                                    <History className="h-8 w-8 text-slate-700 mx-auto mb-2" />
                                    <p className="text-xs">Noch keine Events erfasst</p>
                                </div>
                            )}

                            {events.length > 0 && (
                                <div className="space-y-2">
                                    {events.map(ev => {
                                        const evLabel = EVENT_TYPE_LABELS[ev.event_type] || ev.event_type;
                                        const srcLabel = ev.source ? SOURCE_LABELS[ev.source] || ev.source : '';
                                        const time = new Date(ev.created_at).toLocaleString('de-DE');
                                        const iconColor =
                                            ev.event_type === 'state_change' ? 'text-cyan-400' :
                                            ev.event_type === 'analysis' ? 'text-amber-400' :
                                            ev.event_type === 'automation' || ev.event_type === 'auto_dev_triggered' ? 'text-emerald-400' :
                                            ev.event_type === 'reminder' ? 'text-yellow-400' :
                                            ev.event_type === 'optimizing_started' ? 'text-rose-400' :
                                            ev.event_type === 'uat_triggered' || ev.event_type === 'prod_triggered' ? 'text-purple-400' :
                                            'text-slate-400';

                                        return (
                                            <div key={ev.id} className="p-3 rounded-lg bg-slate-900/50 border border-white/5">
                                                <div className="flex items-center justify-between mb-1">
                                                    <span className={`text-xs font-medium ${iconColor}`}>{evLabel}</span>
                                                    <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
                                                        {srcLabel && <Badge variant="outline" className="text-[9px]">{srcLabel}</Badge>}
                                                        <span>{time}</span>
                                                    </div>
                                                </div>
                                                {ev.message && (
                                                    <p className="text-xs text-slate-300">{ev.message}</p>
                                                )}
                                                {ev.field_name && (ev.from_value || ev.to_value) && (
                                                    <div className="mt-1.5 text-[11px] text-slate-400">
                                                        <span className="text-slate-500">{ev.field_name}:</span>{' '}
                                                        {ev.from_value && <span className="line-through text-slate-500">{ev.from_value}</span>}
                                                        {ev.from_value && ev.to_value && <span className="mx-1">→</span>}
                                                        {ev.to_value && <span className="text-slate-200">{ev.to_value}</span>}
                                                    </div>
                                                )}
                                                {ev.actor && ev.actor !== 'system' && (
                                                    <p className="text-[10px] text-slate-500 mt-1">von {ev.actor}</p>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
