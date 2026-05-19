// features/chat/lib/streaming.ts
//
// Token-stream helper used by chat-store.ts.

export async function streamChatMessage(input: {
    threadId: string;
    text: string;
    signal?: AbortSignal;
    onChunk: (chunk: string) => void;
}): Promise<void> {
    const res = await fetch(`/api/chat/threads/${input.threadId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: input.text }),
        signal: input.signal,
    });
    if (!res.ok || !res.body) {
        const body = await res.text().catch(() => "");
        throw new Error(`stream_failed_${res.status}: ${body.slice(0, 200)}`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        if (chunk) input.onChunk(chunk);
    }
}
