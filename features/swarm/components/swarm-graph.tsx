'use client';

import React, { useMemo, useEffect, useRef, useState } from 'react';
import type { SwarmAgent, SwarmMessage, SwarmAgentRole } from '@/features/swarm/lib/types';
import { SWARM_ROLES } from '@/features/swarm/lib/types';

interface SwarmGraphProps {
    agents: SwarmAgent[];
    messages: SwarmMessage[];
    onAgentClick?: (agent: SwarmAgent) => void;
}

// Color palette per role
const ROLE_COLORS: Record<SwarmAgentRole, { primary: string; glow: string; rgb: string }> = {
    coordinator: { primary: '#a855f7', glow: 'rgba(168,85,247,0.4)', rgb: '168,85,247' },
    builder:     { primary: '#22d3ee', glow: 'rgba(34,211,238,0.4)', rgb: '34,211,238' },
    scout:       { primary: '#f59e0b', glow: 'rgba(245,158,11,0.4)', rgb: '245,158,11' },
    reviewer:    { primary: '#34d399', glow: 'rgba(52,211,153,0.4)', rgb: '52,211,153' },
};

const STATUS_RING: Record<string, string> = {
    idle: '#475569',
    running: '#22d3ee',
    blocked: '#f59e0b',
    done: '#34d399',
    error: '#ef4444',
};

interface NodePos {
    x: number;
    y: number;
    agent: SwarmAgent;
}

interface Edge {
    from: string;
    to: string;
    count: number;
    lastTime: number;
    fromRole: SwarmAgentRole;
    toRole: SwarmAgentRole;
}

/**
 * Dynamic communication graph. Coordinator at center-top, execution agents
 * in a semicircle below. Animated edges appear as messages flow between agents.
 */
