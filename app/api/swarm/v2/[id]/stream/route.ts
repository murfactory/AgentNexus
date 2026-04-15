import { NextRequest } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { auth } from '@/auth';
import { getSwarmFullStateV2 } from '@/shared/lib/db/swarm-v2-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// ---- Change-detection helpers ----

function hashAgents(agents: { id: string; status: string; current_task: string | null; runtime_seconds: number; is_dynamic: boolean }[]): string {
    return agents.map(a => `${a.id}:${a.status}:${a.current_task}:${a.runtime_seconds}:${a.is_dynamic}`).join('|');
}

function hashTasks(tasks: { id: string; status: string; iteration: number }[]): string {
    return tasks.map(t => `${t.id}:${t.status}:${t.iteration}`).join('|');
}

// ---- SSE Route ----

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const denied = await requireTileAccess('factory');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return new Response('Unauthorized', { status: 401 });
    }

    const { id: swarmId } = await params;

    // Verify ownership
    const initialState = await getSwarmFullStateV2(swarmId);
    if (!initialState || initialState.workspace.user_id !== session.user.email) {
        return new Response('Not found', { status: 404 });
    }

    const encoder = new TextEncoder();
    let closed = false;

    const stream = new ReadableStream({
        async start(controller) {
            const send = (event: string, data: unknown) => {
                if (closed) return;
                try {
                    controller.enqueue(
                        encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
                    );
                } catch {
                    closed = true;
                }
            };

            // Send full state on connect
            send('full_state', initialState);

            let lastMessageCount = initialState.messages.length;
            let lastAgentHash = hashAgents(initialState.agents);
            let lastTaskHash = hashTasks(initialState.tasks);
            let lastChannelCount = initialState.channels.length;
            let lastExecutionCount = initialState.executions.length;
            let lastCost = initialState.workspace.total_execution_cost_eur;

            // Heartbeat every 15s to keep connection alive behind proxies
            const heartbeat = setInterval(() => {
                send('heartbeat', { time: Date.now() });
            }, 15_000);

            // State updates every 2s
            const interval = setInterval(async () => {
                if (closed) {
                    clearInterval(interval);
                    clearInterval(heartbeat);
                    return;
                }

                try {
                    const state = await getSwarmFullStateV2(swarmId);
                    if (!state) {
                        send('error', { message: 'Swarm not found' });
                        clearInterval(interval);
                        clearInterval(heartbeat);
                        closed = true;
                        try { controller.close(); } catch { /* already closed */ }
                        return;
                    }

                    // Check for changes
                    const newMessageCount = state.messages.length;
                    const newAgentHash = hashAgents(state.agents);
                    const newTaskHash = hashTasks(state.tasks);
                    const newChannelCount = state.channels.length;
                    const newExecutionCount = state.executions.length;
                    const newCost = state.workspace.total_execution_cost_eur;

                    const hasChanges =
                        newMessageCount !== lastMessageCount ||
                        newAgentHash !== lastAgentHash ||
                        newTaskHash !== lastTaskHash ||
                        newChannelCount !== lastChannelCount ||
                        newExecutionCount !== lastExecutionCount ||
                        newCost !== lastCost;

                    if (hasChanges) {
                        send('update', state);
                        lastMessageCount = newMessageCount;
                        lastAgentHash = newAgentHash;
                        lastTaskHash = newTaskHash;
                        lastChannelCount = newChannelCount;
                        lastExecutionCount = newExecutionCount;
                        lastCost = newCost;
                    }

                    // Stop streaming when swarm is done
                    if (state.workspace.status === 'completed' || state.workspace.status === 'failed') {
                        send('done', {
                            status: state.workspace.status,
                            result_summary: state.workspace.result_summary,
                            total_cost: state.workspace.total_execution_cost_eur,
                        });
                        clearInterval(interval);
                        clearInterval(heartbeat);
                        closed = true;
                        try { controller.close(); } catch { /* already closed */ }
                    }
                } catch (err: unknown) {
                    const message = err instanceof Error ? err.message : 'Unknown error';
                    console.error(`[SSE V2 ${swarmId}] Error:`, message);
                    send('error', { message });
                }
            }, 2000);

            // Cleanup on client disconnect
            req.signal.addEventListener('abort', () => {
                closed = true;
                clearInterval(interval);
                clearInterval(heartbeat);
                try { controller.close(); } catch { /* already closed */ }
            });
        },
    });

    return new Response(stream, {
        headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache, no-transform',
            'Connection': 'keep-alive',
            'X-Accel-Buffering': 'no',
        },
    });
}
