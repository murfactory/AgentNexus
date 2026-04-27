"use client";

import { create } from "zustand";
import { CLIENT_DEFAULT_MODEL } from "@/shared/config/models";
import type { DiagramSession, DiagramMessage, DiagramType, DiagramFolder } from "./types";

interface CanvasState {
    zoom: number;
    panX: number;
    panY: number;
}

interface DiagramStore {
    // data
    sessions: DiagramSession[];
    folders: DiagramFolder[];
    activeSessionId: string | null;
    messages: DiagramMessage[];
    currentCode: string;
    diagramType: DiagramType;
    model: string;

    // ui
    isLoadingSessions: boolean;
    isStreaming: boolean;
    canvas: CanvasState;
    sidebarQuery: string;
    codeEditorOpen: boolean;

    // sync
    setSessions: (s: DiagramSession[]) => void;
    upsertSession: (s: DiagramSession) => void;
    removeSession: (id: string) => void;
    setFolders: (f: DiagramFolder[]) => void;
    upsertFolder: (f: DiagramFolder) => void;
    removeFolder: (id: string) => void;
    setActiveSession: (id: string | null) => void;
    setMessages: (m: DiagramMessage[]) => void;
    appendMessage: (m: DiagramMessage) => void;
    updateLastAssistantContent: (chunk: string) => void;
    setCurrentCode: (code: string) => void;
    setDiagramType: (t: DiagramType) => void;
    setModel: (m: string) => void;
    setIsLoadingSessions: (b: boolean) => void;
    setIsStreaming: (b: boolean) => void;
    setCanvas: (c: Partial<CanvasState>) => void;
    resetCanvas: () => void;
    setSidebarQuery: (q: string) => void;
    setCodeEditorOpen: (b: boolean) => void;

    // A prompt enqueued by another component (e.g. the canvas' type
    // switcher). Chat-panel picks it up, sends it, and resets the slot.
    pendingPrompt: string | null;
    setPendingPrompt: (p: string | null) => void;

    // Identity of the currently-signed-in user (populated after first /sessions
    // fetch). Used to tell "mine vs. shared" on the sidebar.
    currentUserId: number | null;
    setCurrentUserId: (id: number | null) => void;
}

const initialCanvas: CanvasState = { zoom: 1, panX: 0, panY: 0 };

export const useDiagramStore = create<DiagramStore>((set) => ({
    sessions: [],
    folders: [],
    activeSessionId: null,
    messages: [],
    currentCode: "",
    diagramType: "other",
    model: CLIENT_DEFAULT_MODEL,

    isLoadingSessions: false,
    isStreaming: false,
    canvas: initialCanvas,
    sidebarQuery: "",
    codeEditorOpen: false,
    pendingPrompt: null,
    currentUserId: null,

    setSessions: (sessions) => set({ sessions }),
    upsertSession: (s) => set((state) => {
        const existing = state.sessions.findIndex((x) => x.id === s.id);
        if (existing === -1) return { sessions: [s, ...state.sessions] };
        const next = [...state.sessions];
        next[existing] = s;
        return { sessions: next };
    }),
    removeSession: (id) => set((state) => ({
        sessions: state.sessions.filter((s) => s.id !== id),
        activeSessionId: state.activeSessionId === id ? null : state.activeSessionId,
        messages: state.activeSessionId === id ? [] : state.messages,
        currentCode: state.activeSessionId === id ? "" : state.currentCode,
    })),
    setFolders: (folders) => set({ folders }),
    upsertFolder: (f) => set((state) => {
        const idx = state.folders.findIndex((x) => x.id === f.id);
        if (idx === -1) return { folders: [f, ...state.folders] };
        const next = [...state.folders];
        next[idx] = f;
        return { folders: next };
    }),
    removeFolder: (id) => set((state) => ({
        folders: state.folders.filter((f) => f.id !== id),
        // unfile sessions that were in the deleted folder
        sessions: state.sessions.map((s) => s.folder_id === id ? { ...s, folder_id: null } : s),
    })),
    setActiveSession: (id) => set({ activeSessionId: id }),
    setMessages: (messages) => set({ messages }),
    appendMessage: (m) => set((s) => ({ messages: [...s.messages, m] })),
    updateLastAssistantContent: (chunk) => set((s) => {
        const msgs = [...s.messages];
        const last = msgs[msgs.length - 1];
        if (last && last.role === "assistant") {
            msgs[msgs.length - 1] = { ...last, content: last.content + chunk };
        }
        return { messages: msgs };
    }),
    setCurrentCode: (currentCode) => set({ currentCode }),
    setDiagramType: (diagramType) => set({ diagramType }),
    setModel: (model) => set({ model }),
    setIsLoadingSessions: (isLoadingSessions) => set({ isLoadingSessions }),
    setIsStreaming: (isStreaming) => set({ isStreaming }),
    setCanvas: (c) => set((s) => ({ canvas: { ...s.canvas, ...c } })),
    resetCanvas: () => set({ canvas: initialCanvas }),
    setSidebarQuery: (sidebarQuery) => set({ sidebarQuery }),
    setCodeEditorOpen: (codeEditorOpen) => set({ codeEditorOpen }),
    setPendingPrompt: (pendingPrompt) => set({ pendingPrompt }),
    setCurrentUserId: (currentUserId) => set({ currentUserId }),
}));
