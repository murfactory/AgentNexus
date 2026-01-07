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

                <div className="mt-12 flex flex-col items-center gap-4 animate-in fade-in slide-in-from-bottom-5 duration-1000 delay-300">
                    <a
                        href="/chat"
                        className="group relative inline-flex h-14 items-center justify-center overflow-hidden rounded-full bg-cyan-500 px-8 font-medium text-white transition-all duration-300 hover:bg-cyan-600 hover:ring-4 hover:ring-cyan-500/20 active:scale-95"
                    >
                        <span className="mr-2 text-lg">Start Building &rarr;</span>
                    </a>
                    <p className="text-slate-400 text-sm">No credit card required • GitHub Enterprise Integration</p>
                </div>
            </main>
        </div>
    );
}