export function SwarmGraph({ agents, messages, onAgentClick }: SwarmGraphProps) {
    const svgRef = useRef<SVGSVGElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const [dimensions, setDimensions] = useState({ width: 800, height: 400 });
    const [particles, setParticles] = useState<Particle[]>([]);
    const prevMessageCountRef = useRef(0);
    const animFrameRef = useRef<number>(0);

    // Responsive sizing
    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const obs = new ResizeObserver(entries => {
            const { width, height } = entries[0].contentRect;
            setDimensions({ width: Math.max(400, width), height: Math.max(250, height) });
        });
        obs.observe(el);
        return () => obs.disconnect();
    }, []);

    const { width, height } = dimensions;
    const cx = width / 2;
    const cy = height * 0.35;

    // Layout nodes: coordinators center-top, rest in semicircle below
    const nodes = useMemo<NodePos[]>(() => {
        const coords = agents.filter(a => a.role === 'coordinator');
        const exec = agents.filter(a => a.role !== 'coordinator');
        const result: NodePos[] = [];

        // Coordinators spread horizontally at the top
        coords.forEach((a, i) => {
            const spread = coords.length > 1 ? (i - (coords.length - 1) / 2) * 90 : 0;
            result.push({ x: cx + spread, y: height * 0.15, agent: a });
        });

        // Execution agents in a semicircle (π arc below coordinators)
        const arcRadius = Math.min(width * 0.35, height * 0.42);
        const arcCenterY = height * 0.38;
        exec.forEach((a, i) => {
            const angle = Math.PI * 0.15 + (Math.PI * 0.7 * i) / Math.max(exec.length - 1, 1);
            result.push({
                x: cx + arcRadius * Math.cos(angle - Math.PI / 2 + Math.PI),
                y: arcCenterY + arcRadius * Math.sin(angle - Math.PI / 2 + Math.PI) * 0.7,
                agent: a,
            });
        });

        return result;
    }, [agents, cx, width, height]);

    // Build edges from message history
    const edges = useMemo<Edge[]>(() => {
        const edgeMap = new Map<string, Edge>();
        const agentMap = new Map(agents.map(a => [a.id, a]));

        for (const msg of messages) {
            const fromId = msg.from_agent_id;
            const toId = msg.to_agent_id;
            if (!fromId) continue; // Skip operator messages

            // Determine targets
            const targets: string[] = [];
            if (toId) {
                targets.push(toId);
            } else {
                // Broadcast: connect to all other agents
                agents.filter(a => a.id !== fromId).forEach(a => targets.push(a.id));
            }

            const fromAgent = agentMap.get(fromId);
            if (!fromAgent) continue;

            for (const tid of targets) {
                const toAgent = agentMap.get(tid);
                if (!toAgent) continue;

                const key = [fromId, tid].sort().join('::');
                const existing = edgeMap.get(key);
                const time = new Date(msg.created_at).getTime();
                if (existing) {
                    existing.count++;
                    existing.lastTime = Math.max(existing.lastTime, time);
                } else {
                    edgeMap.set(key, {
                        from: fromId, to: tid, count: 1,
                        lastTime: time,
                        fromRole: fromAgent.role,
                        toRole: toAgent.role,
                    });
                }
            }
        }

        return Array.from(edgeMap.values());
    }, [messages, agents]);

    // Spawn particles when new messages arrive
    useEffect(() => {
        if (messages.length <= prevMessageCountRef.current) {
            prevMessageCountRef.current = messages.length;
            return;
        }

        const newMessages = messages.slice(prevMessageCountRef.current);
        prevMessageCountRef.current = messages.length;

        const nodeMap = new Map(nodes.map(n => [n.agent.id, n]));
        const newParticles: Particle[] = [];

        for (const msg of newMessages) {
            const fromNode = msg.from_agent_id ? nodeMap.get(msg.from_agent_id) : null;
            if (!fromNode) continue;

            const targets: NodePos[] = [];
            if (msg.to_agent_id) {
                const t = nodeMap.get(msg.to_agent_id);
                if (t) targets.push(t);
            } else {
                nodes.filter(n => n.agent.id !== msg.from_agent_id).forEach(n => targets.push(n));
            }

            const fromAgent = fromNode.agent;
            for (const target of targets) {
                newParticles.push({
                    id: `${msg.id}-${target.agent.id}`,
                    fromX: fromNode.x, fromY: fromNode.y,
                    toX: target.x, toY: target.y,
                    progress: 0,
                    color: ROLE_COLORS[fromAgent.role]?.primary ?? '#64748b',
                    rgb: ROLE_COLORS[fromAgent.role]?.rgb ?? '100,116,139',
                });
            }
        }

        if (newParticles.length > 0) {
            setParticles(prev => [...prev, ...newParticles]);
        }
    }, [messages, nodes]);

    // Animate particles
    useEffect(() => {
        if (particles.length === 0) return;

        let lastTime = performance.now();
        const animate = (now: number) => {
            const dt = (now - lastTime) / 1000;
            lastTime = now;

            setParticles(prev => {
                const updated = prev
                    .map(p => ({ ...p, progress: p.progress + dt * 0.8 }))
                    .filter(p => p.progress < 1);
                return updated;
            });

            animFrameRef.current = requestAnimationFrame(animate);
        };

        animFrameRef.current = requestAnimationFrame(animate);
        return () => cancelAnimationFrame(animFrameRef.current);
    }, [particles.length > 0]);

    // Edge opacity based on recency
    const now = Date.now();
    const maxEdgeCount = Math.max(...edges.map(e => e.count), 1);

    return (
        <div ref={containerRef} className="relative w-full h-full min-h-[300px]">
            <svg
                ref={svgRef}
                viewBox={`0 0 ${width} ${height}`}
                className="w-full h-full"
                style={{ filter: 'drop-shadow(0 0 20px rgba(0,0,0,0.3))' }}
            >
                <defs>
                    {/* Glow filter for active nodes */}
                    <filter id="node-glow" x="-50%" y="-50%" width="200%" height="200%">
                        <feGaussianBlur stdDeviation="6" result="blur" />
                        <feComposite in="SourceGraphic" in2="blur" operator="over" />
                    </filter>
                    {/* Soft glow for edges */}
                    <filter id="edge-glow" x="-20%" y="-20%" width="140%" height="140%">
                        <feGaussianBlur stdDeviation="2" />
                    </filter>
                </defs>

                {/* Background grid (subtle) */}
                <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
                    <circle cx="20" cy="20" r="0.5" fill="rgba(255,255,255,0.03)" />
                </pattern>
                <rect width={width} height={height} fill="url(#grid)" />

                {/* Edges */}
                {edges.map(edge => {
                    const fromNode = nodes.find(n => n.agent.id === edge.from);
                    const toNode = nodes.find(n => n.agent.id === edge.to);
                    if (!fromNode || !toNode) return null;

                    const age = (now - edge.lastTime) / 1000;
                    const recency = Math.max(0.15, 1 - age / 120); // Fade over 2 min
                    const thickness = 1 + (edge.count / maxEdgeCount) * 2;

                    // Curved path via control point
                    const midX = (fromNode.x + toNode.x) / 2;
                    const midY = (fromNode.y + toNode.y) / 2;
                    const dx = toNode.x - fromNode.x;
                    const dy = toNode.y - fromNode.y;
                    const curvature = 0.15;
                    const cpX = midX - dy * curvature;
                    const cpY = midY + dx * curvature;

                    const color = ROLE_COLORS[edge.fromRole]?.primary || '#64748b';

                    return (
                        <g key={`${edge.from}-${edge.to}`}>
                            {/* Glow layer */}
                            <path
                                d={`M ${fromNode.x} ${fromNode.y} Q ${cpX} ${cpY} ${toNode.x} ${toNode.y}`}
                                fill="none"
                                stroke={color}
                                strokeWidth={thickness + 3}
                                opacity={recency * 0.15}
                                filter="url(#edge-glow)"
                            />
                            {/* Main edge */}
                            <path
                                d={`M ${fromNode.x} ${fromNode.y} Q ${cpX} ${cpY} ${toNode.x} ${toNode.y}`}
                                fill="none"
                                stroke={color}
                                strokeWidth={thickness}
                                opacity={recency * 0.5}
                                strokeDasharray={age < 5 ? 'none' : '4 6'}
                            >
                                {age < 10 && (
                                    <animate
                                        attributeName="stroke-dashoffset"
                                        from="0" to="-20"
                                        dur="1.5s"
                                        repeatCount="indefinite"
                                    />
                                )}
                            </path>
                        </g>
                    );
                })}

                {/* Particles (flying dots along edges) */}
                {particles.map(p => {
                    const t = p.progress;
                    // Quadratic bezier interpolation
                    const midX = (p.fromX + p.toX) / 2;
                    const midY = (p.fromY + p.toY) / 2;
                    const dx = p.toX - p.fromX;
                    const dy = p.toY - p.fromY;
                    const cpX = midX - dy * 0.15;
                    const cpY = midY + dx * 0.15;

                    const x = (1 - t) * (1 - t) * p.fromX + 2 * (1 - t) * t * cpX + t * t * p.toX;
                    const y = (1 - t) * (1 - t) * p.fromY + 2 * (1 - t) * t * cpY + t * t * p.toY;
                    const opacity = t < 0.1 ? t * 10 : t > 0.8 ? (1 - t) * 5 : 1;

                    return (
                        <g key={p.id}>
                            <circle cx={x} cy={y} r="6" fill={p.color} opacity={opacity * 0.2} />
                            <circle cx={x} cy={y} r="3" fill={p.color} opacity={opacity * 0.8} />
                            <circle cx={x} cy={y} r="1.5" fill="white" opacity={opacity} />
                        </g>
                    );
                })}

                {/* Nodes */}
                {nodes.map(node => {
                    const { agent, x, y } = node;
                    const roleColor = ROLE_COLORS[agent.role] ?? { primary: '#64748b', rgb: '100,116,139' };
                    const statusColor = STATUS_RING[agent.status] || STATUS_RING.idle;
                    const isActive = agent.status === 'running';
                    const nodeRadius = agent.role === 'coordinator' ? 28 : 22;

                    return (
                        <g
                            key={agent.id}
                            className="cursor-pointer"
                            onClick={() => onAgentClick?.(agent)}
                            style={{ transition: 'transform 0.3s ease' }}
                        >
                            {/* Active glow ring */}
                            {isActive && (
                                <circle
                                    cx={x} cy={y}
                                    r={nodeRadius + 8}
                                    fill="none"
                                    stroke={statusColor}
                                    strokeWidth="1.5"
                                    opacity="0.3"
                                >
                                    <animate
                                        attributeName="r"
                                        values={`${nodeRadius + 6};${nodeRadius + 12};${nodeRadius + 6}`}
                                        dur="2s"
                                        repeatCount="indefinite"
                                    />
                                    <animate
                                        attributeName="opacity"
                                        values="0.3;0.1;0.3"
                                        dur="2s"
                                        repeatCount="indefinite"
                                    />
                                </circle>
                            )}

                            {/* Node background */}
                            <circle
                                cx={x} cy={y}
                                r={nodeRadius}
                                fill="#0f1729"
                                stroke={roleColor.primary}
                                strokeWidth="2"
                                opacity="0.95"
                            />

                            {/* Status ring */}
                            <circle
                                cx={x} cy={y}
                                r={nodeRadius + 3}
                                fill="none"
                                stroke={statusColor}
                                strokeWidth="2"
                                strokeDasharray={isActive ? 'none' : `${Math.PI * nodeRadius * 0.3} ${Math.PI * nodeRadius * 0.7}`}
                                opacity={isActive ? 0.8 : 0.4}
                            >
                                {isActive && (
                                    <animateTransform
                                        attributeName="transform"
                                        type="rotate"
                                        from={`0 ${x} ${y}`}
                                        to={`360 ${x} ${y}`}
                                        dur="8s"
                                        repeatCount="indefinite"
                                    />
                                )}
                            </circle>

                            {/* Role icon */}
                            <text
                                x={x} y={y + 1}
                                textAnchor="middle"
                                dominantBaseline="central"
                                fontSize={agent.role === 'coordinator' ? '18' : '14'}
                                className="select-none pointer-events-none"
                            >
                                {SWARM_ROLES[agent.role]?.icon ?? '🤖'}
                            </text>

                            {/* Agent name label */}
                            <text
                                x={x}
                                y={y + nodeRadius + 16}
                                textAnchor="middle"
                                fill="#94a3b8"
                                fontSize="10"
                                fontWeight="600"
                                className="select-none pointer-events-none"
                            >
                                {agent.agent_name}
                            </text>

                            {/* Status label */}
                            <text
                                x={x}
                                y={y + nodeRadius + 28}
                                textAnchor="middle"
                                fill={statusColor}
                                fontSize="8"
                                fontWeight="500"
                                className="select-none pointer-events-none uppercase"
                            >
                                {agent.status}
                            </text>
                        </g>
                    );
                })}
            </svg>

            {/* Legend */}
            <div className="absolute bottom-2 left-3 flex items-center gap-3">
                {(['coordinator', 'builder', 'scout', 'reviewer'] as SwarmAgentRole[]).map(role => (
                    <div key={role} className="flex items-center gap-1.5">
                        <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: ROLE_COLORS[role].primary }}
                        />
                        <span className="text-[9px] text-slate-600 font-medium uppercase tracking-wider">
                            {SWARM_ROLES[role].label}
                        </span>
                    </div>
                ))}
            </div>
        </div>
    );
}

interface Particle {
    id: string;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    progress: number;
    color: string;
    rgb: string;
}
