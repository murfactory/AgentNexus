"use client";

import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Loader2, Github, CheckCircle, AlertCircle, Copy, Terminal, Send, Bot, User, ArrowRight, Layers, Settings } from "lucide-react";
import type { ALObject, InteractionState } from "@/types";
import { ProposalViewer, ProposalBlueprint } from "@/components/proposal-viewer";

interface ChatInterfaceProps {
  selectedModel: string;
  interactionState: InteractionState;
  setInteractionState: (state: InteractionState) => void;
  blueprintObjects: ALObject[];
  setBlueprintObjects: (objects: ALObject[]) => void;
}

type Mode = 'consultant' | 'proposal' | 'code';
type Message = { role: 'user' | 'assistant'; content: string };

export function ChatInterface({
  selectedModel,
  interactionState,
  setInteractionState,
  blueprintObjects,
  setBlueprintObjects
}: ChatInterfaceProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [currentMode, setCurrentMode] = useState<Mode>('consultant');
  const [proposal, setProposal] = useState<ProposalBlueprint | null>(null);
  const [generatedCode, setGeneratedCode] = useState("");
  const [repoUrl, setRepoUrl] = useState("");
  const [isCreatingRepo, setIsCreatingRepo] = useState(false);
  const [copied, setCopied] = useState(false);

  // Build Status State
  const [buildStatus, setBuildStatus] = useState<'idle' | 'queued' | 'in_progress' | 'completed' | 'failure'>('idle');
  const [downloadUrl, setDownloadUrl] = useState("");
  const pollingRef = useRef<NodeJS.Timeout | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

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

  const handleSendMessage = async () => {
    if (!input.trim() || isLoading) return;

    const newMessages: Message[] = [...messages, { role: 'user', content: input }];
    setMessages(newMessages);
    setInput("");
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
        if (currentMode === 'proposal') {
          // Parse JSON proposal
          try {
            const parsedProposal = JSON.parse(data.data);
            setProposal(parsedProposal);
            // Add a system message indicating proposal is ready
            setMessages([...newMessages, { role: 'assistant', content: "I've created a technical proposal based on our discussion. Please review it above." }]);
          } catch (e) {
            console.error("Failed to parse proposal JSON", e);
            setMessages([...newMessages, { role: 'assistant', content: "Error creating proposal. The AI returned invalid JSON." }]);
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
        const parsedProposal = JSON.parse(data.data);
        setProposal(parsedProposal);
        setMessages(prev => [...prev, { role: 'assistant', content: "Here is the technical proposal." }]);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleApproveAndGenerateCode = async () => {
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

  return (
    <div className="flex flex-col gap-6 max-w-5xl mx-auto w-full relative">
      {/* Messages Area */}
      <div className="flex-1 min-h-[400px] max-h-[600px] overflow-y-auto space-y-4 p-4 rounded-2xl bg-slate-900/30 border border-white/10">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center text-gray-400 space-y-3">
            <Bot className="h-12 w-12 text-cyan-400/50" />
            <p>Hello! I am your Business Central Architect.</p>
            <p className="text-sm">Describe what you want to build, and I will help you design it.</p>
          </div>
        )}

        {messages.map((msg, idx) => (
          <div key={idx} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {msg.role === 'assistant' && (
              <div className="w-8 h-8 rounded-full bg-cyan-500/10 flex items-center justify-center flex-shrink-0 border border-cyan-500/20">
                <Bot className="h-4 w-4 text-cyan-400" />
              </div>
            )}
            <div className={`p-4 rounded-2xl max-w-[80%] ${msg.role === 'user'
              ? 'bg-blue-600 text-white rounded-tr-none'
              : 'bg-slate-800 text-gray-200 rounded-tl-none border border-white/5'
              }`}>
              {msg.content}
            </div>
            {msg.role === 'user' && (
              <div className="w-8 h-8 rounded-full bg-blue-500/10 flex items-center justify-center flex-shrink-0 border border-blue-500/20">
                <User className="h-4 w-4 text-blue-400" />
              </div>
            )}
          </div>
        ))}
        {isLoading && (
          <div className="flex gap-3 justify-start">
            <div className="w-8 h-8 rounded-full bg-cyan-500/10 flex items-center justify-center flex-shrink-0 border border-cyan-500/20">
              <Loader2 className="h-4 w-4 text-cyan-400 animate-spin" />
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area (Only if no code generated yet) */}
      {!generatedCode && (
        <div className="sticky bottom-4 z-10 bg-slate-950/80 backdrop-blur-md p-2 rounded-xl border border-white/10">
          <div className="flex gap-2">
            <Input
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="Type your requirements..."
              onKeyDown={e => e.key === 'Enter' && handleSendMessage()}
              className="bg-transparent border-0 focus-visible:ring-0 text-white"
            />
            <Button onClick={handleSendMessage} disabled={isLoading || !input.trim()} size="icon" className="bg-cyan-500 hover:bg-cyan-600 text-white">
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Action Buttons (Transition States) */}
      {!proposal && messages.length > 2 && currentMode === 'consultant' && !isLoading && (
        <div className="flex justify-center">
          <Button onClick={handleGenerateProposal} className="bg-gradient-to-r from-purple-500 to-indigo-600 text-white shadow-lg shadow-purple-500/20">
            <Layers className="h-4 w-4 mr-2" />
            Create Proposal
          </Button>
        </div>
      )}

      {/* Proposal Viewer */}
      {proposal && (
        <div className="space-y-4 animate-in fade-in slide-in-from-bottom-5 duration-500">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold text-white">Technical Proposal</h2>
            {!generatedCode && (
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setProposal(null)} className="border-red-500/30 text-red-400 hover:bg-red-500/10">
                  Reject / Refine
                </Button>
                <Button onClick={handleApproveAndGenerateCode} className="bg-gradient-to-r from-green-500 to-emerald-600 text-white shadow-lg shadow-green-500/20">
                  <CheckCircle className="h-4 w-4 mr-2" />
                  Approve & Generate Code
                </Button>
              </div>
            )}
          </div>
          <ProposalViewer blueprint={proposal} />
        </div>
      )}

      {/* Generated Code & Repo Creation */}
      {generatedCode && (
        <Card className="bg-slate-900/50 backdrop-blur-xl border border-white/10 animate-in fade-in slide-in-from-bottom-5 duration-500">
          <CardHeader className="border-b border-white/10">
            <CardTitle className="text-white flex items-center gap-2">
              <Terminal className="h-5 w-5 text-green-400" />
              Generated AL Code
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="bg-slate-950 p-4 overflow-x-auto max-h-[500px]">
              <pre className="text-sm text-gray-300 font-mono">{generatedCode}</pre>
            </div>
            <div className="p-4 border-t border-white/10 flex justify-end gap-3">
              {!repoUrl ? (
                <Button onClick={handleCreateRepo} disabled={isCreatingRepo} className="bg-white text-black hover:bg-gray-200">
                  {isCreatingRepo ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Github className="h-4 w-4 mr-2" />}
                  Create GitHub Repository
                </Button>
              ) : (
                <Button onClick={() => window.open(repoUrl, '_blank')} className="bg-green-600 hover:bg-green-700 text-white">
                  <Github className="h-4 w-4 mr-2" />
                  View Repository
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Build Status Card */}
      {repoUrl && (
        <Card className="bg-slate-900/50 backdrop-blur-xl border border-white/10 animate-in fade-in slide-in-from-bottom-5 duration-700">
          <CardHeader className="border-b border-white/10">
            <CardTitle className="text-white flex items-center gap-2">
              <Loader2 className={`h-5 w-5 ${buildStatus === 'in_progress' || buildStatus === 'queued' ? 'animate-spin text-blue-400' : 'text-gray-400'}`} />
              Build Status
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div className="flex flex-col gap-1">
                <span className="text-lg font-medium text-white capitalize">{buildStatus.replace('_', ' ')}</span>
                <span className="text-sm text-gray-400">
                  {buildStatus === 'queued' && "Waiting for GitHub Actions agent..."}
                  {buildStatus === 'in_progress' && "Compiling and packaging..."}
                  {buildStatus === 'completed' && "Build finished successfully!"}
                  {buildStatus === 'failure' && "Build failed. Check repository for logs."}
                </span>
              </div>

              {downloadUrl && (
                <Button onClick={() => window.open(downloadUrl, '_blank')} className="bg-cyan-500 hover:bg-cyan-600 text-white shadow-lg shadow-cyan-500/20">
                  <ArrowRight className="h-4 w-4 mr-2" />
                  Download .APP
                </Button>
              )}
              {buildStatus === 'failure' && (
                <Button onClick={() => window.open(repoUrl + '/actions', '_blank')} variant="outline" className="border-red-500 text-red-500">
                  View Logs
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

    </div>
  );
}
