'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import type {
    SwarmWorkspaceV2,
    SwarmAgentV2,
    SwarmTaskV2,
    SwarmMessageV2,
    CommChannel,
    CodeExecution,
} from '@/features/swarm/lib/types-v2';

interface SwarmStreamV2State {
    workspace: SwarmWorkspaceV2 | null;
    agents: SwarmAgentV2[];
    tasks: SwarmTaskV2[];
    messages: SwarmMessageV2[];
    channels: CommChannel[];
    executions: CodeExecution[];
    connected: boolean;
    error: string | null;
    totalCost: number;
}

const MAX_SSE_RETRIES = 5;
const SSE_RETRY_BASE_MS = 2000;

export function useSwarmStreamV2(swarmId: string | null) {
    const [state, setState] = useState<SwarmStreamV2State>({
        workspace: null,
        agents: [],
        tasks: [],
        messages: [],
        channels: [],
        executions: [],
        connected: false,
        error: null,
        totalCost: 0,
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
            const res = await fetch(`/api/swarm/v2/${swarmId}`);
            if (!res.ok) return;
            const data = await res.json();
            setState(prev => ({
                ...prev,
                workspace: data.workspace,
                agents: data.agents,
                tasks: data.tasks,
                messages: data.messages,
                channels: data.channels,
                executions: data.executions,
                totalCost: ((data.workspace?.total_execution_cost_eur ?? 0) + (data.workspace?.total_llm_cost_eur ?? 0)) || prev.totalCost,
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

        const es = new EventSource(`/api/swarm/v2/${swarmId}/stream`);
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

        // Named event handlers (the server sends named events, not generic "message")
        const handleStateEvent = (event: MessageEvent) => {
            try {
                const data = JSON.parse(event.data);
                setState(prev => ({
                    ...prev,
                    workspace: data.workspace ?? prev.workspace,
                    agents: data.agents ?? prev.agents,
                    tasks: data.tasks ?? prev.tasks,
                    messages: data.messages ?? prev.messages,
                    channels: data.channels ?? prev.channels,
                    executions: data.executions ?? prev.executions,
                    totalCost: ((data.workspace?.total_execution_cost_eur ?? 0) + (data.workspace?.total_llm_cost_eur ?? 0)) || prev.totalCost,
                    connected: true,
                    error: null,
                }));
            } catch {
                // ignore parse errors
            }
        };

        es.addEventListener('full_state', handleStateEvent);
        es.addEventListener('update', handleStateEvent);

        es.addEventListener('done', (event: MessageEvent) => {
            try {
                const data = JSON.parse(event.data);
                isTerminal.current = true;
                setState(prev => ({
                    ...prev,
                    workspace: prev.workspace
                        ? { ...prev.workspace, status: data.status, result_summary: data.result_summary }
                        : null,
                    totalCost: data.total_cost ?? prev.totalCost,
                }));
            } catch {
                // ignore parse errors
            }
            es.close();
        });

        es.addEventListener('error', (event: MessageEvent) => {
            try {
                const data = JSON.parse(event.data);
                setState(prev => ({ ...prev, error: data.message }));
            } catch {
                // ignore parse errors
            }
        });

        es.addEventListener('heartbeat', () => {
            // no-op, just keeps the connection alive
        });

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
                channels: [],
                executions: [],
                connected: false,
                error: null,
                totalCost: 0,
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

    /**
     * V3-aware operator-to-agent message:
     * - kein toAgentId, kein channelId → 'broadcast' (alle Agents sehen es)
     * - channelId gesetzt              → 'channel' (nur Subscriber)
     * - toAgentId gesetzt              → 'direct' (nur dieser Agent)
     *
     * Hits /api/swarm/v2/[id]/operator-message (V3-Route die target_type +
     * from_user_id korrekt setzt). Die alte V1-Route /api/swarm/{id}/message
     * liess beide Felder NULL, V3-Engine-Reader filterte sie weg → die Operator-
     * Messages kamen bei Agents nie an.
     */
    const sendMessage = useCallback(async (content: string, toAgentId?: string, channelId?: string) => {
        if (!swarmId) return;
        const targetType = channelId ? 'channel' : toAgentId ? 'direct' : 'broadcast';
        try {
            const res = await fetch(`/api/swarm/v2/${swarmId}/operator-message`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ content, targetType, toAgentId, channelId }),
            });
            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                console.error('Failed to send operator message:', body?.error ?? res.statusText);
            }
        } catch (error) {
            console.error('Failed to send swarm message:', error);
        }
    }, [swarmId]);

    return { ...state, sendMessage };
}
