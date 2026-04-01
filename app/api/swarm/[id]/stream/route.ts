import { NextRequest } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { getSwarmFullState, getSwarmWorkspace } from "@/shared/lib/db/swarm-client";

export const runtime = "nodejs";

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const denied = await requireTileAccess("factory");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return new Response("Unauthorized", { status: 401 });
    }

    const { id } = await params;
    const workspace = await getSwarmWorkspace(id);

    if (!workspace) {
        return new Response("Swarm not found", { status: 404 });
    }
    if (workspace.user_id !== session.user.email) {
        return new Response("Forbidden", { status: 403 });
    }

    const encoder = new TextEncoder();
    let closed = false;

    const stream = new ReadableStream({
        async start(controller) {
            const enqueue = (data: string) => {
                if (closed) return;
                try {
                    controller.enqueue(encoder.encode(data));
                } catch {
                    closed = true;
                }
            };

            // Send initial full state
            try {
                const state = await getSwarmFullState(id);
                enqueue(`data: ${JSON.stringify({ type: 'full_state', ...state })}\n\n`);
            } catch {
                // ignore initial errors
            }

            // Heartbeat every 15s to keep connection alive behind proxies
            const heartbeat = setInterval(() => {
                enqueue(`: heartbeat\n\n`);
            }, 15_000);

            // State updates every 2s
            const interval = setInterval(async () => {
                if (closed) {
                    clearInterval(interval);
                    clearInterval(heartbeat);
                    return;
                }

                try {
                    const state = await getSwarmFullState(id);
                    if (!state) {
                        enqueue(`data: ${JSON.stringify({ type: 'error', message: 'Swarm not found' })}\n\n`);
                        clearInterval(interval);
                        clearInterval(heartbeat);
                        closed = true;
                        try { controller.close(); } catch {}
                        return;
                    }

                    enqueue(`data: ${JSON.stringify({ type: 'update', ...state })}\n\n`);

                    // Stop streaming when swarm is done
                    if (['completed', 'failed'].includes(state.workspace.status)) {
                        clearInterval(interval);
                        clearInterval(heartbeat);
                        enqueue(`data: ${JSON.stringify({ type: 'done', status: state.workspace.status })}\n\n`);
                        closed = true;
                        try { controller.close(); } catch {}
                    }
                } catch (error: any) {
                    console.error("SSE stream error:", error?.message);
                }
            }, 2000);

            req.signal.addEventListener("abort", () => {
                closed = true;
                clearInterval(interval);
                clearInterval(heartbeat);
                try { controller.close(); } catch {}
            });
        },
    });

    return new Response(stream, {
        headers: {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    });
}
