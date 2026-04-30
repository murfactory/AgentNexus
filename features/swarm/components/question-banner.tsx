'use client';

import React from 'react';
import { HelpCircle, ArrowRight } from 'lucide-react';
import type { SwarmAgentV2, SwarmMessageV2 } from '@/features/swarm/lib/types-v2';

interface QuestionBannerProps {
    agents: SwarmAgentV2[];
    messages: SwarmMessageV2[];
    onJumpToConsole: (agentId: string) => void;
}

/**
 * M3c: Prominent banner that appears whenever an agent has called
 * `message_user` with `urgency='question'` (which sets agent.status='blocked').
 *
 * The agent's pulse alone is easy to miss — this banner forces operator
 * attention and provides a one-click jump to the Operator-Console with that
 * agent pre-selected as the direct-reply target.
 */
export function QuestionBanner({ agents, messages, onJumpToConsole }: QuestionBannerProps) {
    // Find blocked agents whose latest user-message is a question.
    const blocked = agents.filter((a) => a.status === 'blocked');
    if (blocked.length === 0) return null;

    const items = blocked
        .map((agent) => {
            // Latest message from this agent tagged as a question.
            const question = [...messages]
                .reverse()
                .find(
                    (m) =>
                        m.from_agent_id === agent.id &&
                        typeof m.content === 'string' &&
                        m.content.startsWith('[→User|question]'),
                );
            if (!question) return null;
            // Strip the tag prefix for display.
            const text = question.content.replace(/^\[→User\|question\]\s*/, '');
            return { agent, text };
        })
        .filter((x): x is { agent: SwarmAgentV2; text: string } => x !== null);

    if (items.length === 0) return null;

    return (
        <div className="border-y border-amber-500/30 bg-amber-500/[0.07]">
            {items.map(({ agent, text }) => (
                <div
                    key={agent.id}
                    className="px-5 py-3 flex items-start gap-3 border-b border-amber-500/15 last:border-b-0"
                >
                    <HelpCircle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5 animate-pulse" />
                    <div className="flex-1 min-w-0">
                        <div className="text-[10px] uppercase tracking-widest text-amber-300/80 font-bold mb-0.5">
                            {agent.agent_name} wartet auf deine Antwort
                        </div>
                        <div className="text-sm text-amber-100/90 break-words">{text}</div>
                    </div>
                    <button
                        onClick={() => onJumpToConsole(agent.id)}
                        className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg
                            text-xs font-semibold text-amber-100
                            bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40
                            transition-colors"
                    >
                        Antworten
                        <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                </div>
            ))}
        </div>
    );
}
