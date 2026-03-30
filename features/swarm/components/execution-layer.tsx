'use client';

import React from 'react';
import type { SwarmAgent, SwarmAgentRole } from '@/features/swarm/lib/types';
import { AgentCard } from './agent-card';

interface ExecutionLayerProps {
    agents: SwarmAgent[];
    onAgentClick?: (agent: SwarmAgent) => void;
}

export function ExecutionLayer({ agents, onAgentClick }: ExecutionLayerProps) {
    const executionAgents = agents.filter(a => a.role !== 'coordinator');
    const runningCount = executionAgents.filter(a => a.status === 'running').length;

    return (
        <div className="relative">
            {/* Section header */}
            <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                    <div className="w-1 h-4 rounded-full bg-cyan-500" />
                    <h3 className="text-xs font-bold uppercase tracking-widest text-slate-400">
                        Execution Layer
                    </h3>
                </div>
                <span className="text-[10px] text-slate-600 bg-slate-800/50 px-2 py-0.5 rounded-full">
                    {executionAgents.length} AGENTS
                </span>
            </div>

            <p className="text-[10px] text-slate-600 mb-4">
                Builders, scouts, and reviewers share one collaborative delivery surface.
            </p>

            {/* Agent grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {executionAgents.map(agent => (
                    <AgentCard key={agent.id} agent={agent} onClick={onAgentClick} />
                ))}
            </div>
        </div>
    );
}
