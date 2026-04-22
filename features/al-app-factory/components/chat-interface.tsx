"use client";

import React, { useState, useEffect, useRef } from 'react';
import {
  Send, Bot, User, Terminal, Loader2, CheckCircle, Github,
  Settings, ArrowRight, Zap, X, BrainCircuit, Plus, ArrowLeft
} from 'lucide-react';
import { saveSession, loadSession, clearSession } from '@/features/al-app-factory/lib/session-store';
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { ProposalViewer } from './proposal-viewer';
import { AppDeliveryPanel, type BuildStep } from './app-delivery-panel';
import { useAgentConfig } from '@/shared/lib/context/agent-config-context';
import { AgentConfigDialog } from '@/features/agents/components/agent-config-dialog';
import { Badge } from "@/shared/components/ui/badge";
import { ALGenerator } from '@/features/al-app-factory/lib/al-generator';
import { validateBlueprint } from '@/features/al-app-factory/lib/validate-blueprint';
import { ProposalBlueprint } from '@/features/al-app-factory/types/blueprint';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  type?: 'text' | 'proposal' | 'code' | 'consultant' | 'thinking';
  data?: any;
}

interface TerminalLog {
    type: 'info' | 'error' | 'success' | 'warning' | 'file' | 'done';
    message: string;
    content?: string;
    timestamp: string;
}

interface ChatInterfaceProps {
  mode?: "new" | "extend";
  targetRepo?: { owner: string; repo: string };
  initialBlueprint?: ProposalBlueprint;
  onBack?: () => void;
}

