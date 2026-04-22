'use client';

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useSwarmStream } from '@/shared/lib/hooks/use-swarm-stream';
import { ControlLayer } from './control-layer';
import { ExecutionLayer } from './execution-layer';
import { OperatorConsole } from './operator-console';
import { SwarmGraph } from './swarm-graph';
import { LiveActivityFeed } from './live-activity-feed';
import { TaskBoard } from './task-board';
import type { SwarmAgent } from '@/features/swarm/lib/types';
import { ArrowLeft, Pause, Play, Wifi, WifiOff, Clock, Zap, Home, LayoutGrid, Network } from 'lucide-react';
import { Link } from '@/i18n/navigation';

interface SwarmDashboardProps {
    swarmId: string;
    onBack: () => void;
}

type ViewMode = 'graph' | 'cards';

const STATUS_BADGE: Record<string, { bg: string; text: string; label: string }> = {
    setup: { bg: 'bg-slate-500/10 border-slate-500/20', text: 'text-slate-400', label: 'Setup' },
    running: { bg: 'bg-cyan-500/10 border-cyan-500/20', text: 'text-cyan-400', label: 'Running' },
    paused: { bg: 'bg-amber-500/10 border-amber-500/20', text: 'text-amber-400', label: 'Paused' },
    completed: { bg: 'bg-emerald-500/10 border-emerald-500/20', text: 'text-emerald-400', label: 'Completed' },
    failed: { bg: 'bg-red-500/10 border-red-500/20', text: 'text-red-400', label: 'Failed' },
};

