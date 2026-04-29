'use client';

import React, { useState } from 'react';
import { CheckCircle2, AlertTriangle, Copy, Check, ChevronDown, ChevronUp, Download } from 'lucide-react';
import { SwarmMarkdown } from './markdown-renderer';

interface ResultPanelProps {
    status: string;
    resultSummary: string | null;
    finishedAt: string | null;
    workspaceName?: string | null;
}

/**
 * V3 Result-Panel: rendert den finalen Output (workspace.result_summary)
 * prominent als Markdown unterhalb der Agent-Visualisierung.
 * Erscheint nur wenn status in ('completed', 'failed').
 */
export function ResultPanel({ status, resultSummary, finishedAt, workspaceName }: ResultPanelProps) {
    const [copied, setCopied] = useState(false);
    const [expanded, setExpanded] = useState(true);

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
        </div>
    );
}
