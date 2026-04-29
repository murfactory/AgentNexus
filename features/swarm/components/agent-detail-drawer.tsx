'use client';

import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { X, User as UserIcon, Clock, Zap } from 'lucide-react';
import type { SwarmAgent } from '@/features/swarm/lib/types';

interface AgentDetailDrawerProps {
    agent: SwarmAgent | null;
    onClose: () => void;
}

/**
 * V3 Agent-Detail-Drawer: Modal-Overlay rechts, zeigt agent.last_output als Markdown.
 * Öffnet sich wenn ein Agent in der Card-View oder im Graph fokussiert wird.
 */
export function AgentDetailDrawer({ agent, onClose }: AgentDetailDrawerProps) {
    if (!agent) return null;

    return (
        <>
            {/* Backdrop */}
            <div
                onClick={onClose}
                className="fixed inset-0 bg-black/40 backdrop-blur-sm z-40"
            />

            {/* Drawer */}
            <div className="fixed right-0 top-0 bottom-0 w-[640px] max-w-[90vw] bg-[#0d1729] border-l border-white/10 z-50 flex flex-col shadow-2xl">
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-4 border-b border-white/5">
                    <div className="flex items-center gap-3 min-w-0">
                        <UserIcon className="w-6 h-6 text-cyan-400 shrink-0" />
                        <div className="min-w-0">
                            <h2 className="text-lg font-bold text-slate-100 truncate">{agent.agent_name}</h2>
                            <div className="flex items-center gap-3 text-xs text-slate-500 mt-0.5">
                                <span className={`uppercase font-medium ${
                                    agent.status === 'done' ? 'text-emerald-400'
                                    : agent.status === 'error' ? 'text-red-400'
                                    : agent.status === 'running' ? 'text-cyan-400'
                                    : 'text-slate-500'
                                }`}>
                                    {agent.status}
                                </span>
                                {agent.runtime_seconds > 0 && (
                                    <span className="flex items-center gap-1">
                                        <Clock className="w-3 h-3" />
                                        {Math.floor(agent.runtime_seconds / 60)}m {agent.runtime_seconds % 60}s
                                    </span>
                                )}
                                {agent.message_count > 0 && (
                                    <span className="flex items-center gap-1">
                                        <Zap className="w-3 h-3" />
                                        {agent.message_count} msgs
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="text-slate-400 hover:text-slate-200 p-2 rounded-lg hover:bg-white/5 transition-colors shrink-0"
                        title="Schließen"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Output */}
                <div className="flex-1 overflow-y-auto custom-scrollbar px-5 py-4">
                    {agent.current_task && agent.status === 'running' && (
                        <div className="mb-4 px-3 py-2 rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-sm text-cyan-300">
                            <span className="font-semibold uppercase text-xs tracking-wider mr-2">Aktiv:</span>
                            {agent.current_task}
                        </div>
                    )}

                    <h3 className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-3">Output</h3>

                    {agent.last_output ? (
                        <div className="prose prose-invert prose-base max-w-none
                            prose-headings:text-white prose-headings:font-bold
                            prose-h1:text-2xl prose-h2:text-xl prose-h3:text-lg
                            prose-p:text-slate-100 prose-p:leading-relaxed
                            prose-strong:text-white prose-strong:font-semibold
                            prose-code:text-cyan-300 prose-code:bg-slate-800/60 prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded prose-code:before:content-none prose-code:after:content-none
                            prose-pre:bg-slate-900/80 prose-pre:border prose-pre:border-white/10
                            prose-a:text-cyan-300 prose-a:no-underline hover:prose-a:underline
                            prose-li:text-slate-100 prose-li:my-1
                            prose-blockquote:text-slate-200 prose-blockquote:border-l-cyan-500/50
                            prose-hr:border-white/10">
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>{agent.last_output}</ReactMarkdown>
                        </div>
                    ) : (
                        <p className="text-sm text-slate-500 italic">
                            Noch keine Ausgabe. Der Agent läuft noch oder hat nichts produziert.
                        </p>
                    )}
                </div>
            </div>
        </>
    );
}
