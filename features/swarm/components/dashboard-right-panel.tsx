'use client';

import React, { useState, useMemo } from 'react';
import type {
    SwarmMessageV2,
    SwarmAgentV2,
    CommChannel,
    CodeExecution,
} from '@/features/swarm/lib/types-v2';
import { OperatorConsole } from './operator-console';
import { ChannelsPanel } from './channels-panel';
import { GitPanel } from './git-panel';
import { MessageSquare, Hash, GitBranch } from 'lucide-react';

// ---------------------
// Props
// ---------------------

interface DashboardRightPanelProps {
    // Console tab
    messages: SwarmMessageV2[];
    agents: SwarmAgentV2[];
    onSendMessage: (content: string, toAgentId?: string) => void;
    focusedAgentId?: string | null;
    onFocusAgent?: (agentId: string | null) => void;
    // Channels tab
    channels: CommChannel[];
    onSendToChannel: (channelId: string, content: string) => void;
    // Git tab
    swarmId: string;
    gitBranch: string | null;
    gitRepoPath: string | null;
    // Executions
    executions: CodeExecution[];
    // Cost
    totalCost: number;
}

type PanelTab = 'console' | 'channels' | 'git';

// ---------------------
// Component
// ---------------------

export function DashboardRightPanel({
    messages,
    agents,
    onSendMessage,
    focusedAgentId,
    onFocusAgent,
    channels,
    onSendToChannel,
    swarmId,
    gitBranch,
    gitRepoPath,
    executions,
    totalCost,
}: DashboardRightPanelProps) {
    const [activeTab, setActiveTab] = useState<PanelTab>('console');

    // Badge counts
    const channelCount = channels.length;
    const unreadCount = messages.length; // Simplified; a real unread tracking would need read markers

    // Git commit count — we don't have it until GitPanel fetches, so show nothing or pass from parent later
    const executionCount = executions.length;

    const tabs: { key: PanelTab; label: string; icon: typeof MessageSquare; badge: number | null }[] = useMemo(
        () => [
            { key: 'console', label: 'Console', icon: MessageSquare, badge: unreadCount > 0 ? unreadCount : null },
            { key: 'channels', label: 'Channels', icon: Hash, badge: channelCount > 0 ? channelCount : null },
            { key: 'git', label: 'Git/Files', icon: GitBranch, badge: executionCount > 0 ? executionCount : null },
        ],
        [unreadCount, channelCount, executionCount],
    );

    return (
        <div className="flex flex-col h-full bg-[#0D1526] border-l border-white/5">
            {/* Tab bar */}
            <div className="flex border-b border-white/5 shrink-0">
                {tabs.map(tab => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.key;
                    return (
                        <button
                            key={tab.key}
                            onClick={() => setActiveTab(tab.key)}
                            className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-2.5 text-[10px] font-medium transition-colors border-b-2
                                ${isActive
                                    ? 'text-cyan-400 border-cyan-400 bg-cyan-500/5'
                                    : 'text-slate-500 border-transparent hover:text-slate-300 hover:bg-white/[0.02]'
                                }`}
                        >
                            <Icon className="w-3.5 h-3.5" />
                            {tab.label}
                            {tab.badge != null && tab.badge > 0 && (
                                <span
                                    className={`text-[8px] px-1.5 py-px rounded-full font-semibold
                                        ${isActive
                                            ? 'bg-cyan-500/20 text-cyan-300'
                                            : 'bg-slate-700/60 text-slate-400'
                                        }`}
                                >
                                    {tab.badge > 99 ? '99+' : tab.badge}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>

            {/* Cost bar (always visible) */}
            {totalCost > 0 && (
                <div className="px-3 py-1.5 border-b border-white/5 flex items-center justify-between">
                    <span className="text-[9px] text-slate-600">Gesamtkosten</span>
                    <span className="text-[10px] font-mono text-amber-400/80">
                        {totalCost.toFixed(4)} EUR
                    </span>
                </div>
            )}

            {/* Panel content */}
            <div className="flex-1 overflow-hidden">
                {activeTab === 'console' && (
                    <OperatorConsole
                        messages={messages as any}
                        agents={agents as any}
                        onSendMessage={onSendMessage}
                        focusedAgentId={focusedAgentId}
                        onFocusAgent={onFocusAgent}
                    />
                )}

                {activeTab === 'channels' && (
                    <ChannelsPanel
                        channels={channels}
                        messages={messages}
                        agents={agents}
                        onSendToChannel={onSendToChannel}
                    />
                )}

                {activeTab === 'git' && (
                    <GitPanel
                        swarmId={swarmId}
                        gitBranch={gitBranch}
                        gitRepoPath={gitRepoPath}
                        executions={executions}
                    />
                )}
            </div>
        </div>
    );
}
