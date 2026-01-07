"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Loader2, Github, CheckCircle, AlertCircle, Copy, Terminal, X } from "lucide-react";
import type { ALObject, InteractionState } from "@/types";
import { parseALCode } from "@/lib/al-parser";

interface ChatInterfaceProps {
  selectedModel: string;
  interactionState: InteractionState;
  setInteractionState: (state: InteractionState) => void;
  blueprintObjects: ALObject[];
  setBlueprintObjects: (objects: ALObject[]) => void;
}

type GenerationState = 'idle' | 'generating' | 'success' | 'error';

export function ChatInterface({
  selectedModel,
  interactionState,
  setInteractionState,
  blueprintObjects,
  setBlueprintObjects
}: ChatInterfaceProps) {
  const [input, setInput] = useState("");
  const [state, setState] = useState<GenerationState>('idle');
  const [generatedCode, setGeneratedCode] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [repoUrl, setRepoUrl] = useState("");
  const [isCreatingRepo, setIsCreatingRepo] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleGenerate = async () => {
    if (!input.trim()) return;

    setState('generating');
    setInteractionState('generating');
    setGeneratedCode("");
    setErrorMessage("");

    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prompt: input,
          model: selectedModel,
        }),
      });

      const data = await response.json();

      if (data.success) {
        setGeneratedCode(data.code);
        const parsedObjects = parseALCode(data.code);
        setBlueprintObjects(parsedObjects);
        setState('success');
        setInteractionState('blueprint');
      } else {
        setErrorMessage(data.error || 'Failed to generate code');
        setState('error');
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to generate code');
      setState('error');
      setInteractionState('idle');
    }
  };

  const handleCreateRepo = async () => {
    if (!generatedCode) return;

    setIsCreatingRepo(true);

    try {
      const response = await fetch('/api/github/create-repo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          code: generatedCode,
          description: input,
        }),
      });

      const data = await response.json();

      if (data.success) {
        setRepoUrl(data.url || '');
      } else {
        alert(data.error || 'Failed to create repository');
      }
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Failed to create repository');
    } finally {
      setIsCreatingRepo(false);
    }
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(generatedCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (state === 'success') {
    return (
      <section className="flex justify-center px-4 py-12">
        <div className="relative w-full max-w-4xl">
          {/* Subtle glow behind success card */}
          <div className="absolute -inset-1 bg-gradient-to-r from-green-500/30 via-emerald-500/30 to-cyan-500/30 rounded-2xl blur-2xl opacity-50" />
          
          <Card className="relative bg-slate-900/50 backdrop-blur-xl border border-white/10 shadow-2xl">
            <CardHeader className="pb-4 border-b border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <CheckCircle className="h-6 w-6 text-green-400" />
                  <CardTitle className="text-white text-xl">Code Generated Successfully</CardTitle>
                </div>
                <Badge variant="outline" className="text-cyan-400 border-cyan-400/50 bg-cyan-400/10">
                  {selectedModel}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="p-6">
              {/* Terminal-style code output */}
              <div className="bg-slate-950/80 backdrop-blur-sm rounded-lg border border-white/10 mb-6 overflow-hidden">
                {/* Terminal header */}
                <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-slate-900/50">
                  <div className="flex items-center gap-2">
                    <Terminal className="h-4 w-4 text-gray-400" />
                    <span className="text-sm text-gray-400 font-medium">Generated AL Code</span>
                  </div>
                  <Button
                    onClick={handleCopyCode}
                    variant="ghost"
                    size="sm"
                    className="text-gray-400 hover:text-white hover:bg-white/10 h-8 px-3"
                  >
                    {copied ? (
                      <>
                        <CheckCircle className="h-4 w-4 mr-2 text-green-400" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4 mr-2" />
                        Copy
                      </>
                    )}
                  </Button>
                </div>
                {/* Code content with custom scrollbar */}
                <div className="p-4 max-h-[600px] overflow-y-auto">
                  <pre className="text-sm text-gray-300 whitespace-pre-wrap font-mono leading-relaxed">
                    {generatedCode}
                  </pre>
                </div>
              </div>
              
              <div className="flex flex-wrap gap-3">
                {!repoUrl ? (
                  <Button
                    onClick={handleCreateRepo}
                    disabled={isCreatingRepo}
                    className="bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-400 hover:to-emerald-500 text-white shadow-lg shadow-green-500/20 rounded-lg transition-all"
                  >
                    {isCreatingRepo ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Creating...
                      </>
                    ) : (
                      <>
                        <Github className="h-4 w-4 mr-2" />
                        Create Repository
                      </>
                    )}
                  </Button>
                ) : (
                  <Button
                    onClick={() => window.open(repoUrl, '_blank')}
                    className="bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-400 hover:to-emerald-500 text-white shadow-lg shadow-green-500/20 rounded-lg transition-all"
                  >
                    <Github className="h-4 w-4 mr-2" />
                    View Repository
                  </Button>
                )}
                
                <Button
                  onClick={() => {
                    setState('idle');
                    setInput('');
                    setGeneratedCode('');
                    setRepoUrl('');
                  }}
                  variant="outline"
                  className="border-white/20 text-white hover:bg-white/10 hover:border-white/30 rounded-lg transition-all"
                >
                  Generate Another
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>
    );
  }

  if (state === 'error') {
    return (
      <section className="flex justify-center px-4 py-12">
        <div className="relative w-full max-w-3xl">
          {/* Red glow behind error card */}
          <div className="absolute -inset-1 bg-gradient-to-r from-red-500/30 via-orange-500/30 to-red-500/30 rounded-2xl blur-2xl opacity-50" />
          
          <Card className="relative bg-slate-900/50 backdrop-blur-xl border border-white/10 shadow-2xl">
            <CardContent className="p-6">
              <div className="flex items-center gap-3 text-red-400 mb-4">
                <AlertCircle className="h-6 w-6" />
                <h3 className="text-lg font-semibold">Generation Failed</h3>
              </div>
              <p className="text-gray-300 mb-6">{errorMessage}</p>
              <Button
                onClick={() => setState('idle')}
                className="bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-lg shadow-cyan-500/20 rounded-lg transition-all"
              >
                Try Again
              </Button>
            </CardContent>
          </Card>
        </div>
      </section>
    );
  }

  return (
    <section className="flex justify-center px-4 py-12">
      <div className="relative w-full max-w-3xl">
        {/* Cyan/Green glow effect behind the card */}
        <div className="absolute -inset-1 bg-gradient-to-r from-cyan-400/40 via-green-400/40 to-cyan-400/40 rounded-2xl blur-2xl opacity-60" />
        
        <Card className="relative bg-slate-900/50 backdrop-blur-xl border border-white/10 shadow-2xl transition-all hover:shadow-cyan-500/20">
          <CardContent className="p-6">
            <Textarea
              placeholder="Describe your extension (e.g., Add a 'Bonus' field to Customer table...)"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="min-h-[160px] resize-none text-base border-0 focus-visible:ring-0 p-0 mb-4 bg-transparent text-white placeholder-gray-500 transition-all"
            />
            <div className="flex justify-end">
              <Button
                onClick={handleGenerate}
                disabled={state === 'generating' || !input.trim()}
                size="lg"
                className="bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-lg shadow-cyan-500/20 rounded-lg transition-all font-semibold px-8"
              >
                {state === 'generating' ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Generating...
                  </>
                ) : (
                  'Generate'
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
