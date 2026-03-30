'use client';

import React from 'react';
import type { SwarmAgent } from '@/features/swarm/lib/types';

interface HandoffVisualizationProps {
    agents: SwarmAgent[];
}

export function HandoffVisualization({ agents }: HandoffVisualizationProps) {
    const coordinators = agents.filter(a => a.role === 'coordinator' && a.status === 'running');
    const activeAgents = agents.filter(a => a.role !== 'coordinator' && a.status === 'running');

    if (coordinators.length === 0 || activeAgents.length === 0) return null;

    return (
        <div className="relative w-full h-12 flex items-center justify-center overflow-hidden">
            {/* Animated handoff line */}
            <svg className="w-full h-full" viewBox="0 0 800 48" preserveAspectRatio="none">
                <defs>
                    <linearGradient id="handoff-gradient" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="rgb(168, 85, 247)" stopOpacity="0.4" />
                        <stop offset="50%" stopColor="rgb(34, 211, 238)" stopOpacity="0.6" />
                        <stop offset="100%" stopColor="rgb(52, 211, 153)" stopOpacity="0.4" />
                    </linearGradient>
                    <filter id="glow">
                        <feGaussianBlur stdDeviation="3" result="blur" />
                        <feComposite in="SourceGraphic" in2="blur" operator="over" />
                    </filter>
                </defs>

                {/* Background lines */}
                {[0, 1, 2].map(i => (
                    <path
                        key={i}
                        d={`M ${100 + i * 200} 0 Q 400 24 ${500 + i * 100} 48`}
                        fill="none"
                        stroke="url(#handoff-gradient)"
                        strokeWidth="1"
                        opacity="0.3"
                        className="animate-pulse"
                    />
                ))}

                {/* Animated flowing line */}
                <path
                    d="M 0 24 Q 200 8 400 24 T 800 24"
                    fill="none"
                    stroke="url(#handoff-gradient)"
                    strokeWidth="2"
                    strokeDasharray="8 12"
                    filter="url(#glow)"
                >
                    <animate
                        attributeName="stroke-dashoffset"
                        from="0"
                        to="-40"
                        dur="2s"
                        repeatCount="indefinite"
                    />
                </path>
            </svg>

            {/* Center label */}
            <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-slate-600 bg-[#0B1120] px-4">
                    Handoff
                </span>
            </div>
        </div>
    );
}
