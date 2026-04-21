"use client";

import { useEffect, useRef, useState } from "react";
import { Send, Loader2, Settings, CheckCircle2, Wrench } from "lucide-react";
import { AVAILABLE_MODELS } from "@/shared/config/models";
import { useDiagramStore } from "../lib/store";
import type { DiagramMessage } from "../lib/types";
import { ensureMermaidInitialized } from "../lib/mermaid-init";

/**
 * Validate mermaid code client-side. Returns an error message if parsing
 * fails, or null if the code is valid. Uses dynamic import so mermaid
 * is only pulled in on the browser.
 */
async function checkMermaidParse(code: string): Promise<string | null> {
    try {
        ensureMermaidInitialized();
        const mermaid = (await import("mermaid")).default;
        await mermaid.parse(code);
        return null;
    } catch (e) {
        return (e as Error).message || "Unbekannter Parse-Fehler";
    }
}

function buildAutoFixPrompt(errorMsg: string, brokenCode: string): string {
    return `Der zuletzt generierte Mermaid-Code produziert einen Parse-Fehler:

\`\`\`
${errorMsg}
\`\`\`

Bitte korrigiere den Code so, dass er valides Mermaid ist. Hier der fehlerhafte Code zur Referenz:

\`\`\`mermaid
${brokenCode}
\`\`\``;
}

const DIAGRAM_TYPE_HINTS = ["(auto)", "flowchart", "sequenceDiagram", "classDiagram", "stateDiagram", "erDiagram", "gantt", "pie", "journey", "mindmap"];

function stripMermaidBlock(content: string): { before: string; hasBlock: boolean; after: string } {
    const m = content.match(/```mermaid\s*\n[\s\S]*?```/);
    if (!m) return { before: content, hasBlock: false, after: "" };
    const idx = content.indexOf(m[0]);
    return {
        before: content.slice(0, idx).trim(),
        hasBlock: true,
        after: content.slice(idx + m[0].length).trim(),
    };
}

