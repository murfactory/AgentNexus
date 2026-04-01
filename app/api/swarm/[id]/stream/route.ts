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

    const stream = new ReadableStream({
        async start(controller) {
            // Send initial full state
            try {
                const state = await getSwarmFullState(id);
                controller.enqueue(
                    encoder.encode(`data: ${JSON.stringify({ type: 'full_state', ...state })}\n\n`)
                );
            } catch (e) {
                // ignore initial errors
            }

            const interval = setInterval(async () => {
                try {
                    const state = await getSwarmFullState(id);
                    if (!state) {
                        controller.enqueue(
                            encoder.encode(`data: ${JSON.stringify({ type: 'error', message: 'Swarm not found' })}\n\n`)
                        );
                        clearInterval(interval);
                        controller.close();
                        return;
                    }

                    controller.enqueue(
                        encoder.encode(`data: ${JSON.stringify({ type: 'update', ...state })}\n\n`)
                    );

                    // Stop streaming when swarm is done
                    if (['completed', 'failed'].includes(state.workspace.status)) {
                        clearInterval(interval);
                        controller.enqueue(
                            encoder.encode(`data: ${JSON.stringify({ type: 'done', status: state.workspace.status })}\n\n`)
                        );
                        controller.close();
                    }
                } catch (error: any) {
                    console.error("SSE stream error:", error?.message);
                }
            }, 2000); // Poll every 2 seconds

            req.signal.addEventListener("abort", () => {
                clearInterval(interval);
                try { controller.close(); } catch {}
            });
        },
    });

    return new Response(stream, {
        headers: {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache, no-transform",
            Connection: "keep-alive",
        },
    });
}
