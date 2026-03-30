'use client';

import React from 'react';
import type { SwarmAgent } from '@/features/swarm/lib/types';
import { AgentCard } from './agent-card';

interface ControlLayerProps {
    agents: SwarmAgent[];
    onAgentClick?: (agent: SwarmAgent) => void;
}

export function ControlLayer({ agents, onAgentClick }: ControlLayerProps) {
    const coordinators = agents.filter(a => a.role === 'coordinator');

    return (
        <div className="relative">
            {/* Section header */}
            <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                    <div className="w-1 h-4 rounded-full bg-purple-500" />
                    <h3 className="text-xs font-bold uppercase tracking-widest text-slate-400">
                        Control Layer
                    </h3>
                </div>
                <span className="text-[10px] text-slate-600 bg-slate-800/50 px-2 py-0.5 rounded-full">
                    {coordinators.length} AGENTS
                </span>
            </div>

            <p className="text-[10px] text-slate-600 mb-4">
                Coordinator logic, routing, and task assignment stay grouped here.
            </p>

            {/* Coordinator cards */}
            <div className="flex gap-4 flex-wrap">
                {coordinators.map(agent => (
                    <div key={agent.id} className="w-72">
                        <AgentCard agent={agent} onClick={onAgentClick} />
                    </div>
                ))}
            </div>
        </div>
    );
}
