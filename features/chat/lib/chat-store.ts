// features/chat/lib/chat-store.ts
//
// Zustand store for the chat tile. Holds the thread list, the currently active
// thread's messages + sources + active MCP-server toggles, and orchestrates
// streaming send.

import { create } from "zustand";
import { CLIENT_DEFAULT_MODEL } from "@/shared/config/models";
import { streamChatMessage } from "./streaming";

export interface ChatThreadSummary {
    id: string;
    title: string | null;
    model: string;
    last_message_at: string | null;
    created_at: string;
}

export type ChatMessagePart =
    | { type: "text"; text: string }
    | { type: "tool-call"; toolName: string; toolCallId: string; args: unknown; result?: unknown; isError?: boolean };

export interface ChatMessageView {
    id: string;
    role: "user" | "assistant" | "tool";
    text: string;
    toolCalls: Array<{ toolName: string; args: unknown; result?: unknown; isError?: boolean }>;
    created_at: string;
}

export interface ChatSourceView {
    id: string;
    source_type: "customer" | "repo" | "file";
    source_ref: string;
    label: string;
}

export interface ChatMcpServerView {
    id: string;
    key: string;
    name: string;
}

export interface AvailableCustomer { slug: string; name: string; is_shared: boolean }
export interface AvailableRepo { id: string; key: string; name: string; source: string; kind: string }
export interface AvailableMcpServer { id: string; key: string; name: string; transport: string }

interface State {
    threads: ChatThreadSummary[];
    threadsLoaded: boolean;
    activeThreadId: string | null;
    activeMeta: { title: string | null; model: string } | null;
    messages: ChatMessageView[];
    sources: ChatSourceView[];
    activeMcpServers: ChatMcpServerView[];
    pendingAssistantText: string;
    streaming: boolean;
    error: string | null;

    // pickers
    availableCustomers: AvailableCustomer[];
    availableRepos: AvailableRepo[];
    availableMcpServers: AvailableMcpServer[];

    loadThreads: () => Promise<void>;
    loadThread: (id: string) => Promise<void>;
    clearActive: () => void;
    createThread: (initialSources?: Array<{ type: "customer" | "repo"; ref: string }>) => Promise<string>;
    deleteThread: (id: string) => Promise<void>;
    renameThread: (id: string, title: string) => Promise<void>;
    setThreadModel: (model: string) => Promise<void>;
    sendMessage: (text: string) => Promise<void>;
    addSource: (type: "customer" | "repo" | "file", ref: string) => Promise<void>;
    removeSource: (sourceId: string) => Promise<void>;
    toggleMcpServer: (serverId: string, on: boolean) => Promise<void>;
    uploadFile: (file: File) => Promise<void>;
    loadAvailableCustomers: () => Promise<void>;
    loadAvailableRepos: () => Promise<void>;
    loadAvailableMcpServers: () => Promise<void>;
}

function partsToView(content: any): { text: string; toolCalls: ChatMessageView["toolCalls"] } {
    if (typeof content === "string") return { text: content, toolCalls: [] };
    if (Array.isArray(content?.parts)) {
        let text = "";
        const toolCalls: ChatMessageView["toolCalls"] = [];
        for (const p of content.parts as ChatMessagePart[]) {
            if (p.type === "text") text += p.text;
            else if (p.type === "tool-call") toolCalls.push({ toolName: p.toolName, args: p.args, result: p.result, isError: p.isError });
        }
        return { text, toolCalls };
    }
    if (content?.text) return { text: String(content.text), toolCalls: [] };
    return { text: "", toolCalls: [] };
}

function mapMessage(row: any): ChatMessageView {
    const { text, toolCalls } = partsToView(row.content);
    return {
        id: String(row.id),
        role: row.role,
        text,
        toolCalls,
        created_at: row.created_at,
    };
}