export function ChatInterface(props: ChatInterfaceProps = {}) {
  const { mode, initialBlueprint, onBack } = props;
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      content: "Hello! I'm your Business Central Architect. What kind of solution are we building today?",
      type: 'consultant'
    }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [proposal, setProposal] = useState<ProposalBlueprint | null>(initialBlueprint ?? null);
  // Frozen baseline for extend-mode diff markers. No setter → immutable for the whole session.
  const [baseBlueprint] = useState<ProposalBlueprint | null>(initialBlueprint ?? null);
  const [showBlueprintEditor, setShowBlueprintEditor] = useState(false);
  const [generatedCode, setGeneratedCode] = useState<string>("");
  const { config } = useAgentConfig();
  
  // Terminal State
  const [terminalLogs, setTerminalLogs] = useState<TerminalLog[]>([]);
  const [showTerminal, setShowTerminal] = useState(false);
  const [repoUrl, setRepoUrl] = useState("");
  const [isCreatingRepo, setIsCreatingRepo] = useState(false);
  const [buildStatus, setBuildStatus] = useState<'idle' | 'queued' | 'in_progress' | 'completed' | 'failure'>('idle');
  const [downloadUrl, setDownloadUrl] = useState<string | undefined>(undefined);

  // App-Delivery-Panel state (Task 22)
  const [buildStep, setBuildStep] = useState<BuildStep>("generating");
  const [healingAttempt, setHealingAttempt] = useState(0);
  const [buildLogs, setBuildLogs] = useState<string[]>([]);
  const [buildError, setBuildError] = useState<string | undefined>();
  const [isBuilding, setIsBuilding] = useState(false);

  const chatScrollRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<HTMLDivElement>(null);

  // Load session on mount (skip for extend-mode: fresh session per repo)
  useEffect(() => {
    if (mode === "extend") return;
    const session = loadSession();
    if (session) {
      setMessages(session.messages as Message[]);
      setProposal(session.proposal);
      setGeneratedCode(session.generatedCode);
      setRepoUrl(session.repoUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Extend-mode greeting: runs once on mount with loaded blueprint
  useEffect(() => {
    if (mode === "extend" && initialBlueprint) {
      const tables = (initialBlueprint.tables || []).map(t => t.name).join(", ") || "—";
      const nTables = initialBlueprint.tables?.length || 0;
      const nPages = initialBlueprint.pages?.length || 0;
      const nCus = initialBlueprint.codeunits?.length || 0;
      const version = initialBlueprint.appManifest?.version || "?";
      const name = initialBlueprint.appManifest?.name || initialBlueprint.title;
      setMessages([{
        role: 'assistant',
        content: `Ich habe **${name}** (v${version}) geladen. Sie enthält **${nTables} Tabellen** (${tables}), **${nPages} Pages** und **${nCus} Codeunits**. Was möchtest du ergänzen oder ändern?`,
        type: 'consultant',
      }]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save session on state changes
  useEffect(() => {
    saveSession({
      messages,
      proposal,
      generatedCode,
      repoUrl,
      updatedAt: new Date().toISOString(),
    });
  }, [messages, proposal, generatedCode, repoUrl]);

  const scrollToChat = () => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  };

  const scrollToTerminal = () => {
    if (terminalRef.current) {
        terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  };

  useEffect(() => {
    scrollToChat();
  }, [messages]);

  useEffect(() => {
    scrollToTerminal();
  }, [terminalLogs]);

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMessage = input.trim();
    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: userMessage }]);
    setIsLoading(true);

    try {
      // Build generate request body. Extend-mode forces every message into
      // refine-mode (blueprint is pre-loaded). New-mode stays proposal until
      // a blueprint exists, then switches to refine.
      const generateBody: any = {
        messages: [...messages, { role: 'user', content: userMessage }],
        model: config.model,
      };
      if (props.mode === 'extend' && proposal) {
        generateBody.mode = 'refine';
        generateBody.blueprint = proposal;
      } else {
        generateBody.mode = proposal ? 'refine' : 'proposal';
        if (proposal) generateBody.blueprint = proposal;
      }

      const response = await fetch('/api/al-app-factory/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(generateBody),
      });

      if (!response.ok) {
          const errorBody = await response.json().catch(() => ({}));
          throw new Error(errorBody.error || `Server error (${response.status})`);
      }

      const result = await response.json();

      if (!result.success) throw new Error(result.error || 'Generation failed');

      const sentMode = generateBody.mode as 'proposal' | 'refine';

      if (sentMode === 'proposal' || sentMode === 'refine') {
        try {
          const parsed = JSON.parse(result.data);
          setProposal(parsed);
          setMessages(prev => [...prev, {
            role: 'assistant',
            content: sentMode === 'refine'
              ? "Ich habe den Blueprint entsprechend aktualisiert. Prüfe die Änderungen im Panel."
              : "I've created a technical proposal based on your requirements. Review it in the panel.",
            type: 'proposal',
            data: parsed
          }]);
        } catch {
          // AI returned text instead of JSON - show as consultant message
          setMessages(prev => [...prev, {
            role: 'assistant',
            content: result.data,
            type: 'consultant'
          }]);
        }
      } else {
        setMessages(prev => [...prev, {
            role: 'assistant',
            content: result.data,
            type: 'text'
        }]);
      }
    } catch (e) {
      console.error(e);
      setMessages(prev => [...prev, { 
        role: 'assistant', 
        content: "I encountered an error while processing your request. Please try again." 
      }]);
    } finally {
      setIsLoading(false);
    }
  };


  const handleDevelopApp = async () => {
    if (isLoading || showTerminal) return;

    if (!proposal) return;
    const { blockers } = validateBlueprint(proposal);
    if (blockers.length > 0) {
        const errorList = blockers.map(e => `- ${e.message}`).join('\n');
        setMessages(prev => [...prev, {
            role: 'assistant',
            content: `Blueprint has issues that need to be fixed first:\n${errorList}`,
        }]);
        return;
    }

    setShowBlueprintEditor(false);
    scrollToChat();
    setTerminalLogs([]);
    setShowTerminal(true);
    setRepoUrl("");
    setBuildStatus('idle');

    // Task 22: App-Delivery-Panel state
    setIsBuilding(true);
    setBuildStep("generating");
    setBuildLogs([]);
    setDownloadUrl(undefined);
    setBuildError(undefined);
    setHealingAttempt(0);

    // Map a single SSE event to AppDeliveryPanel state.
    const handleSseEvent = (evt: { type: string; message?: string; repoUrl?: string; repoName?: string; repoOwner?: string; runId?: number; buildStatus?: string; content?: string }) => {
        if (evt.message) setBuildLogs(l => [...l, evt.message!]);
        if (evt.type === "file") setBuildStep("committing");
        if (evt.message?.startsWith("Extend-Modus") || evt.message?.includes("Pushing source code") || evt.message?.includes("committed")) {
            setBuildStep("committing");
        }
        if (evt.message?.includes("CI/CD Status: queued")) setBuildStep("build-queued");
        if (evt.message?.includes("CI/CD Status: in_progress")) setBuildStep("build-running");
        if (evt.message?.includes("Wir korrigieren")) {
            const m = evt.message.match(/Versuch (\d+)/);
            setHealingAttempt(m ? Number(m[1]) : 1);
            setBuildStep("healing");
        }
        if (evt.type === "done") {
            if (evt.buildStatus === "success" && evt.repoOwner && evt.repoName && evt.runId) {
                setDownloadUrl(`/api/al-app-factory/download-app?owner=${encodeURIComponent(evt.repoOwner)}&repo=${encodeURIComponent(evt.repoName)}&runId=${evt.runId}`);
                setBuildStep("ready");
            } else {
                setBuildStep("failed");
                setBuildError("Build konnte nicht abgeschlossen werden.");
            }
        }
    };

    setMessages(prev => [...prev, { role: 'assistant', content: `Starting AL App Development using model ${config.model}...` }]);

    let generatedFiles: any[] = [];

    try {
        const createAppBody: any = {
            blueprint: proposal,
            modelId: config.model,
            context: [config.context],
            skills: [config.skills],
            template: config.template,
        };
        if (props.mode === 'extend' && props.targetRepo) {
            createAppBody.mode = 'extend';
            createAppBody.targetRepo = props.targetRepo;
        } else {
            createAppBody.mode = 'new';
        }

        const response = await fetch('/api/al-app-factory/create-app', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(createAppBody)
        });

        if (!response.body) throw new Error("No response body");

        const reader = response.body.getReader();
        const decoder = new TextDecoder();

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value);
            const lines = chunk.split('\n\n');
            
            for (const line of lines) {
                if (line.startsWith('data: ')) {
                    try {
                        const data = JSON.parse(line.substring(6));
                        setTerminalLogs(prev => [...prev, { type: data.type, message: data.message, timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit', second:'2-digit'}) }]);

                        // Task 22: mirror SSE events into AppDeliveryPanel state
                        handleSseEvent(data);

                        if (data.type === 'file') {
                            generatedFiles.push({ path: data.message, content: data.content });
                        }
                        
                        if (data.message && data.message.includes('CI/CD Status:')) {
                            const statusMatch = data.message.match(/Status: (\w+)/);
                            if (statusMatch) {
                                setBuildStatus(statusMatch[1].toLowerCase() as any);
                            }
                        }

                        if (data.type === 'done' && data.repoUrl) {
                            setRepoUrl(data.repoUrl);
                            setMessages(prev => [...prev, { role: 'assistant', content: `Development complete! Repository created: ${data.repoName}` }]);
                            
                            if (generatedFiles.length > 0) {
                                const fullCode = generatedFiles.map(f => `// --- FILE: ${f.path} ---\n${f.content}\n\n`).join('\n');
                                setGeneratedCode(fullCode);
                            }
                        }
                    } catch (e) {
                        console.warn("Failed to parse SSE event:", line, e);
                    }
                }
            }
        }

    } catch (e: any) {
        setTerminalLogs(prev => [...prev, { type: 'error', message: e.message, timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit', second:'2-digit'}) }]);
        setMessages(prev => [...prev, { role: 'assistant', content: `Error during development: ${e.message}` }]);
        setBuildStep("failed");
        setBuildError(e?.message || "Unerwarteter Fehler beim Build.");
    }
  };

  const handleAcceptProposal = () => {
    if (!proposal) return;
    const specMd = ALGenerator.generateSpec(proposal);
    setMessages(prev => [...prev, 
        { role: 'assistant', content: "Great! I've generated the detailed implementation specification based on your acceptance:" },
        { role: 'assistant', content: specMd },
        { role: 'assistant', content: "You can now proceed to the development phase. Click 'Start Coding' in the Proposal Preview to begin." }
    ]);
    scrollToChat();
  };

  const handleRejectProposal = () => {
    setProposal(null);
    setMessages(prev => [...prev, { role: 'assistant', content: "I've closed the proposal." }]);
  };

  const handleCreateRepo = async () => {
    // This is now handled within handleDevelopApp workflow
    handleDevelopApp();
  };

  const handleNewSession = () => {
    clearSession();
    setMessages([{
      role: 'assistant',
      content: "Hello! I'm your Business Central Architect. What kind of solution are we building today?",
      type: 'consultant'
    }]);
    setProposal(null);
    setGeneratedCode("");
    setRepoUrl("");
    setTerminalLogs([]);
    setShowTerminal(false);
    setBuildStatus('idle');
    setIsBuilding(false);
    setBuildStep("generating");
    setBuildLogs([]);
    setDownloadUrl(undefined);
    setBuildError(undefined);
    setHealingAttempt(0);
  };

  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem-2.5rem)] bg-[#020617] text-slate-200 overflow-hidden font-sans selection:bg-cyan-500/30">
      {/* Background Glow */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-600/10 rounded-full blur-[120px]" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-cyan-600/10 rounded-full blur-[120px]" />
      </div>

      <header className="h-16 border-b border-white/5 bg-slate-950/40 backdrop-blur-xl flex items-center justify-between px-6 z-10">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={onBack}
              className="flex items-center gap-2 text-sm text-white/60 hover:text-white mr-2"
            >
              <ArrowLeft className="w-4 h-4" /> Zurück
            </button>
          )}
          <div className="p-2 bg-gradient-to-br from-blue-600 to-cyan-500 rounded-xl shadow-lg shadow-blue-900/40">
            <Zap className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-400">
              AL App Factory
            </h1>
            <p className="text-[10px] uppercase tracking-[0.2em] text-cyan-400/70 font-bold">
                Model: {config.model}
            </p>
          </div>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-slate-900/50 rounded-full border border-white/5">
             <div className={`h-2 w-2 rounded-full ${config.model.includes('claude') ? 'bg-orange-500 shadow-[0_0_8px_rgba(249,115,22,0.5)]' : 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]'}`} />
             <span className="text-xs font-medium text-slate-300">Model: {config.model}</span>
          </div>
          <Button variant="ghost" size="sm" onClick={handleNewSession} className="text-slate-400 hover:text-white hover:bg-white/5 rounded-full px-4">
              <Plus className="h-4 w-4 mr-2" />
              New
          </Button>
          <AgentConfigDialog
            trigger={
                <Button variant="ghost" size="sm" className="text-slate-400 hover:text-white hover:bg-white/5 rounded-full px-4">
                    <Settings className="h-4 w-4 mr-2" />
                    Config
                </Button>
            }
          />
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden relative">
        {/* Chat Side */}
        <div className={`flex flex-col flex-1 transition-all duration-500 ${(proposal || isBuilding) ? 'w-[45%]' : 'w-full'} border-r border-white/5`}>
          <div className="flex-1 overflow-y-auto p-6 space-y-6 scroll-smooth scrollbar-thin" ref={chatScrollRef}>
            {messages.map((message, index) => (
              <div key={index} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'} animate-in fade-in slide-in-from-bottom-2 duration-300`}>
                <div className={`max-w-[85%] flex gap-4 ${message.role === 'user' ? 'flex-row-reverse' : ''}`}>
                  <div className={`shrink-0 h-10 w-10 rounded-2xl flex items-center justify-center shadow-lg transform transition-transform hover:scale-105 duration-200 ${
                    message.role === 'user' 
                      ? 'bg-gradient-to-br from-blue-600 to-indigo-700' 
                      : message.type === 'consultant' 
                        ? 'bg-gradient-to-br from-slate-700 to-slate-900 border border-white/10' 
                        : 'bg-gradient-to-br from-emerald-600 to-cyan-700'
                  }`}>
                    {message.role === 'user' ? <User className="h-5 w-5 text-white" /> : <Bot className="h-5 w-5 text-white" />}
                  </div>
                  <div className={`relative px-5 py-3 rounded-3xl shadow-sm text-sm leading-relaxed ${
                    message.role === 'user' 
                      ? 'bg-blue-600 text-white rounded-tr-none border border-blue-500/50' 
                      : 'bg-slate-900/90 text-slate-200 rounded-tl-none border border-white/10'
                  }`}>
                    {message.content}
                    {message.role === 'assistant' && (
                        <div className="absolute top-0 right-0 p-1 transform translate-x-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity">
                            <Badge variant="secondary" className="text-[8px] uppercase font-bold text-slate-500 bg-slate-950 border-white/5">AI Generated</Badge>
                        </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {isLoading && (
              <div className="flex justify-start animate-pulse">
                <div className="max-w-[85%] flex gap-4">
                  <div className="h-10 w-10 rounded-2xl bg-slate-800 flex items-center justify-center">
                    <Loader2 className="h-5 w-5 text-slate-500 animate-spin" />
                  </div>
                  <div className="px-5 py-3 rounded-3xl bg-slate-900/50 text-slate-500 text-sm italic">
                    Thinking about your requirements...
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="p-6 bg-slate-950/20 backdrop-blur-md border-t border-white/5">
            <form onSubmit={handleSendMessage} className="relative group">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Describe your Business Central requirement..."
                className="w-full bg-slate-900/50 border border-white/10 rounded-2xl px-6 py-4 pr-16 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all placeholder:text-slate-500 text-sm font-medium hover:bg-slate-900/80 hover:border-white/20"
                disabled={isLoading}
              />
              <Button 
                type="submit" 
                disabled={isLoading || !input.trim()}
                className="absolute right-2 top-2 h-12 w-12 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 shadow-xl shadow-blue-900/20 transition-all group-hover:scale-105 active:scale-95"
              >
                <Send className="h-5 w-5 text-white" />
              </Button>
            </form>
          </div>
        </div>

        {/* Right Preview Side */}
        {isBuilding ? (
          <div className="flex-1 bg-slate-950/40 backdrop-blur-md overflow-y-auto scrollbar-thin animate-in slide-in-from-right duration-500">
            <AppDeliveryPanel
              step={buildStep}
              logs={buildLogs}
              healingAttempt={healingAttempt}
              downloadUrl={downloadUrl}
              errorMessage={buildError}
            />
          </div>
        ) : proposal && (
          <div className="flex-1 bg-slate-950/40 backdrop-blur-md p-6 overflow-y-auto scrollbar-thin animate-in slide-in-from-right duration-500">
            <div className="mb-8">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold text-white flex items-center gap-3">
                  <div className="p-2 bg-emerald-500/10 rounded-lg">
                    <BrainCircuit className="h-5 w-5 text-emerald-500" />
                  </div>
                  Architect Blueprint
                </h2>
                {!generatedCode && (
                  <div className="flex gap-2">
                        <Button variant="outline" size="sm" type="button" onClick={handleRejectProposal} className="border-red-500/30 text-red-400 hover:bg-red-500/10">
                          <X className="h-4 w-4 mr-2" />
                          Reject
                        </Button>
                        <Button size="sm" type="button" onClick={handleAcceptProposal} className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-900/20">
                          <CheckCircle className="h-4 w-4 mr-2" />
                          Accept & Generate Spec
                        </Button>
                  </div>
                )}
              </div>
              <ProposalViewer blueprint={proposal} baseBlueprint={baseBlueprint ?? undefined} onUpdate={setProposal} onDevelop={handleDevelopApp} developLabel={mode === "extend" ? "App neu bauen" : "App bauen"} />
            </div>

            {/* Terminal Output */}
            {showTerminal && (!generatedCode || !repoUrl) && (
              <Card className="bg-slate-900/80 backdrop-blur-xl border border-white/10 overflow-hidden shadow-2xl">
                <CardHeader className="border-b border-white/10 bg-slate-950/50 flex flex-row items-center justify-between py-3">
                    <CardTitle className="text-sm font-medium text-slate-300 flex items-center gap-2">
                        <div className="flex gap-1.5 items-center mr-2">
                            <div className="h-2 w-2 rounded-full bg-red-500/50" />
                            <div className="h-2 w-2 rounded-full bg-yellow-500/50" />
                            <div className="h-2 w-2 rounded-full bg-green-500/50" />
                        </div>
                        <Terminal className="h-4 w-4 text-cyan-400" />
                        AI Agent Terminal
                        {buildStatus !== 'idle' && (
                            <span className="ml-2 flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-cyan-500/10 text-[10px] text-cyan-400 animate-pulse border border-cyan-500/20">
                                Build {buildStatus}
                            </span>
                        )}
                    </CardTitle>
                    <Button 
                        variant="ghost" 
                        size="sm" 
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setShowTerminal(false); }} 
                        className="h-6 w-6 p-0 text-slate-500 hover:text-white"
                    >
                        <X className="h-4 w-4" />
                    </Button>
                </CardHeader>
                <CardContent className="p-0">
                    <div 
                        ref={terminalRef}
                        className="h-[350px] overflow-y-auto p-5 font-mono text-[11px] leading-relaxed scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-transparent bg-slate-950/80"
                    >
                        {terminalLogs.map((log, i) => (
                            <div key={i} className={`
                                flex gap-3 mb-1
                                ${log.type === 'error' ? 'text-red-400' : 
                                  log.type === 'success' ? 'text-emerald-400' : 
                                  log.type === 'warning' ? 'text-amber-400' : 
                                  log.type === 'file' ? 'text-cyan-400' : 
                                  'text-slate-400'}
                            `}>
                                <span className="text-slate-700 shrink-0">[{log.timestamp}]</span>
                                <div className="flex-1">
                                    {log.type === 'file' ? (
                                        <div className="flex items-center gap-2">
                                            <span className="text-emerald-500">✔</span>
                                            <span>Created: <span className="underline decoration-cyan-500/30 text-cyan-300">{log.message}</span></span>
                                        </div>
                                    ) : (
                                        <span>{log.message}</span>
                                    )}
                                </div>
                            </div>
                        ))}
                         {terminalLogs.length === 0 && (
                            <div className="flex flex-col items-center justify-center h-full text-slate-600 gap-3">
                                <Loader2 className="h-6 w-6 animate-spin opacity-20" />
                                <span className="text-xs uppercase tracking-widest opacity-30">Awaiting Agent Instructions...</span>
                            </div>
                         )}
                    </div>
                </CardContent>
              </Card>
            )}

            {/* Generated Code Card */}
            {generatedCode && (
              <Card className="bg-slate-900/60 backdrop-blur-xl border border-white/10 animate-in fade-in slide-in-from-right-10 duration-500 shadow-2xl overflow-hidden mt-6">
                <CardHeader className="border-b border-white/10 flex flex-row items-center justify-between py-3 px-4 bg-slate-950/30">
                  <CardTitle className="text-sm font-medium text-white flex items-center gap-2">
                    <div className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" />
                    Source Code Draft
                  </CardTitle>
                  <div className="flex gap-2">
                       <Button 
                          variant="ghost" 
                          size="sm" 
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setGeneratedCode(""); }} 
                          className="h-7 w-7 p-0 text-slate-500 hover:text-white"
                       >
                          <X className="h-4 w-4" />
                      </Button>
                  </div>
                </CardHeader>
                <CardContent className="p-0 border-b border-white/5">
                  <div className="bg-[#0f1117] p-5 overflow-x-auto max-h-[500px] scrollbar-thin font-mono text-[12px] leading-6 text-slate-300 selection:bg-cyan-500/30">
                    <pre>{generatedCode}</pre>
                  </div>
                </CardContent>
                <div className="p-4 flex justify-between items-center bg-slate-950/50 backdrop-blur-md">
                     <div className="flex items-center gap-2">
                          {repoUrl && (
                              <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/10 text-[10px] text-emerald-400 border border-emerald-500/20">
                                  <div className="h-1 w-1 rounded-full bg-emerald-400" /> Distributed to Cloud
                              </div>
                          )}
                     </div>
                     <div className="flex gap-3">
                          {!repoUrl ? (
                              <Button 
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); handleCreateRepo(); }} 
                                  disabled={isCreatingRepo} 
                                  className="h-9 px-4 bg-white text-black hover:bg-gray-200"
                              >
                              {isCreatingRepo ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Github className="h-4 w-4 mr-2" />}
                              Commit & Push
                              </Button>
                          ) : (
                              <Button 
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); window.open(repoUrl, '_blank'); }} 
                                  className="h-9 px-4 bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-500/50 shadow-lg shadow-emerald-600/20"
                              >
                              <Github className="h-4 w-4 mr-2" />
                              Open in GitHub
                              </Button>
                          )}
                     </div>
                </div>
              </Card>
            )}

            {/* Build Status Card */}
            {repoUrl && (
              <Card className="bg-slate-900/60 backdrop-blur-xl border border-white/10 animate-in fade-in slide-in-from-right-10 duration-700 mt-6 shadow-2xl">
                <CardHeader className="border-b border-white/10 py-3 px-4">
                  <CardTitle className="text-sm font-medium text-white flex items-center gap-2">
                    <div className={`h-2 w-2 rounded-full ${buildStatus === 'completed' ? 'bg-emerald-500' : 'bg-blue-500 animate-pulse'}`} />
                    CI/CD Environment Status
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4">
                  <div className="flex flex-col gap-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-400 capitalize tracking-wider">Pipeline Node</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-widest ${buildStatus === 'completed' ? 'bg-emerald-400/10 text-emerald-400 border border-emerald-400/20' :
                        buildStatus === 'failure' ? 'bg-red-400/10 text-red-400 border border-red-400/20' :
                          'bg-blue-400/10 text-blue-400 border border-blue-400/20 font-pulse'
                        }`}>
                        {buildStatus || 'monitoring'}
                      </span>
                    </div>

                    <div className="space-y-2">
                      <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                        <div className={`h-full bg-cyan-500 transition-all duration-1000 ${buildStatus === 'completed' ? 'w-full' :
                          buildStatus === 'in_progress' ? 'w-[60%] animate-pulse' :
                            'w-[10%]'
                          }`} />
                      </div>
                      <p className="text-xs text-gray-500 text-right">
                        {buildStatus === 'queued' && "Queued..."}
                        {buildStatus === 'in_progress' && "Building..."}
                        {buildStatus === 'completed' && "Ready"}
                      </p>
                    </div>

                    <div className="flex flex-col gap-2 pt-2">
                      {downloadUrl && (
                        <Button onClick={() => window.open(downloadUrl, '_blank')} className="w-full bg-cyan-500 hover:bg-cyan-600 text-white shadow-lg shadow-cyan-500/20">
                          <ArrowRight className="h-4 w-4 mr-2" />
                          Download App Check
                        </Button>
                      ) || null}
                      {buildStatus === 'failure' && (
                        <Button onClick={() => window.open(repoUrl + '/actions', '_blank')} variant="ghost" className="w-full text-red-400 hover:text-red-300 hover:bg-red-500/10">
                          View Logs
                        </Button>
                      ) || null}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>


    </div>
  );
}
