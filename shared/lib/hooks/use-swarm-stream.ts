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

const MAX_SSE_RETRIES = 5;
const SSE_RETRY_BASE_MS = 2000;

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
    const sseRetryCount = useRef(0);
    const sseRetryTimer = useRef<NodeJS.Timeout | null>(null);
    const isTerminal = useRef(false);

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

            // Stop polling if swarm is done
            if (['completed', 'failed'].includes(data.workspace?.status)) {
                isTerminal.current = true;
                if (fallbackIntervalRef.current) {
                    clearInterval(fallbackIntervalRef.current);
                    fallbackIntervalRef.current = null;
                }
            }
        } catch {
            // silent fallback
        }
    }, [swarmId]);

    const connectSSE = useCallback(() => {
        if (!swarmId || isTerminal.current) return;

        const es = new EventSource(`/api/swarm/${swarmId}/stream`);
        eventSourceRef.current = es;

        es.onopen = () => {
            setState(prev => ({ ...prev, connected: true, error: null }));
            sseRetryCount.current = 0;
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
                        connected: true,
                        error: null,
                    }));
                } else if (data.type === 'done') {
                    isTerminal.current = true;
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
            eventSourceRef.current = null;

            // Don't reconnect if swarm is done
            if (isTerminal.current) return;

            // Attempt SSE reconnection with exponential backoff
            if (sseRetryCount.current < MAX_SSE_RETRIES) {
                const delay = SSE_RETRY_BASE_MS * Math.pow(2, sseRetryCount.current);
                sseRetryCount.current++;
                sseRetryTimer.current = setTimeout(connectSSE, delay);
            } else {
                // Fall back to polling after max retries
                if (!fallbackIntervalRef.current) {
                    pollState(); // immediate first poll
                    fallbackIntervalRef.current = setInterval(pollState, 3000);
                }
            }
        };
    }, [swarmId, pollState]);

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
            isTerminal.current = false;
            return;
        }

        isTerminal.current = false;
        sseRetryCount.current = 0;
        connectSSE();

        return () => {
            if (eventSourceRef.current) {
                eventSourceRef.current.close();
                eventSourceRef.current = null;
            }
            if (fallbackIntervalRef.current) {
                clearInterval(fallbackIntervalRef.current);
                fallbackIntervalRef.current = null;
            }
            if (sseRetryTimer.current) {
                clearTimeout(sseRetryTimer.current);
                sseRetryTimer.current = null;
            }
        };
    }, [swarmId, connectSSE]);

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
