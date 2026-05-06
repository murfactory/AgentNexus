"use client";

import { useEffect, useRef, useState } from "react";
import { Send, Loader2, Settings } from "lucide-react";
import { AVAILABLE_MODELS } from "@/shared/config/models";
import type { DesignerMessage } from "@/shared/lib/db/devops-test-designer-client";

export interface DesignerChatPanelProps {
    sessionId: string;
    onAssistantStream: (fullText: string) => void;
    onAssistantDone: () => void;
}

export function DesignerChatPanel({ sessionId, onAssistantStream, onAssistantDone }: DesignerChatPanelProps) {
    const [messages, setMessages] = useState<DesignerMessage[]>([]);
    const [input, setInput] = useState("");
    const [model, setModel] = useState(AVAILABLE_MODELS[0]?.value ?? "");
    const [useMsLearn, setUseMsLearn] = useState(true);
    const [streaming, setStreaming] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const scrollRef = useRef<HTMLDivElement>(null);

    async function refreshMessages() {
        const r = await fetch(`/api/devops/test-designer/sessions/${sessionId}/messages`).then((r) => r.json());
        setMessages(r.messages ?? []);
    }
    useEffect(() => { if (sessionId) refreshMessages(); }, [sessionId]);
    useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [messages]);

    async function send() {
        if (!input.trim() || streaming) return;
        const content = input.trim();
        setInput("");
        setStreaming(true);
        const tempId = `tmp-${Date.now()}`;
        setMessages((m) => [...m,
            { id: `${tempId}-u`, session_id: sessionId, role: "user", content, parsed_test_cases: null, created_at: new Date().toISOString() },
            { id: `${tempId}-a`, session_id: sessionId, role: "assistant", content: "", parsed_test_cases: null, created_at: new Date().toISOString() },
        ]);

        try {
            const resp = await fetch(`/api/devops/test-designer/sessions/${sessionId}/messages`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ content, model, useMsLearn }),
            });
            if (!resp.ok || !resp.body) throw new Error(`HTTP ${resp.status}`);
            const reader = resp.body.getReader();
            const decoder = new TextDecoder();
            let buf = "";
            while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                buf += decoder.decode(value, { stream: true });
                setMessages((m) => {
                    const copy = [...m];
                    copy[copy.length - 1] = { ...copy[copy.length - 1], content: buf };
                    return copy;
                });
                onAssistantStream(buf);
            }
            await refreshMessages();
            onAssistantDone();
        } catch (e) {
            alert(`Fehler: ${(e as Error).message}`);
        } finally {
            setStreaming(false);
        }
    }

    return (
        <div className="flex h-full flex-col">
            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4">
                {messages.map((m) => (
                    <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                        <div className={`max-w-[85%] whitespace-pre-wrap rounded-lg border px-3 py-2 text-sm ${m.role === "user" ? "border-cyan-500/30 bg-cyan-500/10 text-white" : "border-[#2d3136] bg-[#111827] text-slate-100"}`}>
                            {m.content || (streaming && m.role === "assistant" ? "…" : "")}
                        </div>
                    </div>
                ))}
                {streaming && <div className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-3 w-3 animate-spin" />AI denkt…</div>}
            </div>

            <div className="border-t border-[#2d3136] bg-[#0F1629] p-3">
                {settingsOpen && (
                    <div className="mb-2 space-y-2 rounded-md border border-[#2d3136] bg-[#0B1120] p-2 text-xs">
                        <label className="flex flex-col gap-1">
                            <span className="text-slate-400">Modell</span>
                            <select value={model} onChange={(e) => setModel(e.target.value)} className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1 text-white">
                                {AVAILABLE_MODELS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                            </select>
                        </label>
                        <label className="flex cursor-pointer items-start gap-2 rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5">
                            <input type="checkbox" checked={useMsLearn} onChange={(e) => setUseMsLearn(e.target.checked)} className="mt-0.5 accent-cyan-500" />
                            <div className="flex-1">
                                <div className="text-slate-200">Microsoft Learn nachschlagen</div>
                                <div className="text-[10px] text-slate-500">AI nutzt searchMicrosoftLearn / fetchMicrosoftLearn für offizielle Begriffe.</div>
                            </div>
                        </label>
                    </div>
                )}
                <div className="flex items-end gap-2">
                    <button onClick={() => setSettingsOpen((v) => !v)} className="rounded p-2 text-slate-400 hover:bg-[#111827] hover:text-white" title="Einstellungen">
                        <Settings className="h-4 w-4" />
                    </button>
                    <textarea
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
                        rows={2}
                        disabled={streaming}
                        placeholder="Beschreibe den Prozess: z.B. 'Bestellung erstellen, freigeben, buchen'"
                        className="flex-1 resize-none rounded-md border border-[#2d3136] bg-[#111827] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none disabled:opacity-50"
                    />
                    <button onClick={send} disabled={!input.trim() || streaming} className="rounded-md bg-cyan-600 p-2 text-white hover:bg-cyan-500 disabled:opacity-50" title="Senden">
                        <Send className="h-4 w-4" />
                    </button>
                </div>
            </div>
        </div>
    );
}
