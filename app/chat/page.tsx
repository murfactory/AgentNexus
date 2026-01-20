"use client";

import { useState } from "react";
import { ChatInterface } from "@/components/chat-interface";
import { Button } from "@/components/ui/button";
import { Bot, Plus, MessageSquare, Menu, Settings, ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ALObject, InteractionState } from "@/types";

export default function ChatPage() {
    const [selectedModel, setSelectedModel] = useState("glm-4.7");
    const [interactionState, setInteractionState] = useState<InteractionState>("idle");
    const [blueprintObjects, setBlueprintObjects] = useState<ALObject[]>([]);
    const [sidebarOpen, setSidebarOpen] = useState(true);

    const [projectTitle, setProjectTitle] = useState("Untitled App");

    return (
        <div className="flex min-h-screen w-full bg-[#0B1120] text-gray-100 font-sans">
            {/* Sidebar - Collapsible */}
            <div
                className={`${sidebarOpen ? 'w-64' : 'w-0'} bg-slate-900/50 border-r border-white/10 transition-all duration-300 flex flex-col overflow-hidden sticky top-0 h-screen`}
            >
                <div className="p-4 border-b border-white/10 flex items-center gap-3">
                    <Link href="/">
                        <Button variant="ghost" size="icon" className="-ml-2 text-slate-400 hover:text-white" title="Back to Home">
                            <ArrowLeft className="w-5 h-5" />
                        </Button>
                    </Link>
                    <span className="font-semibold text-lg tracking-tight">App Factory</span>
                </div>

                <div className="p-3">
                    <Button variant="outline" className="w-full justify-start gap-2 border-white/10 hover:bg-white/5 text-gray-300">
                        <Plus className="w-4 h-4" />
                        New Chat
                    </Button>
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                    <div className="text-xs font-medium text-gray-500 px-2 mb-2 uppercase tracking-wider">Recent</div>
                    <Button variant="ghost" className="w-full justify-start gap-2 text-gray-400 hover:text-white hover:bg-white/5 truncate">
                        <MessageSquare className="w-4 h-4" />
                        <span>Article Color Extension</span>
                    </Button>
                    <Button variant="ghost" className="w-full justify-start gap-2 text-gray-400 hover:text-white hover:bg-white/5 truncate">
                        <MessageSquare className="w-4 h-4" />
                        <span>Warehouse Mgt.</span>
                    </Button>
                </div>
            </div>

            {/* Main Content */}
            <div className="flex-1 flex flex-col relative h-full">
                {/* Top Navigation / Mobile Toggle */}
                <div className="h-14 border-b border-white/5 flex items-center px-4 justify-between bg-[#0B1120]/95 backdrop-blur z-30 sticky top-0">
                    <div className="flex items-center gap-4">
                        <Button variant="ghost" size="icon" onClick={() => setSidebarOpen(!sidebarOpen)} className="text-gray-400 hover:text-white">
                            <Menu className="w-5 h-5" />
                        </Button>
                        <div className="flex items-center gap-2">
                            <span className="text-gray-400 text-sm">Project:</span>
                            <input
                                type="text"
                                value={projectTitle}
                                onChange={(e) => setProjectTitle(e.target.value)}
                                className="bg-transparent text-cyan-400 font-medium focus:outline-none focus:ring-1 focus:ring-cyan-500/50 rounded px-2 py-0.5 w-48 hover:bg-white/5 transition-colors"
                            />
                        </div>
                    </div>
                    
                    {/* Top Right Configure Button */}
                    <Link href="/settings?from=/chat">
                        <button className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900/50 border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800 hover:border-slate-500 transition-all text-xs font-medium backdrop-blur-sm">
                            <Settings className="w-3.5 h-3.5" />
                            <span>Configure System</span>
                        </button>
                    </Link>
                </div>

                {/* Chat Area - Full Height & Centered Content */}
                <div className="flex-1 flex flex-col">
                    <ChatInterface
                        selectedModel={selectedModel}
                        interactionState={interactionState}
                        setInteractionState={setInteractionState}
                        blueprintObjects={blueprintObjects}
                        setBlueprintObjects={setBlueprintObjects}
                        variant="fullscreen"
                        projectTitle={projectTitle}
                        setProjectTitle={setProjectTitle}
                    />
                </div>
            </div>
        </div>
    );
}
