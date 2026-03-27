'use client';

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useSwarmStream } from '@/lib/hooks/use-swarm-stream';
import { ControlLayer } from './control-layer';
import { ExecutionLayer } from './execution-layer';
import { OperatorConsole } from './operator-console';
import { HandoffVisualization } from './handoff-visualization';
import { LiveActivityFeed } from './live-activity-feed';
import { TaskBoard } from './task-board';
import type { SwarmAgent } from '@/lib/swarm/types';
import { ArrowLeft, Pause, Play, Wifi, WifiOff, Clock, Zap, Home } from 'lucide-react';
import Link from 'next/link';

interface SwarmDashboardProps {
    swarmId: string;
    onBack: () => void;
}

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
    const [focusedAgent, setFocusedAgent] = useState<SwarmAgent | null>(null);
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
        setFocusedAgent(agent);
    };

    if (!workspace) {
        return (
            <div className="min-h-screen bg-[#0B1120] flex items-center justify-center">
                <div className="flex items-center gap-3 text-slate-500">
                    <div className="w-6 h-6 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
                    Swarm wird geladen...
                </div>
            </div>
        );
    }

    const statusBadge = STATUS_BADGE[workspace.status] || STATUS_BADGE.setup;
    const runningAgents = agents.filter(a => a.status === 'running').length;
    const totalRuntime = agents.reduce((sum, a) => sum + a.runtime_seconds, 0);

    return (
        <div className="h-screen w-full bg-[#0B1120] flex flex-col overflow-hidden">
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
                    <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {Math.floor(totalRuntime / 60)}m
                    </span>
                    <span className={`flex items-center gap-1 ${connected ? 'text-emerald-500' : 'text-red-400'}`}>
                        {connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                        {connected ? 'Live' : 'Polling'}
                    </span>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2">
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
                {/* Left: Agent layers */}
                <div className="flex-1 overflow-y-auto p-6 space-y-2 custom-scrollbar">
                    {/* Control Layer */}
                    <div className="bg-slate-950/30 backdrop-blur-sm rounded-xl border border-white/5 p-5">
                        <ControlLayer agents={agents} onAgentClick={handleAgentClick} />
                    </div>

                    {/* Handoff visualization */}
                    <HandoffVisualization agents={agents} />

                    {/* Execution Layer */}
                    <div className="bg-slate-950/30 backdrop-blur-sm rounded-xl border border-white/5 p-5">
                        <ExecutionLayer agents={agents} onAgentClick={handleAgentClick} />
                    </div>
                </div>

                {/* Resize handle */}
                <div
                    ref={resizeRef}
                    onMouseDown={handleMouseDown}
                    className={`w-1 cursor-col-resize hover:bg-cyan-500/30 transition-colors shrink-0
                        ${isResizing ? 'bg-cyan-500/30' : 'bg-transparent'}`}
                />

                {/* Right: Operator Console */}
                <div style={{ width: consoleWidth }} className="shrink-0 overflow-hidden">
                    <OperatorConsole
                        messages={messages}
                        agents={agents}
                        onSendMessage={sendMessage}
                    />
                </div>
            </div>

            {/* Bottom: Live Activity Feed */}
            <LiveActivityFeed messages={messages} />
        </div>
    );
}