function MessageBubble({ m }: { m: DiagramMessage }) {
    const isUser = m.role === "user";
    const parts = isUser ? { before: m.content, hasBlock: false, after: "" } : stripMermaidBlock(m.content);

    return (
        <div className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-lg border px-3 py-2 text-sm ${
                isUser
                    ? "border-cyan-500/30 bg-cyan-500/10 text-white"
                    : "border-[#2d3136] bg-[#111827] text-slate-100"
            }`}>
                {parts.before && <div className="whitespace-pre-wrap">{parts.before}</div>}
                {parts.hasBlock && (
                    <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        Diagramm aktualisiert
                    </div>
                )}
                {parts.after && <div className="mt-2 whitespace-pre-wrap">{parts.after}</div>}
            </div>
        </div>
    );
}

export function ChatPanel() {
    const activeId = useDiagramStore((s) => s.activeSessionId);
    const sessions = useDiagramStore((s) => s.sessions);
    const currentUserId = useDiagramStore((s) => s.currentUserId);
    const activeSession = sessions.find((s) => s.id === activeId);
    const isOwner = !!activeSession && currentUserId != null && activeSession.user_id === currentUserId;
    const messages = useDiagramStore((s) => s.messages);
    const isStreaming = useDiagramStore((s) => s.isStreaming);
    const model = useDiagramStore((s) => s.model);
    const setModel = useDiagramStore((s) => s.setModel);

    const appendMessage = useDiagramStore((s) => s.appendMessage);
    const updateLastAssistantContent = useDiagramStore((s) => s.updateLastAssistantContent);
    const setIsStreaming = useDiagramStore((s) => s.setIsStreaming);
    const setCurrentCode = useDiagramStore((s) => s.setCurrentCode);
    const setDiagramType = useDiagramStore((s) => s.setDiagramType);
    const upsertSession = useDiagramStore((s) => s.upsertSession);

    const [input, setInput] = useState("");
    const [typeHint, setTypeHint] = useState<string>("(auto)");
    const [useMsLearn, setUseMsLearn] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [autoFixNotice, setAutoFixNotice] = useState<string | null>(null);
    const retryCountRef = useRef(0);
    const scrollRef = useRef<HTMLDivElement>(null);

    const MAX_AUTO_RETRIES = 2;

    useEffect(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }, [messages]);

    // External components (e.g. canvas type-switcher) can enqueue a prompt
    // via the store; we pick it up here and send it through the normal flow.
    const pendingPrompt = useDiagramStore((s) => s.pendingPrompt);
    const setPendingPrompt = useDiagramStore((s) => s.setPendingPrompt);
    useEffect(() => {
        if (pendingPrompt && activeId && !isStreaming) {
            const toSend = pendingPrompt;
            setPendingPrompt(null);
            retryCountRef.current = 0;
            setAutoFixNotice(null);
            sendMessage(toSend, false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pendingPrompt, activeId, isStreaming]);

    async function sendMessage(content: string, isRetry: boolean): Promise<void> {
        if (!activeId) return;
        setIsStreaming(true);

        const nowIso = new Date().toISOString();
        const prevCode = useDiagramStore.getState().currentCode;

        appendMessage({
            id: `tmp-u-${Date.now()}`,
            session_id: activeId,
            role: "user",
            content,
            mermaid_code: null,
            created_at: nowIso,
        });
        appendMessage({
            id: `tmp-a-${Date.now()}`,
            session_id: activeId,
            role: "assistant",
            content: "",
            mermaid_code: null,
            created_at: nowIso,
        });

        try {
            const resp = await fetch(`/api/diagram-generator/sessions/${activeId}/messages`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    content,
                    model,
                    typeHint: typeHint === "(auto)" ? undefined : typeHint,
                    useMsLearn,
                }),
            });

            if (!resp.ok || !resp.body) {
                throw new Error(`Request failed: ${resp.status}`);
            }

            const reader = resp.body.getReader();
            const decoder = new TextDecoder();
            while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                const chunk = decoder.decode(value, { stream: true });
                updateLastAssistantContent(chunk);
            }

            const sessRes = await fetch(`/api/diagram-generator/sessions/${activeId}`).then((r) => r.json());
            let newCode = "";
            if (sessRes.session) {
                newCode = sessRes.session.current_code ?? "";
                setCurrentCode(newCode);
                setDiagramType(sessRes.session.diagram_type ?? "other");
                upsertSession(sessRes.session);
            }

            // Auto-fix: if new code was produced but it fails mermaid.parse,
            // silently resend with the error so the AI can correct itself.
            if (newCode && newCode !== prevCode && retryCountRef.current < MAX_AUTO_RETRIES) {
                const parseErr = await checkMermaidParse(newCode);
                if (parseErr) {
                    retryCountRef.current += 1;
                    setIsStreaming(false);
                    setAutoFixNotice(
                        `Syntax-Fehler erkannt — korrigiere automatisch (${retryCountRef.current}/${MAX_AUTO_RETRIES})…`,
                    );
                    await sendMessage(buildAutoFixPrompt(parseErr, newCode), true);
                    return;
                }
            }
        } catch (err) {
            alert(`Generierung fehlgeschlagen: ${(err as Error).message}`);
        } finally {
            if (!isRetry) {
                retryCountRef.current = 0;
                setAutoFixNotice(null);
            }
            setIsStreaming(false);
        }
    }

    function onSend() {
        if (!activeId || !input.trim() || isStreaming || !isOwner) return;
        const content = input.trim();
        setInput("");
        retryCountRef.current = 0;
        setAutoFixNotice(null);
        sendMessage(content, false);
    }

    if (!activeId) {
        return (
            <div className="flex h-full items-center justify-center text-slate-500">
                Wähle links eine Session oder lege eine neue an.
            </div>
        );
    }

    return (
        <div className="flex h-full flex-col">
            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4">
                {messages.length === 0 ? (
                    <div className="rounded-lg border border-[#2d3136] bg-[#111827] p-4 text-sm text-slate-400">
                        Beschreibe das Diagramm, das du erstellen möchtest.
                    </div>
                ) : (
                    messages.map((m) => <MessageBubble key={m.id} m={m} />)
                )}
                {isStreaming && (
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        AI generiert...
                    </div>
                )}
                {autoFixNotice && (
                    <div className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-xs text-amber-200">
                        <Wrench className="h-3 w-3" />
                        {autoFixNotice}
                    </div>
                )}
            </div>

            <div className="border-t border-[#2d3136] bg-[#0F1629] p-3">
                {settingsOpen && (
                    <div className="mb-2 space-y-2 rounded-md border border-[#2d3136] bg-[#0B1120] p-2 text-xs">
                        <div className="grid grid-cols-2 gap-2">
                            <label className="flex flex-col gap-1">
                                <span className="text-slate-400">Modell</span>
                                <select
                                    value={model}
                                    onChange={(e) => setModel(e.target.value)}
                                    className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1 text-white"
                                >
                                    {AVAILABLE_MODELS.map((m) => (
                                        <option key={m.value} value={m.value}>{m.label}</option>
                                    ))}
                                </select>
                            </label>
                            <label className="flex flex-col gap-1">
                                <span className="text-slate-400">Diagramm-Typ (Hint)</span>
                                <select
                                    value={typeHint}
                                    onChange={(e) => setTypeHint(e.target.value)}
                                    className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1 text-white"
                                >
                                    {DIAGRAM_TYPE_HINTS.map((t) => <option key={t} value={t}>{t}</option>)}
                                </select>
                            </label>
                        </div>
                        <label className="flex cursor-pointer items-start gap-2 rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5">
                            <input
                                type="checkbox"
                                checked={useMsLearn}
                                onChange={(e) => setUseMsLearn(e.target.checked)}
                                className="mt-0.5 accent-cyan-500"
                            />
                            <div className="flex-1">
                                <div className="text-slate-200">Microsoft Learn Kontext einbeziehen</div>
                                <div className="text-[10px] text-slate-500">
                                    AI darf learn.microsoft.com durchsuchen (Business Central, Dynamics 365, Azure, Power Platform, Visio, Office), um offizielle Begriffe und Prozess-Schritte für das Diagramm zu holen.
                                </div>
                            </div>
                        </label>
                    </div>
                )}

                <div className="flex items-end gap-2">
                    <button
                        onClick={() => setSettingsOpen((v) => !v)}
                        className="rounded p-2 text-slate-400 hover:bg-[#111827] hover:text-white"
                        title="Einstellungen"
                    >
                        <Settings className="h-4 w-4" />
                    </button>
                    <textarea
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey) {
                                e.preventDefault();
                                onSend();
                            }
                        }}
                        placeholder={isOwner ? "Beschreibe dein Diagramm..." : "Read-only — diese Session wurde geteilt."}
                        rows={2}
                        disabled={isStreaming || !isOwner}
                        className="flex-1 resize-none rounded-md border border-[#2d3136] bg-[#111827] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none disabled:opacity-50"
                    />
                    <button
                        onClick={onSend}
                        disabled={!input.trim() || isStreaming || !isOwner}
                        className="rounded-md bg-cyan-600 p-2 text-white transition hover:bg-cyan-500 disabled:opacity-50"
                        title="Senden (Enter)"
                    >
                        <Send className="h-4 w-4" />
                    </button>
                </div>
            </div>
        </div>
    );
}
