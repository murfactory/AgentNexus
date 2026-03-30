'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import type { SwarmWorkspace, SwarmAgent, SwarmTask, SwarmMessage } from '@/features/swarm/lib/types';

interface SwarmStreamState {
    workspace: SwarmWorkspace | null;
    agents: SwarmAgent[];
    tasks: SwarmTask[];
    messages: SwarmMessage[];
    connected: boolean;
    error: string | null;
}

export function useSwarmStream(swarmId: string | null) {
    const [state, setState] = useState<SwarmStreamState>({
        workspace: null,
        agents: [],
        tasks: [],
        messages: [],
        connected: false,
        error: null,
    });

    const eventSourceRef = useRef<EventSource | null>(null);
    const fallbackIntervalRef = useRef<NodeJS.Timeout | null>(null);

    // Fallback polling when SSE fails
    const pollState = useCallback(async () => {
        if (!swarmId) return;
        try {
            const res = await fetch(`/api/swarm/${swarmId}`);
            if (!res.ok) return;
            const data = await res.json();
            setState(prev => ({
                ...prev,
                workspace: data.workspace,
                agents: data.agents,
                tasks: data.tasks,
                messages: data.messages,
                error: null,
            }));
        } catch {
            // silent fallback
        }
    }, [swarmId]);

    useEffect(() => {
        if (!swarmId) {
            setState({
                workspace: null,
                agents: [],
                tasks: [],
                messages: [],
                connected: false,
                error: null,
            });
            return;
        }

        // Try SSE first
        const es = new EventSource(`/api/swarm/${swarmId}/stream`);
        eventSourceRef.current = es;

        es.onopen = () => {
            setState(prev => ({ ...prev, connected: true, error: null }));
            // Clear fallback polling if SSE works
            if (fallbackIntervalRef.current) {
                clearInterval(fallbackIntervalRef.current);
                fallbackIntervalRef.current = null;
            }
        };

        es.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);

                if (data.type === 'full_state' || data.type === 'update') {
                    setState(prev => ({
                        ...prev,
                        workspace: data.workspace ?? prev.workspace,
                        agents: data.agents ?? prev.agents,
                        tasks: data.tasks ?? prev.tasks,
                        messages: data.messages ?? prev.messages,
                        error: null,
                    }));
                } else if (data.type === 'done') {
                    setState(prev => ({
                        ...prev,
                        workspace: prev.workspace ? { ...prev.workspace, status: data.status } : null,
                    }));
                    es.close();
                } else if (data.type === 'error') {
                    setState(prev => ({ ...prev, error: data.message }));
                }
            } catch {
                // ignore parse errors
            }
        };

        es.onerror = () => {
            setState(prev => ({ ...prev, connected: false }));
            es.close();
            // Fall back to polling
            if (!fallbackIntervalRef.current) {
                pollState(); // immediate first poll
                fallbackIntervalRef.current = setInterval(pollState, 3000);
            }
        };

        return () => {
            es.close();
            eventSourceRef.current = null;
            if (fallbackIntervalRef.current) {
                clearInterval(fallbackIntervalRef.current);
                fallbackIntervalRef.current = null;
            }
        };
    }, [swarmId, pollState]);

    const sendMessage = useCallback(async (content: string, toAgentId?: string) => {
        if (!swarmId) return;
        try {
            await fetch(`/api/swarm/${swarmId}/message`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ content, toAgentId }),
            });
        } catch (error) {
            console.error('Failed to send swarm message:', error);
        }
    }, [swarmId]);

    return { ...state, sendMessage };
}
