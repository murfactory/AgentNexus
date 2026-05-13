"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useTranslations } from "next-intl";
import {
    Send, Bot, User, Terminal, Loader2, CheckCircle, Github,
    Settings, ArrowRight, Zap, X, BrainCircuit
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { ProposalViewer } from "./proposal-viewer";
import { AppDeliveryPanel, type BuildStep } from "./app-delivery-panel";
import { SaveIndicator, type SaveStatus } from "./save-indicator";
import { ErrorAlert } from "./error-alert";
import { ErrorCode } from "@/features/al-app-factory/lib/errors";
import { useAgentConfig } from "@/shared/lib/context/agent-config-context";
import { AgentConfigDialog } from "@/features/agents/components/agent-config-dialog";
import { ALGenerator } from "@/features/al-app-factory/lib/al-generator";
import { validateBlueprint } from "@/features/al-app-factory/lib/validate-blueprint";
import { cacheSession } from "@/features/al-app-factory/lib/session-store";
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";
import type { SessionRow, MessageRow } from "@/features/al-app-factory/lib/session-types";

interface Message {
    role: "user" | "assistant";
    content: string;
    type?: "text" | "proposal" | "code" | "consultant" | "thinking";
    data?: any;
}

interface TerminalLog {
    type: "info" | "error" | "success" | "warning" | "file" | "done";
    message: string;
    content?: string;
    timestamp: string;
}

interface Props {
    sessionId: string;
    initialSession: SessionRow;
    initialMessages: MessageRow[];
    isOwner: boolean;
}

const DEFAULT_TITLES = new Set(["Neue App"]);
const EXTEND_TITLE_PREFIX = "Erweiterung: ";

function messagesFromRows(rows: MessageRow[]): Message[] {
    return rows
        .filter(r => r.role === "user" || r.role === "assistant")
        .map(r => ({ role: r.role as "user" | "assistant", content: r.content }));
}

export function ChatInterface({ sessionId, initialSession, initialMessages, isOwner }: Props) {
    const t = useTranslations("ALAppFactory");
    const mode = initialSession.mode;
    const targetRepo = initialSession.target_repo ?? undefined;
    const baseBlueprint = initialSession.base_blueprint;

    const seeded: Message[] = messagesFromRows(initialMessages);
    const [messages, setMessages] = useState<Message[]>(seeded.length > 0 ? seeded : [{
        role: "assistant",
        content: mode === "extend" && initialSession.blueprint
            ? extendGreeting(initialSession.blueprint)
            : "Hello! I'm your Business Central Architect. What kind of solution are we building today?",
        type: "consultant",
    }]);
    const [input, setInput] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [proposal, setProposal] = useState<ProposalBlueprint | null>(initialSession.blueprint ?? null);
    const [generatedCode, setGeneratedCode] = useState<string>("");
    const [terminalLogs, setTerminalLogs] = useState<TerminalLog[]>([]);
    const [showTerminal, setShowTerminal] = useState(false);
    const [repoUrl, setRepoUrl] = useState("");
    const [buildStatus, setBuildStatus] = useState<"idle" | "queued" | "in_progress" | "completed" | "failure">("idle");
    const [downloadUrl, setDownloadUrl] = useState<string | undefined>(initialSession.last_build?.runId
        ? `/api/al-app-factory/download-app?owner=${encodeURIComponent(initialSession.last_build.repoOwner)}&repo=${encodeURIComponent(initialSession.last_build.repoName)}&runId=${initialSession.last_build.runId}`
        : undefined);
    const [buildStep, setBuildStep] = useState<BuildStep>(initialSession.last_build?.status === "ready" ? "ready" : initialSession.last_build?.status === "failed" ? "failed" : "generating");
    const [healingAttempt, setHealingAttempt] = useState(0);
    const [buildLogs, setBuildLogs] = useState<string[]>([]);
    const [buildError, setBuildError] = useState<string | undefined>();
    const [isBuilding, setIsBuilding] = useState(false);
    const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
    const [chatError, setChatError] = useState<{ code: ErrorCode; message?: string } | null>(null);

    const { config } = useAgentConfig();
    const chatScrollRef = useRef<HTMLDivElement>(null);
    const terminalRef = useRef<HTMLDivElement>(null);
    const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const titleRef = useRef<string>(initialSession.title);
    const pendingRetryRef = useRef<string | null>(null);

    useEffect(() => {
        if (!proposal || !isOwner) return;
        const current = titleRef.current;
        const isDefault = DEFAULT_TITLES.has(current) || current.startsWith(EXTEND_TITLE_PREFIX);
        if (isDefault && proposal.title && proposal.title !== current) {
            titleRef.current = proposal.title;
            void fetch(`/api/al-app-factory/sessions/${sessionId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title: proposal.title }),
            });
        }
    }, [proposal, isOwner, sessionId]);

    useEffect(() => {
        if (!isOwner) return;
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        setSaveStatus("saving");
        saveTimerRef.current = setTimeout(async () => {
            try {
                const res = await fetch(`/api/al-app-factory/sessions/${sessionId}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ blueprint: proposal }),
                });
                const j = await res.json();
                setSaveStatus(j.success ? "saved" : "error");
                cacheSession(sessionId, { blueprint: proposal, updatedAt: new Date().toISOString() });
            } catch {
                setSaveStatus("error");
            }
        }, 2000);
        return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); };
    }, [proposal, sessionId, isOwner]);

    const appendToDb = useCallback(async (role: "user" | "assistant", content: string) => {
        if (!isOwner) return;
        try {
            await fetch(`/api/al-app-factory/sessions/${sessionId}/messages`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ role, content }),
            });
        } catch { /* swallow — cache still has it */ }
    }, [sessionId, isOwner]);

    useEffect(() => { scrollToChat(); }, [messages]);
    useEffect(() => { scrollToTerminal(); }, [terminalLogs]);

    function scrollToChat() { if (chatScrollRef.current) chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight; }
    function scrollToTerminal() { if (terminalRef.current) terminalRef.current.scrollTop = terminalRef.current.scrollHeight; }

    async function handleSendMessage(e?: React.FormEvent, retryOverride?: string) {
        e?.preventDefault();
        if (isLoading || !isOwner) return;
        const isRetry = retryOverride !== undefined;
        const userMessage = isRetry ? retryOverride : input.trim();
        if (!userMessage) return;

        const messagesWithUser = isRetry
            ? messages
            : [...messages, { role: "user" as const, content: userMessage }];

        if (!isRetry) {
            setInput("");
            setMessages(messagesWithUser);
            void appendToDb("user", userMessage);
        }
        setIsLoading(true);

        try {
            const generateBody: any = {
                messages: messagesWithUser,
                model: config.model,
            };
            if (mode === "extend" && proposal) {
                generateBody.mode = "refine";
                generateBody.blueprint = proposal;
            } else {
                generateBody.mode = proposal ? "refine" : "proposal";
                if (proposal) generateBody.blueprint = proposal;
            }

            const response = await fetch("/api/al-app-factory/generate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(generateBody),
            });
            if (!response.ok) {
                const errorBody = await response.json().catch(() => ({}));
                throw new Error(errorBody.error?.message || errorBody.error || `Server error (${response.status})`);
            }
            const result = await response.json();
            if (!result.success) throw new Error(result.error?.message || result.error || "Generation failed");

            const sentMode = generateBody.mode as "proposal" | "refine";
            let reply: Message;
            if (sentMode === "proposal" || sentMode === "refine") {
                try {
                    const parsed = JSON.parse(result.data);
                    setProposal(parsed);
                    reply = {
                        role: "assistant",
                        content: sentMode === "refine"
                            ? "Ich habe den Blueprint entsprechend aktualisiert. Prüfe die Änderungen im Panel."
                            : "I've created a technical proposal based on your requirements. Review it in the panel.",
                        type: "proposal",
                        data: parsed,
                    };
                } catch {
                    reply = { role: "assistant", content: result.data, type: "consultant" };
                }
            } else {
                reply = { role: "assistant", content: result.data, type: "text" };
            }
            setMessages(prev => [...prev, reply]);
            void appendToDb("assistant", reply.content);
            pendingRetryRef.current = null;
        } catch (err: any) {
            console.error(err);
            const code = (err?.code && (Object.values(ErrorCode) as string[]).includes(err.code)) ? err.code as ErrorCode : "INTERNAL_ERROR";
            setChatError({ code, message: err?.message });
            pendingRetryRef.current = userMessage;
        } finally {
            setIsLoading(false);
        }
    }

    async function handleDevelopApp() {
        if (!proposal || !isOwner || isLoading || showTerminal) return;
        const { blockers } = validateBlueprint(proposal);
        if (blockers.length > 0) {
            const errorList = blockers.map(e => `- ${e.message}`).join("\n");
            const msg = `Blueprint has issues that need to be fixed first:\n${errorList}`;
            setMessages(prev => [...prev, { role: "assistant", content: msg }]);
            void appendToDb("assistant", msg);
            return;
        }
        setTerminalLogs([]);
        setShowTerminal(true);
        setRepoUrl("");
        setBuildStatus("idle");
        setIsBuilding(true);
        setBuildStep("generating");
        setBuildLogs([]);
        setDownloadUrl(undefined);
        setBuildError(undefined);
        setHealingAttempt(0);

        const handleSseEvent = (evt: { type: string; message?: string; repoUrl?: string; repoName?: string; repoOwner?: string; runId?: number; buildStatus?: string; content?: string }) => {
            if (evt.message) setBuildLogs(l => [...l, evt.message!]);
            if (evt.type === "file") setBuildStep("committing");
            if (evt.message?.startsWith("Extend-Modus") || evt.message?.includes("Pushing source code") || evt.message?.includes("committed")) setBuildStep("committing");
            if (evt.message?.includes("CI/CD Status: queued")) setBuildStep("build-queued");
            if (evt.message?.includes("CI/CD Status: in_progress")) setBuildStep("build-running");
            if (evt.message?.includes("Wir korrigieren")) {
                const m = evt.message.match(/Versuch (\d+)/);
                setHealingAttempt(m ? Number(m[1]) : 1);
                setBuildStep("healing");
            }
            if (evt.type === "done") {
                if (evt.buildStatus === "success" && evt.repoOwner && evt.repoName && evt.runId) {
                    const url = `/api/al-app-factory/download-app?owner=${encodeURIComponent(evt.repoOwner)}&repo=${encodeURIComponent(evt.repoName)}&runId=${evt.runId}`;
                    setDownloadUrl(url);
                    setBuildStep("ready");
                    void persistLastBuild({
                        runId: evt.runId,
                        repoUrl: evt.repoUrl ?? "",
                        repoOwner: evt.repoOwner,
                        repoName: evt.repoName,
                        status: "ready",
                        completedAt: new Date().toISOString(),
                    });
                } else {
                    setBuildStep("failed");
                    setBuildError("Build konnte nicht abgeschlossen werden.");
                    if (evt.repoOwner && evt.repoName) {
                        void persistLastBuild({
                            runId: evt.runId,
                            repoUrl: evt.repoUrl ?? "",
                            repoOwner: evt.repoOwner,
                            repoName: evt.repoName,
                            status: "failed",
                            completedAt: new Date().toISOString(),
                        });
                    }
                }
            }
        };

        const startMsg = `Starting AL App Development using model ${config.model}...`;
        setMessages(prev => [...prev, { role: "assistant", content: startMsg }]);
        void appendToDb("assistant", startMsg);

        const generatedFiles: any[] = [];
        try {
            const createAppBody: any = {
                blueprint: proposal,
                modelId: config.model,
                context: [config.context],
                skills: [config.skills],
                template: config.template,
            };
            if (mode === "extend" && targetRepo) {
                createAppBody.mode = "extend";
                createAppBody.targetRepo = targetRepo;
            } else {
                createAppBody.mode = "new";
            }
            const response = await fetch("/api/al-app-factory/create-app", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(createAppBody),
            });
            if (!response.body) throw new Error("No response body");
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                const chunk = decoder.decode(value);
                const lines = chunk.split("\n\n");
                for (const line of lines) {
                    if (line.startsWith("data: ")) {
                        try {
                            const data = JSON.parse(line.substring(6));
                            setTerminalLogs(prev => [...prev, { type: data.type, message: data.message, timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) }]);
                            handleSseEvent(data);
                            if (data.type === "file") generatedFiles.push({ path: data.message, content: data.content });
                            if (data.message?.includes("CI/CD Status:")) {
                                const m = data.message.match(/Status: (\w+)/);
                                if (m) setBuildStatus(m[1].toLowerCase() as any);
                            }
                            if (data.type === "done" && data.repoUrl) {
                                setRepoUrl(data.repoUrl);
                                const completeMsg = `Development complete! Repository created: ${data.repoName}`;
                                setMessages(prev => [...prev, { role: "assistant", content: completeMsg }]);
                                void appendToDb("assistant", completeMsg);
                                if (generatedFiles.length > 0) {
                                    setGeneratedCode(generatedFiles.map(f => `// --- FILE: ${f.path} ---\n${f.content}\n\n`).join("\n"));
                                }
                            }
                        } catch (e) {
                            console.warn("Failed to parse SSE event:", line, e);
                        }
                    }
                }
            }
        } catch (err: any) {
            setTerminalLogs(prev => [...prev, { type: "error", message: err.message, timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) }]);
            setBuildStep("failed");
            setBuildError(err?.message || "Unerwarteter Fehler beim Build.");
            setChatError({ code: "BUILD_FAILED", message: err?.message });
        }
    }

    async function persistLastBuild(last_build: NonNullable<SessionRow["last_build"]>) {
        if (!isOwner) return;
        await fetch(`/api/al-app-factory/sessions/${sessionId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ last_build }),
        });
    }

    function handleAcceptProposal() {
        if (!proposal) return;
        const specMd = ALGenerator.generateSpec(proposal);
        const msgs = [
            { role: "assistant" as const, content: "Great! I've generated the detailed implementation specification based on your acceptance:" },
            { role: "assistant" as const, content: specMd },
            { role: "assistant" as const, content: "You can now proceed to the development phase. Click 'Start Coding' in the Proposal Preview to begin." },
        ];
        setMessages(prev => [...prev, ...msgs]);
        msgs.forEach(m => void appendToDb(m.role, m.content));
    }

    function handleRejectProposal() {
        setProposal(null);
        const msg = "I've closed the proposal.";
        setMessages(prev => [...prev, { role: "assistant", content: msg }]);
        void appendToDb("assistant", msg);
    }

    return (
        <div className="flex flex-col flex-1 bg-[#020617] text-slate-200 overflow-hidden font-sans selection:bg-cyan-500/30 relative">
            <div className="fixed inset-0 overflow-hidden pointer-events-none">
                <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-600/10 rounded-full blur-[120px]" />
                <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-cyan-600/10 rounded-full blur-[120px]" />
            </div>

            {!isOwner && (
                <div className="px-6 py-2 bg-amber-500/10 border-b border-amber-500/20 text-xs text-amber-200">
                    {t("chat.readOnlyBanner")}
                </div>
            )}

            <header className="h-16 border-b border-white/5 bg-slate-950/40 backdrop-blur-xl flex items-center justify-between px-6 z-10">
                <div className="flex items-center gap-3">
                    <div className="p-2 bg-gradient-to-br from-blue-600 to-cyan-500 rounded-xl shadow-lg shadow-blue-900/40">
                        <Zap className="h-5 w-5 text-white" />
                    </div>
                    <div>
                        <h1 className="text-lg font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-400">AL App Factory</h1>
                        <p className="text-[10px] uppercase tracking-[0.2em] text-cyan-400/70 font-bold">Model: {config.model}</p>
                    </div>
                </div>
                <div className="flex items-center gap-4">
                    <AgentConfigDialog trigger={<Button variant="ghost" size="sm" className="text-slate-400 hover:text-white hover:bg-white/5 rounded-full px-4"><Settings className="h-4 w-4 mr-2" />Config</Button>} />
                </div>
            </header>

            <div className="flex-1 flex overflow-hidden relative">
                <div className={`flex flex-col flex-1 transition-all duration-500 ${(proposal || isBuilding) ? "w-[45%]" : "w-full"} border-r border-white/5`}>
                    <div className="flex-1 overflow-y-auto p-6 space-y-6 scroll-smooth scrollbar-thin" ref={chatScrollRef}>
                        {messages.map((message, index) => (
                            <div key={index} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"} animate-in fade-in slide-in-from-bottom-2 duration-300`}>
                                <div className={`max-w-[85%] flex gap-4 ${message.role === "user" ? "flex-row-reverse" : ""}`}>
                                    <div className={`shrink-0 h-10 w-10 rounded-2xl flex items-center justify-center shadow-lg ${message.role === "user" ? "bg-gradient-to-br from-blue-600 to-indigo-700" : message.type === "consultant" ? "bg-gradient-to-br from-slate-700 to-slate-900 border border-white/10" : "bg-gradient-to-br from-emerald-600 to-cyan-700"}`}>
                                        {message.role === "user" ? <User className="h-5 w-5 text-white" /> : <Bot className="h-5 w-5 text-white" />}
                                    </div>
                                    <div className={`relative px-5 py-3 rounded-3xl shadow-sm text-sm leading-relaxed whitespace-pre-wrap ${message.role === "user" ? "bg-blue-600 text-white rounded-tr-none border border-blue-500/50" : "bg-slate-900/90 text-slate-200 rounded-tl-none border border-white/10"}`}>
                                        {message.content}
                                    </div>
                                </div>
                            </div>
                        ))}
                        {isLoading && (
                            <div className="flex justify-start animate-pulse">
                                <div className="max-w-[85%] flex gap-4">
                                    <div className="h-10 w-10 rounded-2xl bg-slate-800 flex items-center justify-center"><Loader2 className="h-5 w-5 text-slate-500 animate-spin" /></div>
                                    <div className="px-5 py-3 rounded-3xl bg-slate-900/50 text-slate-500 text-sm italic">{t("chat.thinking")}</div>
                                </div>
                            </div>
                        )}
                    </div>
                    <div className="p-6 bg-slate-950/20 backdrop-blur-md border-t border-white/5">
                        {chatError && (
                            <div className="mb-3">
                                <ErrorAlert
                                    code={chatError.code}
                                    message={chatError.message}
                                    onRetry={() => {
                                        const retryMsg = pendingRetryRef.current;
                                        setChatError(null);
                                        if (retryMsg) {
                                            void handleSendMessage(undefined, retryMsg);
                                        } else if (input.trim()) {
                                            void handleSendMessage();
                                        }
                                    }}
                                />
                            </div>
                        )}
                        <form onSubmit={handleSendMessage} className="relative group">
                            <input
                                value={input}
                                onChange={e => setInput(e.target.value)}
                                placeholder={isOwner ? t("chat.placeholder") : t("chat.readOnlyPlaceholder")}
                                className="w-full bg-slate-900/50 border border-white/10 rounded-2xl px-6 py-4 pr-16 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 placeholder:text-slate-500 text-sm font-medium"
                                disabled={isLoading || !isOwner}
                            />
                            <Button type="submit" disabled={isLoading || !input.trim() || !isOwner} className="absolute right-2 top-2 h-12 w-12 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 shadow-xl shadow-blue-900/20">
                                <Send className="h-5 w-5 text-white" />
                            </Button>
                        </form>
                    </div>
                </div>

                {isBuilding ? (
                    <div className="flex-1 bg-slate-950/40 backdrop-blur-md overflow-y-auto scrollbar-thin">
                        <AppDeliveryPanel step={buildStep} logs={buildLogs} healingAttempt={healingAttempt} downloadUrl={downloadUrl} errorMessage={buildError} />
                    </div>
                ) : proposal && (
                    <div className="flex-1 bg-slate-950/40 backdrop-blur-md p-6 overflow-y-auto scrollbar-thin">
                        <div className="mb-8">
                            <div className="flex items-center justify-between mb-4">
                                <h2 className="text-xl font-bold text-white flex items-center gap-3">
                                    <div className="p-2 bg-emerald-500/10 rounded-lg"><BrainCircuit className="h-5 w-5 text-emerald-500" /></div>
                                    {t("proposal.blueprintTitle")}
                                </h2>
                                {!generatedCode && isOwner && (
                                    <div className="flex gap-2">
                                        <Button variant="outline" size="sm" onClick={handleRejectProposal} className="border-red-500/30 text-red-400 hover:bg-red-500/10">
                                            <X className="h-4 w-4 mr-2" />{t("proposal.reject")}
                                        </Button>
                                        <Button size="sm" onClick={handleAcceptProposal} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                                            <CheckCircle className="h-4 w-4 mr-2" />{t("proposal.acceptAndSpec")}
                                        </Button>
                                    </div>
                                )}
                            </div>
                            <ProposalViewer blueprint={proposal} baseBlueprint={baseBlueprint ?? undefined} onUpdate={isOwner ? setProposal : () => {}} onDevelop={handleDevelopApp} developLabel={mode === "extend" ? t("proposal.developExtend") : t("proposal.developNew")} />
                        </div>
                    </div>
                )}
            </div>

            <SaveIndicator status={saveStatus} />
        </div>
    );
}

function extendGreeting(bp: ProposalBlueprint): string {
    const tables = (bp.tables || []).map(t => t.name).join(", ") || "—";
    const nTables = bp.tables?.length || 0;
    const nPages = bp.pages?.length || 0;
    const nCus = bp.codeunits?.length || 0;
    const version = bp.appManifest?.version || "?";
    const name = bp.appManifest?.name || bp.title;
    return `Ich habe **${name}** (v${version}) geladen. Sie enthält **${nTables} Tabellen** (${tables}), **${nPages} Pages** und **${nCus} Codeunits**. Was möchtest du ergänzen oder ändern?`;
}
