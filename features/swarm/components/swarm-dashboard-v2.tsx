'use client';

import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { useSwarmStreamV2 } from '@/shared/lib/hooks/use-swarm-stream-v2';
import { CostIndicator } from './cost-indicator';
import { SwarmGraph } from './swarm-graph';
import { LiveActivityFeed } from './live-activity-feed';
import { ResultPanel } from './result-panel';
import { AgentDetailDrawer } from './agent-detail-drawer';
import { TaskBoard } from './task-board';
import { ControlLayer } from './control-layer';
import { ExecutionLayer } from './execution-layer';
import { DashboardRightPanel } from './dashboard-right-panel';
import { QuestionBanner } from './question-banner';
import type { SwarmAgentV2, EffortLevel } from '@/features/swarm/lib/types-v2';
import type { SwarmAgent, SwarmAgentRole, SwarmMessage, SwarmTask } from '@/features/swarm/lib/types';
import { ArrowLeft, Pause, Play, Wifi, WifiOff, Clock, Zap, Home, LayoutGrid, Network, RefreshCw, Download } from 'lucide-react';
import { Link } from '@/i18n/navigation';

interface SwarmDashboardV2Props {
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

const EFFORT_BADGE: Record<EffortLevel, { bg: string; text: string; label: string }> = {
    quick: { bg: 'bg-slate-500/10 border-slate-500/20', text: 'text-slate-400', label: 'Quick' },
    standard: { bg: 'bg-blue-500/10 border-blue-500/20', text: 'text-blue-400', label: 'Standard' },
    thorough: { bg: 'bg-purple-500/10 border-purple-500/20', text: 'text-purple-400', label: 'Thorough' },
    max: { bg: 'bg-red-500/10 border-red-500/20', text: 'text-red-400', label: 'Max' },
};

// Default role-to-V1-role mapping for SwarmGraph compatibility
const COLOR_TO_ROLE: Record<string, SwarmAgentRole> = {
    purple: 'coordinator',
    cyan: 'builder',
    amber: 'scout',
    emerald: 'reviewer',
};

function mapRoleColorToV1Role(roleColor: string | undefined): SwarmAgentRole {
    if (!roleColor) return 'builder';
    const lower = roleColor.toLowerCase();
    for (const [key, role] of Object.entries(COLOR_TO_ROLE)) {
        if (lower.includes(key)) return role;
    }
    return 'builder';
}

/**
 * Maps V2 agents to V1 SwarmAgent format for compatibility with existing
 * visualization components (SwarmGraph, ControlLayer, ExecutionLayer, etc.).
 */
function mapAgentsV2toV1(agents: SwarmAgentV2[]): SwarmAgent[] {
    return agents.map(a => ({
        id: a.id,
        swarm_id: a.swarm_id,
        role: (a.role as SwarmAgentRole) ?? mapRoleColorToV1Role(a.role_color),
        agent_name: a.agent_name,
        agent_index: a.agent_index,
        status: a.status,
        current_task: a.current_task,
        assigned_files: a.assigned_files,
        message_count: a.message_count,
        runtime_seconds: a.runtime_seconds,
        last_output: a.last_output,
        last_activity: a.last_activity,
        created_at: a.created_at,
    }));
}

/**
 * Maps V2 messages to V1 SwarmMessage format for compatibility with existing
 * components (LiveActivityFeed, OperatorConsole).
 */
function mapMessagesV2toV1(messages: Array<{
    id: string;
    swarm_id: string;
    from_agent_id: string | null;
    to_agent_id: string | null;
    severity: string;
    content: string;
    created_at: string;
    from_agent_name?: string;
    from_agent_role_name?: string;
    from_agent_role_color?: string;
    to_agent_name?: string;
}>): SwarmMessage[] {
    return messages.map(m => ({
        id: m.id,
        swarm_id: m.swarm_id,
        from_agent_id: m.from_agent_id,
        to_agent_id: m.to_agent_id,
        severity: m.severity as SwarmMessage['severity'],
        content: m.content,
        created_at: m.created_at,
        from_agent_name: m.from_agent_name,
        from_agent_role: m.from_agent_role_color
            ? mapRoleColorToV1Role(m.from_agent_role_color)
            : undefined,
        to_agent_name: m.to_agent_name,
    }));
}

/**
 * Maps V2 tasks to V1 SwarmTask format for compatibility with TaskBoard.
 */
function mapTasksV2toV1(tasks: Array<{
    id: string;
    swarm_id: string;
    agent_id: string | null;
    title: string;
    description: string | null;
    status: string;
    file_ownership: string[];
    dependencies: string[];
    knowledge: string | null;
    result: string | null;
    created_at: string;
    updated_at: string;
}>): SwarmTask[] {
    return tasks.map(t => ({
        id: t.id,
        swarm_id: t.swarm_id,
        agent_id: t.agent_id,
        title: t.title,
        description: t.description,
        status: t.status as SwarmTask['status'],
        file_ownership: t.file_ownership,
        dependencies: t.dependencies,
        knowledge: t.knowledge,
        result: t.result,
        created_at: t.created_at,
        updated_at: t.updated_at,
    }));
}

export function SwarmDashboardV2({ swarmId, onBack }: SwarmDashboardV2Props) {
    const {
        workspace,
        agents,
        tasks,
        messages,
        channels,
        executions,
        connected,
        totalCost,
        sendMessage,
    } = useSwarmStreamV2(swarmId);

    const [consoleWidth, setConsoleWidth] = useState(520);
    const [isResizing, setIsResizing] = useState(false);
    const [focusedAgentId, setFocusedAgentId] = useState<string | null>(null);
    /** Separat vom focusedAgentId, damit das Auswählen eines Message-Targets in der
     *  Operator-Console NICHT den Detail-Drawer aufmacht. Drawer öffnet nur bei
     *  expliziter Detail-Aktion (Klick auf Agent im Graph oder im Bottom-Strip). */
    const [detailAgentId, setDetailAgentId] = useState<string | null>(null);
    const [viewMode, setViewMode] = useState<ViewMode>('graph');
    const resizeRef = useRef<HTMLDivElement>(null);

    // Map V2 data to V1 types for existing components
    const v1Agents = useMemo(() => mapAgentsV2toV1(agents), [agents]);
    const v1Messages = useMemo(() => mapMessagesV2toV1(messages), [messages]);
    const v1Tasks = useMemo(() => mapTasksV2toV1(tasks), [tasks]);

    // Send a message to a specific channel
    const handleSendToChannel = useCallback(
        async (channelId: string, content: string) => {
            try {
                const res = await fetch(
                    `/api/swarm/${swarmId}/channels/${channelId}/messages`,
                    {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ content }),
                    },
                );
                if (!res.ok) {
                    const err = await res.json().catch(() => ({}));
                    console.error('Channel post failed:', err?.error ?? res.statusText);
                }
            } catch (err) {
                console.error('Channel post error:', err);
            }
        },
        [swarmId],
    );

    // Resizable console sidebar
    const handleMouseDown = useCallback((e: React.MouseEvent) => {
        e.preventDefault();
        setIsResizing(true);
    }, []);

    useEffect(() => {
        if (!isResizing) return;

        const handleMouseMove = (e: MouseEvent) => {
            const newWidth = window.innerWidth - e.clientX;
            setConsoleWidth(Math.max(320, Math.min(900, newWidth)));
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
        const res = await fetch(`/api/swarm/v2/${swarmId}/${action}`, { method: 'POST' });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            console.error(`[swarm] ${action} failed:`, body?.error ?? res.statusText);
        }
    };

    const handleAgentClick = (agent: SwarmAgent) => {
        // Klick auf Agent-Icon (Graph oder Bottom-Strip): Drawer öffnen + Highlight setzen.
        // Operator-Console-Target (focusedAgentId via onFocusAgent) bleibt davon unberührt.
        setDetailAgentId(agent.id);
        setFocusedAgentId(agent.id);
    };

    // Compute derived stats
    const activeExecutions = useMemo(
        () => executions.filter(e => e.exit_code === null).length,
        [executions],
    );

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
    const effortBadge = EFFORT_BADGE[workspace.effort_level] || EFFORT_BADGE.standard;
    const runningAgents = agents.filter(a => a.status === 'running').length;
    const totalRuntime = agents.reduce((sum, a) => sum + a.runtime_seconds, 0);
    const completedTasks = tasks.filter(t => t.status === 'complete').length;
    const showIteration = workspace.max_iterations > 1 && workspace.current_iteration > 0;

    return (
        <div className="h-[calc(100vh-3.5rem-2.5rem)] w-full bg-[#0B1120] flex flex-col overflow-hidden">
            {/* Top bar */}
            <div className="h-14 border-b border-white/5 bg-slate-950/50 backdrop-blur-xl flex items-center px-4 gap-3 shrink-0 z-20">
                <button
                    onClick={onBack}
                    className="p-2 rounded-lg hover:bg-white/5 text-slate-400 hover:text-white transition-colors"
                    title="Zurueck zur Workspace-Liste"
                >
                    <ArrowLeft className="w-4 h-4" />
                </button>
                <Link
                    href="/"
                    className="p-2 rounded-lg hover:bg-white/5 text-slate-400 hover:text-white transition-colors"
                    title="Zurueck zum Hauptmenue"
                >
                    <Home className="w-4 h-4" />
                </Link>

                {/* Swarm info */}
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3">
                        <h1 className="text-2xl font-bold text-slate-100 truncate">{workspace.name}</h1>
                        <span className={`text-sm font-medium px-3 py-1 rounded-full border ${statusBadge.bg} ${statusBadge.text}`}>
                            {statusBadge.label}
                        </span>
                    </div>
                    <p className="text-sm text-slate-400 truncate mt-1">{workspace.mission}</p>
                </div>

                {/* Stats */}
                <div className="flex items-center gap-4 text-sm text-slate-400">
                    {/* Active agents */}
                    <span className="flex items-center gap-1.5">
                        <Zap className="w-4 h-4 text-cyan-500" />
                        {runningAgents}/{agents.length} active
                    </span>

                    {/* Task progress */}
                    <span className="flex items-center gap-1.5 text-emerald-500/80">
                        {completedTasks}/{tasks.length} tasks
                    </span>

                    {/* Iteration count */}
                    {showIteration && (
                        <span className="flex items-center gap-1.5 text-purple-400/80">
                            <RefreshCw className="w-4 h-4" />
                            Iteration {workspace.current_iteration}/{workspace.max_iterations}
                        </span>
                    )}

                    {/* Effort level badge */}
                    <span className={`text-sm font-medium px-3 py-1 rounded-full border ${effortBadge.bg} ${effortBadge.text}`}>
                        {effortBadge.label}
                    </span>

                    {/* Runtime */}
                    <span className="flex items-center gap-1.5">
                        <Clock className="w-4 h-4" />
                        {Math.floor(totalRuntime / 60)}m {totalRuntime % 60}s
                    </span>

                    {/* Cost indicator */}
                    <CostIndicator
                        totalCost={totalCost}
                        activeExecutions={activeExecutions}
                        executionCount={executions.length}
                    />

                    {/* Connection status */}
                    <span className={`flex items-center gap-1.5 ${connected ? 'text-emerald-500' : 'text-red-400'}`}>
                        {connected ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
                        {connected ? 'Live' : 'Polling'}
                    </span>
                </div>

                {/* View toggle + actions */}
                <div className="flex items-center gap-2">
                    {/* View mode toggle */}
                    <div className="flex items-center bg-slate-800/50 rounded-lg border border-white/5 p-0.5">
                        <button
                            onClick={() => setViewMode('graph')}
                            className={`p-2 rounded-md transition-colors ${viewMode === 'graph' ? 'bg-cyan-500/20 text-cyan-400' : 'text-slate-500 hover:text-slate-300'}`}
                            title="Graph View"
                        >
                            <Network className="w-5 h-5" />
                        </button>
                        <button
                            onClick={() => setViewMode('cards')}
                            className={`p-2 rounded-md transition-colors ${viewMode === 'cards' ? 'bg-cyan-500/20 text-cyan-400' : 'text-slate-500 hover:text-slate-300'}`}
                            title="Card View"
                        >
                            <LayoutGrid className="w-5 h-5" />
                        </button>
                    </div>

                    <TaskBoard tasks={v1Tasks} agents={v1Agents} />

                    <a
                        href={`/api/swarm/v2/${swarmId}/export`}
                        download
                        className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border
                            border-cyan-500/20 text-cyan-400 hover:bg-cyan-500/10 transition-colors"
                        title="Ergebnisse als ZIP herunterladen"
                    >
                        <Download className="w-4 h-4" />
                        Export
                    </a>

                    {(workspace.status === 'running' || workspace.status === 'paused') && (
                        <button
                            onClick={handlePauseResume}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-colors
                                ${workspace.status === 'running'
                                    ? 'border-amber-500/20 text-amber-400 hover:bg-amber-500/10'
                                    : 'border-emerald-500/20 text-emerald-400 hover:bg-emerald-500/10'
                                }`}
                        >
                            {workspace.status === 'running'
                                ? <><Pause className="w-4 h-4" /> Pause</>
                                : <><Play className="w-4 h-4" /> Resume</>
                            }
                        </button>
                    )}
                </div>
            </div>

            {/* M3c: Prominent banner whenever an agent called message_user
                with urgency='question' (sets agent.status='blocked'). */}
            <QuestionBanner
                agents={agents}
                messages={messages}
                onJumpToConsole={(agentId) => setFocusedAgentId(agentId)}
            />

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
                                    agents={v1Agents}
                                    messages={v1Messages}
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
                                                onClick={() => {
                                                    setDetailAgentId(a.id);
                                                    setFocusedAgentId(prev => prev === a.id ? null : a.id);
                                                }}
                                                className={`shrink-0 flex items-center gap-2 px-3 py-2 rounded-lg border transition-all text-left
                                                    ${isFocused
                                                        ? 'bg-white/5 border-cyan-500/30 shadow-lg shadow-cyan-900/10'
                                                        : 'bg-slate-900/30 border-white/5 hover:border-white/10'
                                                    }`}
                                            >
                                                <span className={`w-2 h-2 rounded-full shrink-0 ${isRunning ? 'bg-cyan-400 animate-pulse' : a.status === 'done' ? 'bg-emerald-400' : a.status === 'error' ? 'bg-red-400' : 'bg-slate-600'}`} />
                                                <div>
                                                    <div className="text-[10px] font-semibold text-slate-300 flex items-center gap-1">
                                                        {a.role_icon_emoji && <span>{a.role_icon_emoji}</span>}
                                                        {a.agent_name}
                                                        {a.is_dynamic && (
                                                            <span className="text-[8px] px-1 py-0.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/20">
                                                                dynamic
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-[9px] text-slate-600 truncate max-w-[150px]">
                                                        {a.role_name && <span className="text-slate-500">{a.role_name} &middot; </span>}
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
                                <ControlLayer agents={v1Agents} onAgentClick={handleAgentClick} />
                            </div>

                            {/* Handoff divider */}
                            <div className="flex items-center gap-3 px-4">
                                <div className="flex-1 h-px bg-gradient-to-r from-transparent via-purple-500/20 to-transparent" />
                                <span className="text-[9px] font-bold uppercase tracking-[0.3em] text-slate-700">Handoff</span>
                                <div className="flex-1 h-px bg-gradient-to-r from-transparent via-cyan-500/20 to-transparent" />
                            </div>

                            <div className="bg-slate-950/30 backdrop-blur-sm rounded-xl border border-white/5 p-5">
                                <ExecutionLayer agents={v1Agents} onAgentClick={handleAgentClick} />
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

                {/* Right: Multi-tab panel (Console / Channels / Git) */}
                <div style={{ width: consoleWidth }} className="shrink-0 overflow-hidden">
                    <DashboardRightPanel
                        messages={messages}
                        agents={agents}
                        onSendMessage={(content, toAgentId) => sendMessage(content, toAgentId ?? undefined)}
                        focusedAgentId={focusedAgentId}
                        onFocusAgent={setFocusedAgentId}
                        channels={channels}
                        onSendToChannel={handleSendToChannel}
                        swarmId={swarmId}
                        gitBranch={workspace?.git_branch ?? null}
                        gitRepoPath={workspace?.git_repo_path ?? null}
                        executions={executions}
                        totalCost={totalCost}
                    />
                </div>
            </div>

            {/* V3: Result Panel — prominenter Markdown-Output wenn der Run fertig ist */}
            <ResultPanel
                status={workspace.status}
                resultSummary={workspace.result_summary}
                finishedAt={workspace.finished_at}
                workspaceName={workspace.name}
                swarmId={swarmId}
            />

            {/* Bottom: Live Activity Feed */}
            <LiveActivityFeed messages={v1Messages} />

            {/* V3: Agent-Detail-Drawer — öffnet nur bei expliziter Detail-Aktion (nicht bei Target-Wahl) */}
            <AgentDetailDrawer
                agent={detailAgentId ? (v1Agents.find(a => a.id === detailAgentId) ?? null) : null}
                onClose={() => setDetailAgentId(null)}
            />
        </div>
    );
}
