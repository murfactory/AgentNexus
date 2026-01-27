"use client";

import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Loader2, Github, CheckCircle, AlertCircle, Copy, Terminal, Send, Bot, User, ArrowRight, Layers, Settings, X, Edit2 } from "lucide-react";
import type { ALObject, InteractionState } from "@/types";
import { ProposalViewer, ProposalBlueprint } from "@/components/proposal-viewer";
import { BlueprintEditor } from "@/components/blueprint-editor";
import { ALGenerator } from "@/lib/al-generator";
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useAgentConfig } from "@/lib/context/agent-config-context";
import { AgentConfigDialog } from "@/components/agent-config-dialog";

interface ChatInterfaceProps {
  selectedModel: string;
  interactionState: InteractionState;
  setInteractionState: (state: InteractionState) => void;
  blueprintObjects: ALObject[];
  setBlueprintObjects: (objects: ALObject[]) => void;
  variant?: 'default' | 'fullscreen';
  projectTitle?: string;
  setProjectTitle?: (title: string) => void;
}

type Mode = 'consultant' | 'proposal' | 'code';
type Message = { role: 'user' | 'assistant'; content: string };

export function ChatInterface({
  selectedModel,
  interactionState,
  setInteractionState,
  blueprintObjects,
  setBlueprintObjects,
  variant = 'default',
  projectTitle,
  setProjectTitle
}: ChatInterfaceProps) {
  const { config } = useAgentConfig();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [currentMode, setCurrentMode] = useState<Mode>('consultant');
  const [proposal, setProposal] = useState<ProposalBlueprint | null>(null);
  const [generatedCode, setGeneratedCode] = useState("");
  const [repoUrl, setRepoUrl] = useState("");
  const [isCreatingRepo, setIsCreatingRepo] = useState(false);
  const [isDeploying, setIsDeploying] = useState(false); // Alias for repo creation visual state if needed

  const [terminalLogs, setTerminalLogs] = useState<{type: string, message: string}[]>([]);
  const [showTerminal, setShowTerminal] = useState(false);

  const [copied, setCopied] = useState(false);
  const [showBlueprintEditor, setShowBlueprintEditor] = useState(false);

  // Build Status State
  const [buildStatus, setBuildStatus] = useState<'idle' | 'queued' | 'in_progress' | 'completed' | 'failure'>('idle');
  const [downloadUrl, setDownloadUrl] = useState("");
  const pollingRef = useRef<NodeJS.Timeout | null>(null);


  const messagesEndRef = useRef<HTMLDivElement>(null);
  const proposalRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (showTerminal && terminalRef.current) {
        terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [terminalLogs, showTerminal]);

  useEffect(() => {
    // Scroll to bottom on new messages unless viewing proposal
    if (!proposal) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, proposal]);

  const scrollToProposal = () => {
    if (proposalRef.current) {
      proposalRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const scrollToChat = () => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  };

  // Clean up polling on unmount
  useEffect(() => {
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    }
  }, []);

  // Poll for build status when repoUrl is set
  useEffect(() => {
    if (repoUrl && buildStatus !== 'completed' && buildStatus !== 'failure') {
      // Start polling
      const poll = async () => {
        try {
          const token = localStorage.getItem("github_token");
          const baseUrl = localStorage.getItem("github_base_url");

          const headers: HeadersInit = { 'Content-Type': 'application/json' };
          if (token) headers['x-github-token'] = token;
          if (baseUrl) headers['x-github-base-url'] = baseUrl;

          const res = await fetch('/api/github/check-build', {
            method: 'POST',
            headers: headers,
            body: JSON.stringify({ repoUrl })
          });
          const data = await res.json();
          if (data.success) {
            setBuildStatus(data.status);
            if (data.status === 'completed' && data.artifactUrl) {
              setDownloadUrl(data.artifactUrl);
              // Stop polling
              if (pollingRef.current) clearInterval(pollingRef.current);
            }
          }
        } catch (e) {
          console.error("Polling error", e);
        }
      };

      // Poll every 5 seconds
      pollingRef.current = setInterval(poll, 5000);

      // Initial check
      poll();
    }
  }, [repoUrl]);

  const [loadingMessage, setLoadingMessage] = useState("Processing...");

  useEffect(() => {
    if (!isLoading) return;

    const messages = isLoading
      ? ["AI is cooking...", "Structuring your ideas...", "Connecting the dots...", "Brewing some logic...", "Asking the rubber duck..."]
      : ["Forging AL Tables...", "Polishing Pages...", "Compiling genius...", "Finalizing the Blueprint...", "Adding magic dust..."];

    let i = 0;
    setLoadingMessage(messages[0]);

    const interval = setInterval(() => {
      i = (i + 1) % messages.length;
      setLoadingMessage(messages[i]);
    }, 2000); // Change message every 2s

    return () => clearInterval(interval);
  }, [isLoading]);

  // Auto-resize textarea
  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      // Reset height to auto to correctly calculate scrollHeight for shrinking
      textarea.style.height = 'auto';
      // Set new height based on content, capped at 200px
      textarea.style.height = `${Math.min(textarea.scrollHeight, 200)}px`;
    }
  }, [input]);


  const handleSendMessage = async () => {
    if (!input.trim() || isLoading) return;

    const newMessages: Message[] = [...messages, { role: 'user', content: input }];
    setMessages(newMessages);
    setInput(""); // This triggers the useEffect above to reset height!
    setIsLoading(true);

    try {
      // Need headers here? Usually generate API doesn't talk to GitHub, but if it did...
      // For now generate is just LLM.

      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: newMessages,
          mode: currentMode,
          model: selectedModel,
          blueprint: proposal // Send blueprint if available, mostly for code generation
        }),
      });

      const data = await response.json();

      if (data.success) {
        if (data.data) {
          if (currentMode === 'proposal') {
            try {
              const proposalData = JSON.parse(data.data);
              setProposal(proposalData);
              setShowBlueprintEditor(true); // Auto-open editor
              setMessages(prev => [...prev.slice(0, -1), {
                role: 'assistant',
                content: "I've created a technical proposal based on our discussion. I've opened the Blueprint Editor for you to review and refine it."
              }]);

              // Also update project title if available
              if (proposalData.title && setProjectTitle) {
                setProjectTitle(proposalData.title);
              }
            } catch (e) {
              console.error("Failed to parse proposal JSON", e);
              setMessages(prev => [...prev.slice(0, -1), { role: 'assistant', content: "I generated the proposal, but there was an error displaying it. Please try again." }]);
            }
          } else if (currentMode === 'code') {
            setGeneratedCode(data.data);
            setInteractionState('blueprint'); // Update global state
            setMessages([...newMessages, { role: 'assistant', content: "I have generated the AL code. You can verify it below and deploy to GitHub." }]);
          } else {
            // Consultant mode
            const aiResponse = data.data;
            setMessages([...newMessages, { role: 'assistant', content: aiResponse }]);

            // Check if AI signals readiness for proposal
            if (aiResponse.includes('[PROPOSAL_READY]')) {
              // Automatically switch to proposal mode logic could trigger here or user manually clicks
              // For now, let's keep it manual or add a button to "Create Proposal"
            }
          }
        } else {
          setMessages([...newMessages, { role: 'assistant', content: `Error: No data returned from AI.` }]);
        }
      } else {
        setMessages([...newMessages, { role: 'assistant', content: `Error: ${data.error}` }]);
      }
    } catch (error) {
      setMessages([...newMessages, { role: 'assistant', content: "An error occurred while communicating with the AI." }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleGenerateProposal = async () => {
    // Switch mode and trigger generation immediately
    setCurrentMode('proposal');
    setIsLoading(true);

    const prompt = "Please generate the technical proposal now.";
    const newMessages: Message[] = [...messages, { role: 'user', content: prompt }];
    setMessages(newMessages);

    // Call API with 'proposal' mode
    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: newMessages,
          mode: 'proposal',
          model: selectedModel
        }),
      });
      const data = await response.json();
      if (data.success) {
        try {
          console.log("Raw Proposal Data:", data.data); // Debug logging
          const parsedProposal = JSON.parse(data.data);
          setProposal(parsedProposal);
          setShowBlueprintEditor(true); // Auto-open editor

          // Auto-name project if currently untitled
          if (projectTitle === "Untitled App" && parsedProposal.title && setProjectTitle) {
            setProjectTitle(parsedProposal.title);
          }

          setMessages(prev => [...prev, { role: 'assistant', content: "Here is the technical proposal." }]);
        } catch (parseError) {
          console.error("Failed to parse proposal JSON:", data.data, parseError);
          setMessages(prev => [...prev, { role: 'assistant', content: "I generated a proposal, but it seems to have some formatting issues. Please try again." }]);
        }
      } else {
        console.error("API returned error:", data.error);
        setMessages(prev => [...prev, { role: 'assistant', content: `Error: ${data.error || "Failed to generate proposal."}` }]);
      }
    } catch (e) {
      console.error("Network or parsing error:", e);
      setMessages(prev => [...prev, { role: 'assistant', content: "A network error occurred while generating the proposal." }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleApproveAndGenerateCode = async () => {
    scrollToChat();
    setCurrentMode('code');
    setIsLoading(true);

    // We send the proposal as "blueprint" context
    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: messages, // History
          mode: 'code',
          model: selectedModel,
          blueprint: proposal
        }),
      });
      const data = await response.json();
      if (data.success) {
        setGeneratedCode(data.data);
        setMessages(prev => [...prev, { role: 'assistant', content: "Code generated successfully." }]);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };


  const handleDevelopApp = async () => {
    setShowBlueprintEditor(false);
    scrollToChat();
    setTerminalLogs([]);
    setShowTerminal(true);
    setRepoUrl("");
    setBuildStatus('idle');

    setMessages(prev => [...prev, { role: 'assistant', content: `Starting AL App Development using model ${config.model}...` }]);

    try {
        const response = await fetch('/api/factory/create-app', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                blueprint: proposal,
                modelId: config.model,
                context: [config.context], // Ensure array
                skills: [config.skills], // Ensure array
                template: config.template
            })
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
                        setTerminalLogs(prev => [...prev, { type: data.type, message: data.message }]);
                        
                        if (data.type === 'done' && data.repoUrl) {
                            setRepoUrl(data.repoUrl);
                            setMessages(prev => [...prev, { role: 'assistant', content: `Development complete! Repository created: ${data.repoName}` }]);
                        }
                    } catch (e) {
                         // ignore parse error for partial lines
                    }
                }
            }
        }

    } catch (e: any) {
        setTerminalLogs(prev => [...prev, { type: 'error', message: e.message }]);
        setMessages(prev => [...prev, { role: 'assistant', content: `Error during development: ${e.message}` }]);
    }
  };

  const handleAcceptProposal = () => {
    if (!proposal) return;
    
    // 1. Generate Markdown Spec
    const specMd = ALGenerator.generateSpec(proposal);
    
    // 2. Add to chat history
    setMessages(prev => [...prev, 
        { role: 'assistant', content: "Great! I've generated the detailed implementation specification based on your acceptance:" },
        { role: 'assistant', content: specMd },
        { role: 'assistant', content: "You can now proceed to the development phase. Click 'Start Coding' in the Proposal Preview to begin." }
    ]);
    
    // 3. Optional: Trigger a specific state if needed
    scrollToChat();
  };

  const handleRejectProposal = () => {
    setProposal(null);
    setMessages(prev => [...prev, { role: 'assistant', content: "I've closed the proposal. Let me know if you'd like to adjust the requirements or start over." }]);
  };

  const handleCreateRepo = async () => {
    if (!generatedCode) return;
    setIsCreatingRepo(true);
    try {
      const token = localStorage.getItem("github_token");
      const baseUrl = localStorage.getItem("github_base_url");

      const headers: HeadersInit = { 'Content-Type': 'application/json' };
      if (token) headers['x-github-token'] = token;
      if (baseUrl) headers['x-github-base-url'] = baseUrl;

      const response = await fetch('/api/github/create-repo', {
        method: 'POST',
        headers: headers,
        body: JSON.stringify({
          code: generatedCode,
          description: proposal?.title || "AL Extension",
        }),
      });
      const data = await response.json();
      if (data.success) {
        setRepoUrl(data.url);
      } else {
        alert("Failed: " + data.error);
      }
    } catch (e) {
      alert("Error creating repo");
    } finally {
      setIsCreatingRepo(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  // Styles based on variant
  const containerClasses = variant === 'fullscreen'
    ? "flex flex-row h-full w-full overflow-hidden" // Split view wrapper
    : "flex flex-col gap-6 max-w-5xl mx-auto w-full relative";

  const leftPanelClasses = variant === 'fullscreen'
    ? "flex-1 flex flex-col h-full relative min-w-0" // Chat column (Flexible, ~40%)
    : "flex-1 flex flex-col";

  const rightPanelClasses = "w-[60%] min-w-[600px] border-l border-white/10 bg-slate-900/30 p-8 space-y-6 hide-scrollbar glass-panel flex flex-col overflow-hidden relative"; // Artifact column (Fixed 60%, Flex Col, Standard Top Anchor)

  const messageAreaClasses = variant === 'fullscreen'
    ? "flex-1 overflow-y-auto p-6 pb-40 scrollbar-thin"
    : "flex-1 min-h-[400px] max-h-[600px] overflow-y-auto space-y-4 p-4 rounded-2xl bg-slate-900/30 border border-white/10 scrollbar-thin";

  const contentWrapperClasses = variant === 'fullscreen'
    ? "w-full max-w-none px-12 mr-6 space-y-8" // Fluid width, padding, and increased vertical spacing
    : "space-y-4";

  return (
    <div className={containerClasses}>
      {/* LEFT PANEL: Chat & Input */}
      <div className={leftPanelClasses}>

        {/* Messages */}
        <div className={messageAreaClasses}>
          <div className={contentWrapperClasses}>
            {messages.length === 0 && (
              <div className="flex flex-col items-center justify-center min-h-[50vh] text-center text-gray-400 space-y-4 mx-auto">
                <div className="bg-cyan-500/10 p-4 rounded-2xl border border-cyan-500/20 mb-4">
                  <Bot className="h-12 w-12 text-cyan-400" />
                </div>
                <h2 className="text-3xl font-semibold text-white">RSM BC App Factory</h2>
                <p className="text-xl max-w-lg leading-relaxed">Describe what you want to build, and I will help you design the perfect AL solution.</p>
                <div className="pt-4">
                    <AgentConfigDialog 
                        trigger={
                            <Button variant="outline" className="border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/10 gap-2">
                                <Settings className="w-4 h-4" /> Configure Agent (Model & Skills)
                            </Button>
                        } 
                    />
                </div>
              </div>
            )}

            {messages.map((msg, idx) => (
              <div key={idx} className={`flex gap-4 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {msg.role === 'assistant' && (
                  <div className="w-10 h-10 rounded-xl bg-cyan-500/10 flex items-center justify-center flex-shrink-0 border border-cyan-500/20 mt-1">
                    <Bot className="h-6 w-6 text-cyan-400" />
                  </div>
                )}
                <div className={`p-6 rounded-3xl max-w-[85%] shadow-sm ${msg.role === 'user'
                  ? 'bg-blue-600 text-white rounded-tr-sm text-lg shadow-blue-900/20'
                  : 'bg-slate-800/50 text-gray-100 text-lg border border-white/5 shadow-black/20'
                  }`}>
                  {msg.role === 'user' ? (
                    <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>
                  ) : (
                    <div className="prose prose-invert prose-lg max-w-none leading-relaxed">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {msg.content}
                      </ReactMarkdown>
                      {msg.role === 'assistant' && msg.content.includes("technical proposal") && proposal && (
                        <div className="mt-4">
                          <Button onClick={scrollToProposal} variant="outline" size="sm" className="gap-2 border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/10 hover:text-cyan-300">
                            <ArrowRight className="h-4 w-4" /> View Proposal
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
                {msg.role === 'user' && (
                  <div className="w-10 h-10 rounded-xl bg-blue-500/10 flex items-center justify-center flex-shrink-0 border border-blue-500/20 mt-1">
                    <User className="h-5 w-5 text-blue-400" />
                  </div>
                )}
              </div>
            ))}

            {isLoading && (
              <div className="flex gap-4 justify-start animate-in fade-in slide-in-from-bottom-2 duration-500">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/10 flex items-center justify-center flex-shrink-0 border border-cyan-500/20">
                  <Bot className="h-6 w-6 text-cyan-400" />
                </div>
                <div className="bg-slate-800/50 text-cyan-100/80 text-lg border border-cyan-500/20 shadow-black/20 p-6 rounded-3xl rounded-tl-sm flex items-center gap-3">
                  <Loader2 className="h-5 w-5 animate-spin text-cyan-400" />
                  <span className="animate-pulse">{loadingMessage}</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Floating Input Area (Inside Left Panel) */}
        {!generatedCode && (
          <div className={variant === 'fullscreen'
            ? "absolute bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-[#0B1120] via-[#0B1120] via-90% to-transparent z-20"
            : "sticky bottom-4 z-10 bg-slate-950/80 backdrop-blur-md p-2 rounded-xl border border-white/10"
          }>
            <div className={`${variant === 'fullscreen' ? "w-full max-w-none px-12 mr-6" : ""}`}>
              {/* Full Screen Blueprint Editor Overlay */}
              {showBlueprintEditor && proposal && (
                <BlueprintEditor
                  blueprint={proposal}
                  onUpdate={(updated) => setProposal(updated)}
                  onClose={() => setShowBlueprintEditor(false)}
                  onApprove={() => {
                    setShowBlueprintEditor(false);
                    setCurrentMode('code');
                    setMessages(prev => [...prev, { role: 'user', content: "The proposal looks good. Please generate the AL code." }]);
                    setTimeout(scrollToChat, 500);
                  }}
                  model={selectedModel}
                  onDevelop={handleDevelopApp}
                />
              )}

              {/* Existing Proposal Overlay (Hidden if Editor is open, or used as fallback) */}
              {!showBlueprintEditor && (
                <div className={`fixed inset-y-0 right-0 w-1/2 bg-slate-900 border-l border-white/10 transform transition-transform duration-300 ease-in-out z-30 ${proposal ? 'translate-x-0' : 'translate-x-full'}`}></div>
              )}
              <div className={variant === 'fullscreen' ? "relative bg-slate-900 border border-white/10 rounded-2xl shadow-2xl overflow-hidden focus-within:border-cyan-500/50 transition-colors" : "flex gap-2 items-end"}>
                {variant === 'fullscreen' ? (
                  <div className="flex flex-col">
                    <Textarea
                      ref={textareaRef}
                      value={input}
                      onChange={e => setInput(e.target.value)}
                      placeholder="Type your requirements..."
                      onKeyDown={handleKeyDown}
                      rows={1}
                      className="bg-transparent border-0 focus-visible:ring-0 text-white min-h-[60px] max-h-[250px] resize-none py-5 px-6 pr-16 scrollbar-thin overflow-y-auto !text-xl md:!text-xl placeholder:!text-xl placeholder:text-slate-500"
                    />
                    <div className="absolute bottom-3 right-3">
                      <Button onClick={handleSendMessage} disabled={isLoading || !input.trim()} size="icon" className="h-10 w-10 bg-cyan-500 hover:bg-cyan-600 text-white rounded-xl transition-all shadow-lg hover:shadow-cyan-500/20 disabled:opacity-50 disabled:cursor-not-allowed">
                        <Send className="h-5 w-5" />
                      </Button>
                    </div>
                  </div>
                ) : (
                  /* Default variant input (unchanged logic for compatibility) */
                  <>
                    <Textarea
                      ref={textareaRef}
                      value={input}
                      onChange={e => setInput(e.target.value)}
                      placeholder="Type your requirements..."
                      onKeyDown={handleKeyDown}
                      rows={1}
                      className="bg-transparent border-0 focus-visible:ring-0 text-white min-h-[40px] max-h-[200px] resize-none py-3 overflow-y-auto scrollbar-thin"
                    />
                    <Button onClick={handleSendMessage} disabled={isLoading || !input.trim()} size="icon" className="bg-cyan-500 hover:bg-cyan-600 text-white mb-1">
                      <Send className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* RIGHT PANEL: Artifacts (Proposals, Code, Status) */}
      {variant === 'fullscreen' && (proposal || generatedCode || repoUrl || (!proposal && messages.length > 2 && currentMode === 'consultant')) && (
        <div className={rightPanelClasses}>
          {/* Action Buttons (Readiness State) */}
          {!proposal && messages.length > 2 && currentMode === 'consultant' && !generatedCode && (
            <div className="h-full flex flex-col items-center justify-center p-8 animate-in fade-in zoom-in-95 duration-500">
              <Card className="bg-gradient-to-br from-purple-900/40 to-indigo-900/40 border-purple-500/30 w-full max-w-md shadow-2xl shadow-purple-900/20 backdrop-blur-xl">
                <CardContent className="p-8 flex flex-col items-center text-center gap-6">
                  {isLoading ? (
                    <>
                      <div className="w-20 h-20 bg-purple-500/10 rounded-full flex items-center justify-center border border-purple-500/20 relative">
                        <Loader2 className="h-10 w-10 text-purple-400 animate-spin" />
                      </div>
                      <div>
                        <h3 className="text-2xl font-semibold text-white mb-2">Architecting...</h3>
                        <p className="text-gray-300 text-lg">Designing your solution blueprint.</p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="w-20 h-20 bg-purple-500/10 rounded-full flex items-center justify-center border border-purple-500/20 relative">
                        <Layers className="h-10 w-10 text-purple-400" />
                        <div className="absolute inset-0 rounded-full animate-ping bg-purple-500/5" />
                      </div>
                      <div>
                        <h3 className="text-2xl font-semibold text-white mb-2">Ready to Design</h3>
                        <p className="text-gray-300 text-lg">I've gathered enough context to propose a solution architecture for you.</p>
                      </div>
                      <Button onClick={handleGenerateProposal} size="lg" className="w-full bg-gradient-to-r from-purple-500 to-indigo-600 hover:from-purple-400 hover:to-indigo-500 text-white shadow-lg shadow-purple-500/25 h-12 text-lg font-medium transition-all transform hover:scale-[1.02]">
                        Create Blueprint
                      </Button>
                    </>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* Proposal Viewer */}
          {proposal && !showBlueprintEditor && !showTerminal && (
            <div ref={proposalRef} className="space-y-4 animate-in fade-in slide-in-from-right-10 duration-500">
              <div className="flex items-center justify-between sticky top-0 bg-[#0B1120]/95 backdrop-blur z-10 py-4 border-b border-white/10 mb-2 -mx-2 px-2">
                <h2 className="text-xl font-semibold text-white flex items-center gap-2">
                  <Layers className="w-5 h-5 text-purple-400" />
                  Blueprint
                </h2>
                {!generatedCode && (
                  <div className="flex gap-2">
                        <Button variant="outline" size="sm" onClick={handleRejectProposal} className="border-red-500/30 text-red-400 hover:bg-red-500/10">
                          <X className="h-4 w-4 mr-2" />
                          Reject
                        </Button>
                        <Button size="sm" onClick={handleAcceptProposal} className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-900/20">
                          <CheckCircle className="h-4 w-4 mr-2" />
                          Accept & Generate Spec
                        </Button>
                  </div>
                )}
              </div>
              <ProposalViewer blueprint={proposal} onUpdate={setProposal} onDevelop={handleDevelopApp} />
            </div>
          )}

          {/* Terminal Output */}
          {showTerminal && (
            <Card className="bg-slate-950 border border-slate-800 animate-in fade-in slide-in-from-right-10 duration-500 shadow-2xl">
                <CardHeader className="bg-slate-900/50 border-b border-white/5 py-3 flex flex-row items-center justify-between">
                    <CardTitle className="text-white text-sm font-mono flex items-center gap-2">
                        <Terminal className="h-4 w-4 text-green-400" />
                        Ai_Dev_Agent.exe
                    </CardTitle>
                    <Button variant="ghost" size="sm" onClick={() => setShowTerminal(false)} className="h-6 w-6 p-0 text-slate-500 hover:text-white">
                        <X className="h-4 w-4" />
                    </Button>
                </CardHeader>
                <CardContent className="p-0">
                    <div 
                        ref={terminalRef}
                        className="h-[300px] overflow-y-auto p-4 font-mono text-xs space-y-1 scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-transparent"
                    >
                        {terminalLogs.map((log, i) => (
                            <div key={i} className={`
                                ${log.type === 'error' ? 'text-red-400' : 
                                  log.type === 'success' ? 'text-green-400' : 
                                  log.type === 'warning' ? 'text-yellow-400' : 
                                  log.type === 'file' ? 'text-cyan-400 pl-4' : 
                                  'text-slate-300'}
                            `}>
                                <span className="text-slate-600 mr-2">[{new Date().toLocaleTimeString()}]</span>
                                {log.type === 'file' && '> '}
                                {log.message}
                            </div>
                        ))}
                         {terminalLogs.length === 0 && <span className="text-slate-600 animate-pulse">Initializing...</span>}
                    </div>
                </CardContent>
            </Card>
          )}

          {/* Generated Code & Repo Creation */}
          {generatedCode && (
            <Card className="bg-slate-900/50 backdrop-blur-xl border border-white/10 animate-in fade-in slide-in-from-right-10 duration-500">
              <CardHeader className="border-b border-white/10 flex flex-row items-center justify-between">
                <CardTitle className="text-white flex items-center gap-2">
                  <Terminal className="h-5 w-5 text-green-400" />
                  Generated AL Code
                </CardTitle>
                <Button variant="ghost" size="sm" onClick={() => { setShowTerminal(false); setGeneratedCode(""); }} className="h-8 w-8 text-gray-400 hover:text-white">
                    <X className="h-4 w-4" />
                </Button>
              </CardHeader>
              <CardContent className="p-0">
                <div className="bg-slate-950 p-4 overflow-x-auto max-h-[600px] scrollbar-thin">
                  <pre className="text-sm text-gray-300 font-mono">{generatedCode}</pre>
                </div>
                <div className="p-4 border-t border-white/10 flex justify-end gap-3 flex-wrap">
                  {!repoUrl ? (
                    <Button onClick={handleCreateRepo} disabled={isCreatingRepo} className="w-full sm:w-auto bg-white text-black hover:bg-gray-200">
                      {isCreatingRepo ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Github className="h-4 w-4 mr-2" />}
                      Create Repo
                    </Button>
                  ) : (
                    <Button onClick={() => window.open(repoUrl, '_blank')} className="w-full sm:w-auto bg-green-600 hover:bg-green-700 text-white">
                      <Github className="h-4 w-4 mr-2" />
                      Open in GitHub
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Build Status Card */}
          {repoUrl && (
            <Card className="bg-slate-900/50 backdrop-blur-xl border border-white/10 animate-in fade-in slide-in-from-right-10 duration-700">
              <CardHeader className="border-b border-white/10">
                <CardTitle className="text-white flex items-center gap-2">
                  <Loader2 className={`h-5 w-5 ${buildStatus === 'in_progress' || buildStatus === 'queued' ? 'animate-spin text-blue-400' : 'text-gray-400'}`} />
                  CI/CD Pipeline
                </CardTitle>
              </CardHeader>
              <CardContent className="p-6">
                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <span className="text-gray-400">Status</span>
                    <span className={`px-2 py-1 rounded-full text-xs font-medium uppercase tracking-wider ${buildStatus === 'completed' ? 'bg-green-500/20 text-green-400' :
                      buildStatus === 'failure' ? 'bg-red-500/20 text-red-400' :
                        'bg-blue-500/20 text-blue-400'
                      }`}>
                      {buildStatus.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {/* Mock Progress - could be real */}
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
                    )}
                    {buildStatus === 'failure' && (
                      <Button onClick={() => window.open(repoUrl + '/actions', '_blank')} variant="ghost" className="w-full text-red-400 hover:text-red-300 hover:bg-red-500/10">
                        View Logs
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
