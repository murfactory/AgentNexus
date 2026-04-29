'use client';

import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CheckCircle2, AlertTriangle, Copy, Check, ChevronDown, ChevronUp } from 'lucide-react';

interface ResultPanelProps {
    status: string;
    resultSummary: string | null;
    finishedAt: string | null;
}

/**
 * V3 Result-Panel: rendert den finalen Output (workspace.result_summary)
 * prominent als Markdown unterhalb der Agent-Visualisierung.
 * Erscheint nur wenn status in ('completed', 'failed').
 */
export function ResultPanel({ status, resultSummary, finishedAt }: ResultPanelProps) {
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
                        onClick={handleCopy}
                        className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-200 px-3 py-1.5 rounded-lg hover:bg-white/5 transition-colors"
                        title="Markdown kopieren"
                    >
                        {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                        {copied ? 'Kopiert' : 'Kopieren'}
                    </button>
                    <button
                        onClick={() => setExpanded(v => !v)}
                        className="text-slate-400 hover:text-slate-200 p-1.5 rounded-lg hover:bg-white/5 transition-colors"
                        title={expanded ? 'Einklappen' : 'Ausklappen'}
                    >
                        {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                </div>
            </div>

            {/* Body */}
            {expanded && (
                <div className="px-5 py-4 max-h-[40vh] overflow-y-auto custom-scrollbar
                    prose prose-invert prose-sm max-w-none
                    prose-headings:text-slate-100 prose-p:text-slate-300
                    prose-strong:text-slate-100 prose-code:text-cyan-300
                    prose-a:text-cyan-400 prose-li:text-slate-300">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{resultSummary}</ReactMarkdown>
                </div>
            )}
        </div>
    );
}
