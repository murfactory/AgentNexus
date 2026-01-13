"use client";

import { useState } from "react";
import { HeroSection } from "@/components/hero-section";
import { UniverseBackground } from "@/components/universe-background";


export function LandingPage() {
    const [selectedModel, setSelectedModel] = useState("glm-4.7");

    return (
        <div className="min-h-screen bg-[#0B1120] relative overflow-hidden">
            {/* Universe Particle Background */}
            <UniverseBackground />

            {/* Ambient Glow Atmosphere */}
            <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/20 via-blue-500/20 to-purple-500/20 blur-3xl -z-5" />
            <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#0B1120]/80 to-[#0B1120] -z-0" />

            {/* Note: UserBadge is rendered by the parent Server Component */}

            <main className="flex flex-col relative z-10 flex-1 items-center justify-center h-full pt-20">
                <HeroSection
                    selectedModel={selectedModel}
                    setSelectedModel={setSelectedModel}
                />

                <div className="mt-16 grid grid-cols-1 md:grid-cols-2 gap-6 w-full max-w-4xl px-4 animate-in fade-in slide-in-from-bottom-10 duration-1000 delay-300">
                    {/* Card 1: App Builder */}
                    <a href="/chat" className="group relative overflow-hidden rounded-2xl bg-white/5 border border-white/10 p-8 hover:bg-white/10 transition-all duration-300 hover:scale-[1.02] hover:border-cyan-500/50">
                        <div className="absolute inset-0 bg-gradient-to-br from-cyan-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                        <h3 className="text-2xl font-semibold text-white mb-2 group-hover:text-cyan-400 transition-colors">App Builder</h3>
                        <p className="text-slate-400 mb-6">Chat with AI to design and build Business Central extensions instantly.</p>
                        <span className="inline-flex items-center text-cyan-400 font-medium group-hover:translate-x-1 transition-transform">
                            Start Building &rarr;
                        </span>
                    </a>

                    {/* Card 2: DevOps Manager */}
                    <a href="/devops" className="group relative overflow-hidden rounded-2xl bg-white/5 border border-white/10 p-8 hover:bg-white/10 transition-all duration-300 hover:scale-[1.02] hover:border-blue-500/50">
                         <div className="absolute inset-0 bg-gradient-to-br from-blue-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                        <h3 className="text-2xl font-semibold text-white mb-2 group-hover:text-blue-400 transition-colors">DevOps Manager</h3>
                        <p className="text-slate-400 mb-6">Clone project templates, work items, and manage lifecycle.</p>
                         <span className="inline-flex items-center text-blue-400 font-medium group-hover:translate-x-1 transition-transform">
                            Manage Projects &rarr;
                        </span>
                    </a>
                </div>
                
                <p className="mt-12 text-slate-500 text-sm">GitHub Enterprise Integration Active • v0.1.0</p>
            </main>
        </div>
    );
}