export function SwarmDashboard({ swarmId, onBack }: SwarmDashboardProps) {
    const { workspace, agents, tasks, messages, connected, sendMessage } = useSwarmStream(swarmId);
    const [consoleWidth, setConsoleWidth] = useState(380);
    const [isResizing, setIsResizing] = useState(false);
    const [focusedAgentId, setFocusedAgentId] = useState<string | null>(null);
    const [viewMode, setViewMode] = useState<ViewMode>('graph');
    const resizeRef = useRef<HTMLDivElement>(null);

    // Resizable console sidebar
    const handleMouseDown = useCallback((e: React.MouseEvent) => {
        e.preventDefault();
        setIsResizing(true);
    }, []);

    useEffect(() => {
        if (!isResizing) return;

        const handleMouseMove = (e: MouseEvent) => {
            const newWidth = window.innerWidth - e.clientX;
            setConsoleWidth(Math.max(280, Math.min(600, newWidth)));
        };

        const handleMouseUp = () => setIsResizing(false);

        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp);
        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleMouseUp);
        };
    }, [isResizing]);

    const handlePauseResume = async () => {
        if (!workspace) return;
        const action = workspace.status === 'running' ? 'pause' : 'resume';
        await fetch(`/api/swarm/${swarmId}/${action}`, { method: 'POST' });
    };

    const handleAgentClick = (agent: SwarmAgent) => {
        setFocusedAgentId(prev => prev === agent.id ? null : agent.id);
    };

    if (!workspace) {
        return (
            <div className="min-h-screen bg-[#0B1120] flex items-center justify-center">
                <div className="flex flex-col items-center gap-4">
                    <div className="relative">
                        <div className="w-12 h-12 border-2 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin" />
                        <div className="absolute inset-0 w-12 h-12 border-2 border-purple-500/20 border-b-purple-500 rounded-full animate-spin" style={{ animationDirection: 'reverse', animationDuration: '1.5s' }} />
                    </div>
                    <span className="text-sm text-slate-500">Swarm wird geladen...</span>
                </div>
            </div>
        );
    }

    const statusBadge = STATUS_BADGE[workspace.status] || STATUS_BADGE.setup;
    const runningAgents = agents.filter(a => a.status === 'running').length;
    const totalRuntime = agents.reduce((sum, a) => sum + a.runtime_seconds, 0);
    const completedTasks = tasks.filter(t => t.status === 'complete').length;

    return (
        <div className="h-[calc(100vh-3.5rem-2.5rem)] w-full bg-[#0B1120] flex flex-col overflow-hidden">
            {/* Top bar */}
            <div className="h-14 border-b border-white/5 bg-slate-950/50 backdrop-blur-xl flex items-center px-4 gap-3 shrink-0 z-20">
                <button
                    onClick={onBack}
                    className="p-2 rounded-lg hover:bg-white/5 text-slate-400 hover:text-white transition-colors"
                    title="Zurück zur Workspace-Liste"
                >
                    <ArrowLeft className="w-4 h-4" />
                </button>
                <Link
                    href="/"
                    className="p-2 rounded-lg hover:bg-white/5 text-slate-400 hover:text-white transition-colors"
                    title="Zurück zum Hauptmenü"
                >
                    <Home className="w-4 h-4" />
                </Link>

                {/* Swarm info */}
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3">
                        <h1 className="text-sm font-bold text-slate-200 truncate">{workspace.name}</h1>
                        <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${statusBadge.bg} ${statusBadge.text}`}>
                            {statusBadge.label}
                        </span>
                    </div>
                    <p className="text-[10px] text-slate-500 truncate">{workspace.mission}</p>
                </div>

                {/* Stats */}
                <div className="flex items-center gap-4 text-[10px] text-slate-500">
                    <span className="flex items-center gap-1">
                        <Zap className="w-3 h-3 text-cyan-500" />
                        {runningAgents}/{agents.length} active
                    </span>
                    <span className="flex items-center gap-1 text-emerald-500/70">
                        {completedTasks}/{tasks.length} tasks
                    </span>
                    <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {Math.floor(totalRuntime / 60)}m {totalRuntime % 60}s
                    </span>
                    <span className={`flex items-center gap-1 ${connected ? 'text-emerald-500' : 'text-red-400'}`}>
                        {connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                        {connected ? 'Live' : 'Polling'}
                    </span>
                </div>

                {/* View toggle + actions */}
                <div className="flex items-center gap-2">
                    {/* View mode toggle */}
                    <div className="flex items-center bg-slate-800/50 rounded-lg border border-white/5 p-0.5">
                        <button
                            onClick={() => setViewMode('graph')}
                            className={`p-1.5 rounded-md transition-colors ${viewMode === 'graph' ? 'bg-cyan-500/20 text-cyan-400' : 'text-slate-500 hover:text-slate-300'}`}
                            title="Graph View"
                        >
                            <Network className="w-3.5 h-3.5" />
                        </button>
                        <button
                            onClick={() => setViewMode('cards')}
                            className={`p-1.5 rounded-md transition-colors ${viewMode === 'cards' ? 'bg-cyan-500/20 text-cyan-400' : 'text-slate-500 hover:text-slate-300'}`}
                            title="Card View"
                        >
                            <LayoutGrid className="w-3.5 h-3.5" />
                        </button>
                    </div>

                    <TaskBoard tasks={tasks} agents={agents} />

                    {(workspace.status === 'running' || workspace.status === 'paused') && (
                        <button
                            onClick={handlePauseResume}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors
                                ${workspace.status === 'running'
                                    ? 'border-amber-500/20 text-amber-400 hover:bg-amber-500/10'
                                    : 'border-emerald-500/20 text-emerald-400 hover:bg-emerald-500/10'
                                }`}
                        >
                            {workspace.status === 'running'
                                ? <><Pause className="w-3 h-3" /> Pause</>
                                : <><Play className="w-3 h-3" /> Resume</>
                            }
                        </button>
                    )}
                </div>
            </div>

            {/* Main content */}
            <div className="flex-1 flex overflow-hidden">
                {/* Left: Visualization area */}
                <div className="flex-1 overflow-y-auto custom-scrollbar">
                    {viewMode === 'graph' ? (
                        /* Graph View */
                        <div className="h-full flex flex-col">
                            {/* Communication graph (takes most space) */}
                            <div className="flex-1 min-h-[350px] relative">
                                {/* Subtle background radial */}
                                <div className="absolute inset-0 pointer-events-none">
                                    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-cyan-600/3 rounded-full blur-3xl" />
                                    <div className="absolute top-1/3 left-1/3 w-[300px] h-[300px] bg-purple-600/3 rounded-full blur-3xl" />
                                </div>
                                <SwarmGraph
                                    agents={agents}
                                    messages={messages}
                                    onAgentClick={handleAgentClick}
                                />
                            </div>

                            {/* Agent detail strip at bottom of graph view */}
                            <div className="border-t border-white/5 bg-slate-950/30 p-3">
                                <div className="flex gap-2 overflow-x-auto custom-scrollbar pb-1">
                                    {agents.map(a => {
                                        const isFocused = focusedAgentId === a.id;
                                        const isRunning = a.status === 'running';
                                        return (
                                            <button
                                                key={a.id}
                                                onClick={() => handleAgentClick(a)}
                                                className={`shrink-0 flex items-center gap-2 px-3 py-2 rounded-lg border transition-all text-left
                                                    ${isFocused
                                                        ? 'bg-white/5 border-cyan-500/30 shadow-lg shadow-cyan-900/10'
                                                        : 'bg-slate-900/30 border-white/5 hover:border-white/10'
                                                    }`}
                                            >
                                                <span className={`w-2 h-2 rounded-full shrink-0 ${isRunning ? 'bg-cyan-400 animate-pulse' : a.status === 'done' ? 'bg-emerald-400' : a.status === 'error' ? 'bg-red-400' : 'bg-slate-600'}`} />
                                                <div>
                                                    <div className="text-[10px] font-semibold text-slate-300">{a.agent_name}</div>
                                                    <div className="text-[9px] text-slate-600 truncate max-w-[150px]">
                                                        {a.current_task || a.last_output || a.status}
                                                    </div>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    ) : (
                        /* Card View */
                        <div className="p-6 space-y-2">
                            <div className="bg-slate-950/30 backdrop-blur-sm rounded-xl border border-white/5 p-5">
                                <ControlLayer agents={agents} onAgentClick={handleAgentClick} />
                            </div>

                            {/* Handoff divider */}
                            <div className="flex items-center gap-3 px-4">
                                <div className="flex-1 h-px bg-gradient-to-r from-transparent via-purple-500/20 to-transparent" />
                                <span className="text-[9px] font-bold uppercase tracking-[0.3em] text-slate-700">Handoff</span>
                                <div className="flex-1 h-px bg-gradient-to-r from-transparent via-cyan-500/20 to-transparent" />
                            </div>

                            <div className="bg-slate-950/30 backdrop-blur-sm rounded-xl border border-white/5 p-5">
                                <ExecutionLayer agents={agents} onAgentClick={handleAgentClick} />
                            </div>
                        </div>
                    )}
                </div>

                {/* Resize handle */}
                <div
                    ref={resizeRef}
                    onMouseDown={handleMouseDown}
                    className={`w-1.5 cursor-col-resize shrink-0 transition-colors group relative
                        ${isResizing ? 'bg-cyan-500/30' : 'bg-transparent hover:bg-white/5'}`}
                >
                    <div className="absolute inset-y-0 -left-1 -right-1" />
                    <div className={`absolute top-1/2 -translate-y-1/2 left-1/2 -translate-x-1/2 w-0.5 h-8 rounded-full transition-colors
                        ${isResizing ? 'bg-cyan-400' : 'bg-slate-700 group-hover:bg-slate-500'}`} />
                </div>

                {/* Right: Operator Console */}
                <div style={{ width: consoleWidth }} className="shrink-0 overflow-hidden">
                    <OperatorConsole
                        messages={messages}
                        agents={agents}
                        onSendMessage={sendMessage}
                        focusedAgentId={focusedAgentId}
                        onFocusAgent={setFocusedAgentId}
                    />
                </div>
            </div>

            {/* Bottom: Live Activity Feed */}
            <LiveActivityFeed messages={messages} />
        </div>
    );
}
