'use client';

import React, { useState } from 'react';
import { CheckCircle2, AlertTriangle, Copy, Check, ChevronDown, ChevronUp, Download, Send, Loader2 } from 'lucide-react';
import { SwarmMarkdown } from './markdown-renderer';

interface ResultPanelProps {
    status: string;
    resultSummary: string | null;
    finishedAt: string | null;
    workspaceName?: string | null;
    swarmId?: string;
}

/**
 * V3 Result-Panel: rendert den finalen Output (workspace.result_summary)
 * prominent als Markdown unterhalb der Agent-Visualisierung.
 * Erscheint nur wenn status in ('completed', 'failed').
 */
export function ResultPanel({ status, resultSummary, finishedAt, workspaceName, swarmId }: ResultPanelProps) {
    const [copied, setCopied] = useState(false);
    const [expanded, setExpanded] = useState(true);
    const [extendOpen, setExtendOpen] = useState(false);
    const [extendText, setExtendText] = useState('');
    const [extendBusy, setExtendBusy] = useState(false);
    const [extendError, setExtendError] = useState<string | null>(null);

    if (status !== 'completed' && status !== 'failed') return null;
    if (!resultSummary) return null;

    const isOk = status === 'completed';
    const Icon = isOk ? CheckCircle2 : AlertTriangle;
    const accent = isOk ? 'emerald' : 'red';

    const handleCopy = async () => {
        await navigator.clipboard.writeText(resultSummary);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const handleDownload = () => {
        const blob = new Blob([resultSummary], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const safeName = (workspaceName ?? 'swarm-result')
            .toLowerCase()
            .replace(/[^a-z0-9-_]+/g, '-')
            .replace(/^-+|-+$/g, '') || 'swarm-result';
        a.download = `${safeName}.md`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    };

    return (
        <div className={`mx-4 mb-3 rounded-xl border bg-[#0d1729]/80 backdrop-blur-sm
            ${isOk ? 'border-emerald-500/30 shadow-lg shadow-emerald-900/20' : 'border-red-500/30 shadow-lg shadow-red-900/20'}`}>
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3 border-b border-white/5">
                <div className="flex items-center gap-3">
                    <Icon className={`w-5 h-5 text-${accent}-400`} />
                    <h3 className={`text-base font-bold uppercase tracking-wider text-${accent}-300`}>
                        {isOk ? 'Ergebnis' : 'Run-Fehler'}
                    </h3>
                    {finishedAt && (
                        <span className="text-xs text-slate-500">
                            {new Date(finishedAt).toLocaleString('de-DE', {
                                day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
                            })}
                        </span>
                    )}
                </div>
                <div className="flex items-center gap-2">
                    <button
                        onClick={handleDownload}
                        className="flex items-center gap-1.5 text-sm text-slate-200 hover:text-white px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 transition-colors"
                        title="Als .md herunterladen"
                    >
                        <Download className="w-4 h-4" />
                        Download
                    </button>
                    <button
                        onClick={handleCopy}
                        className="flex items-center gap-1.5 text-sm text-slate-200 hover:text-white px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 transition-colors"
                        title="Markdown kopieren"
                    >
                        {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                        {copied ? 'Kopiert' : 'Kopieren'}
                    </button>
                    <button
                        onClick={() => setExpanded(v => !v)}
                        className="text-slate-300 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
                        title={expanded ? 'Einklappen' : 'Ausklappen'}
                    >
                        {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                </div>
            </div>

            {/* Body */}
            {expanded && (
                <div className="px-6 py-5 max-h-[50vh] overflow-y-auto custom-scrollbar">
                    <SwarmMarkdown content={resultSummary} />
                </div>
            )}

            {/* M3-extend: Folge-Auftrag, Lead-Coord wacht auf und läuft weiter */}
            {expanded && swarmId && (
                <div className="border-t border-white/5 px-5 py-4">
                    {!extendOpen ? (
                        <button
                            onClick={() => setExtendOpen(true)}
                            className="text-sm text-cyan-300 hover:text-cyan-100 flex items-center gap-2 px-3 py-2 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 transition-colors"
                        >
                            <Send className="w-4 h-4" />
                            Folge-Auftrag an den Schwarm
                        </button>
                    ) : (
                        <div className="space-y-3">
                            <label className="block text-xs font-bold uppercase tracking-widest text-slate-400">
                                Folge-Auftrag
                            </label>
                            <textarea
                                value={extendText}
                                onChange={(e) => setExtendText(e.target.value)}
                                rows={3}
                                placeholder="z.B. 'Der Output ist gut, aber bitte ergänze noch eine Zusammenfassung in 3 Bullet-Points am Anfang.'"
                                disabled={extendBusy}
                                className="w-full px-3 py-2 rounded-lg text-sm bg-[#0B1120] border border-[#2d3136]
                                    text-slate-100 placeholder-slate-500
                                    focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/30
                                    resize-none disabled:opacity-50"
                            />
                            {extendError && (
                                <div className="text-xs text-red-400">{extendError}</div>
                            )}
                            <div className="flex items-center gap-2 justify-end">
                                <button
                                    onClick={() => { setExtendOpen(false); setExtendText(''); setExtendError(null); }}
                                    disabled={extendBusy}
                                    className="text-sm text-slate-400 hover:text-slate-200 px-3 py-2 rounded-lg disabled:opacity-50"
                                >
                                    Abbrechen
                                </button>
                                <button
                                    onClick={async () => {
                                        if (!extendText.trim()) return;
                                        setExtendBusy(true);
                                        setExtendError(null);
                                        try {
                                            const res = await fetch(`/api/swarm/v2/${swarmId}/extend`, {
                                                method: 'POST',
                                                headers: { 'Content-Type': 'application/json' },
                                                body: JSON.stringify({ additionalMission: extendText.trim() }),
                                            });
                                            const body = await res.json().catch(() => ({}));
                                            if (!res.ok) {
                                                setExtendError(body?.error ?? `HTTP ${res.status}`);
                                                return;
                                            }
                                            setExtendText('');
                                            setExtendOpen(false);
                                        } catch (err) {
                                            setExtendError(err instanceof Error ? err.message : 'Fehler');
                                        } finally {
                                            setExtendBusy(false);
                                        }
                                    }}
                                    disabled={extendBusy || extendText.trim().length < 5}
                                    className="text-sm font-semibold text-white px-4 py-2 rounded-lg
                                        bg-gradient-to-r from-purple-600 to-cyan-600
                                        hover:from-purple-500 hover:to-cyan-500
                                        disabled:from-slate-700 disabled:to-slate-700 disabled:text-slate-500 disabled:cursor-not-allowed
                                        transition-all flex items-center gap-2"
                                >
                                    {extendBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                                    {extendBusy ? 'Sende...' : 'Schwarm fortsetzen'}
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