export const useChatStore = create<State>((set, get) => ({
    threads: [],
    threadsLoaded: false,
    activeThreadId: null,
    activeMeta: null,
    messages: [],
    sources: [],
    activeMcpServers: [],
    pendingAssistantText: "",
    streaming: false,
    error: null,

    availableCustomers: [],
    availableRepos: [],
    availableMcpServers: [],

    loadThreads: async () => {
        const r = await fetch("/api/chat/threads");
        if (!r.ok) { set({ error: "loadFailed" }); return; }
        const data = await r.json();
        set({ threads: data.threads ?? [], threadsLoaded: true });
    },

    loadThread: async (id) => {
        set({ activeThreadId: id, messages: [], sources: [], activeMcpServers: [], activeMeta: null, pendingAssistantText: "", error: null });
        const [tRes, mRes] = await Promise.all([
            fetch(`/api/chat/threads/${id}`),
            fetch(`/api/chat/threads/${id}/messages`),
        ]);
        if (!tRes.ok) { set({ error: "loadFailed" }); return; }
        const t = await tRes.json();
        const m = mRes.ok ? await mRes.json() : { messages: [] };
        set({
            activeMeta: { title: t.thread?.title ?? null, model: t.thread?.model ?? CLIENT_DEFAULT_MODEL },
            sources: t.sources ?? [],
            activeMcpServers: t.mcpServers ?? [],
            messages: (m.messages ?? []).map(mapMessage),
        });
    },

    clearActive: () => {
        set({ activeThreadId: null, activeMeta: null, messages: [], sources: [], activeMcpServers: [], pendingAssistantText: "" });
    },

    createThread: async (initialSources) => {
        const r = await fetch("/api/chat/threads", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ initialSources: initialSources ?? [] }),
        });
        const data = await r.json();
        const thread = data.thread;
        set((s) => ({ threads: [{ id: thread.id, title: thread.title, model: thread.model, last_message_at: thread.last_message_at, created_at: thread.created_at }, ...s.threads] }));
        return thread.id as string;
    },

    deleteThread: async (id) => {
        await fetch(`/api/chat/threads/${id}`, { method: "DELETE" });
        set((s) => ({
            threads: s.threads.filter((t) => t.id !== id),
            ...(s.activeThreadId === id ? { activeThreadId: null, messages: [], sources: [], activeMcpServers: [], activeMeta: null } : {}),
        }));
    },

    renameThread: async (id, title) => {
        await fetch(`/api/chat/threads/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title }),
        });
        set((s) => ({
            threads: s.threads.map((t) => (t.id === id ? { ...t, title } : t)),
            activeMeta: s.activeThreadId === id && s.activeMeta ? { ...s.activeMeta, title } : s.activeMeta,
        }));
    },

    setThreadModel: async (model) => {
        const id = get().activeThreadId;
        if (!id) return;
        await fetch(`/api/chat/threads/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ model }),
        });
        set((s) => ({
            activeMeta: s.activeMeta ? { ...s.activeMeta, model } : s.activeMeta,
            threads: s.threads.map((t) => (t.id === id ? { ...t, model } : t)),
        }));
    },

    sendMessage: async (text) => {
        let id = get().activeThreadId;
        if (!id) {
            id = await get().createThread();
            set({ activeThreadId: id });
        }
        const tempUserId = `tmp-${Date.now()}-u`;
        const tempAssistantId = `tmp-${Date.now()}-a`;
        set((s) => ({
            messages: [
                ...s.messages,
                { id: tempUserId, role: "user", text, toolCalls: [], created_at: new Date().toISOString() },
                { id: tempAssistantId, role: "assistant", text: "", toolCalls: [], created_at: new Date().toISOString() },
            ],
            pendingAssistantText: "",
            streaming: true,
            error: null,
        }));
        try {
            await streamChatMessage({
                threadId: id,
                text,
                onChunk: (chunk) => {
                    set((s) => {
                        const newPending = s.pendingAssistantText + chunk;
                        return {
                            pendingAssistantText: newPending,
                            messages: s.messages.map((m) => (m.id === tempAssistantId ? { ...m, text: newPending } : m)),
                        };
                    });
                },
            });
        } catch (err: any) {
            set({ error: err?.message ?? "sendFailed" });
        } finally {
            set({ streaming: false, pendingAssistantText: "" });
            // Refetch the canonical message list so we get the persisted assistant message
            // (with tool-call parts) and ditch the temp IDs.
            await get().loadThread(id);
            // Refresh thread list to bump ordering / pick up auto-title
            await get().loadThreads();
        }
    },

    addSource: async (type, ref) => {
        const id = get().activeThreadId;
        if (!id) return;
        const r = await fetch(`/api/chat/threads/${id}/sources`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ type, ref }),
        });
        if (!r.ok) return;
        const data = await r.json();
        if (data.source) set((s) => ({ sources: [...s.sources, data.source] }));
    },

    removeSource: async (sourceId) => {
        const id = get().activeThreadId;
        if (!id) return;
        await fetch(`/api/chat/threads/${id}/sources/${sourceId}`, { method: "DELETE" });
        set((s) => ({ sources: s.sources.filter((src) => src.id !== sourceId) }));
    },

    toggleMcpServer: async (serverId, on) => {
        const id = get().activeThreadId;
        if (!id) return;
        if (on) {
            await fetch(`/api/chat/threads/${id}/mcp-servers`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ mcpServerId: serverId }),
            });
            const avail = get().availableMcpServers.find((m) => m.id === serverId);
            if (avail) set((s) => ({ activeMcpServers: [...s.activeMcpServers, { id: avail.id, key: avail.key, name: avail.name }] }));
        } else {
            await fetch(`/api/chat/threads/${id}/mcp-servers/${serverId}`, { method: "DELETE" });
            set((s) => ({ activeMcpServers: s.activeMcpServers.filter((m) => m.id !== serverId) }));
        }
    },

    uploadFile: async (file) => {
        let id = get().activeThreadId;
        if (!id) {
            id = await get().createThread();
            set({ activeThreadId: id });
        }
        const form = new FormData();
        form.append("threadId", id);
        form.append("file", file);
        const r = await fetch("/api/chat/attachments", { method: "POST", body: form });
        if (!r.ok) { set({ error: "uploadFailed" }); return; }
        const data = await r.json();
        if (data.source) set((s) => ({ sources: [...s.sources, data.source] }));
    },

    loadAvailableCustomers: async () => {
        const r = await fetch("/api/chat/sources/customers");
        if (!r.ok) return;
        const data = await r.json();
        set({ availableCustomers: data.customers ?? [] });
    },

    loadAvailableRepos: async () => {
        const r = await fetch("/api/chat/sources/repos");
        if (!r.ok) return;
        const data = await r.json();
        set({ availableRepos: data.repos ?? [] });
    },

    loadAvailableMcpServers: async () => {
        const r = await fetch("/api/chat/mcp-servers/available");
        if (!r.ok) return;
        const data = await r.json();
        set({ availableMcpServers: data.servers ?? [] });
    },
}));
