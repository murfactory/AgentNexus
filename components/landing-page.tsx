"use client";

import { useState } from "react";
import { UniverseBackground } from "@/components/universe-background";
import Link from "next/link";
import { Settings } from "lucide-react";

export function LandingPage() {
    return (
        <div className="min-h-screen bg-[#0B1120] relative overflow-hidden selection:bg-cyan-500/30">
            
            {/* Optimized Universe - REMOVED per user request */}
            {/* <UniverseBackground /> */}

            {/* Main Content */}
            <main className="flex flex-col relative z-20 flex-1 items-center justify-center h-full pt-20 px-4">
                
                {/* Header Section */}
                <div className="absolute top-6 right-6 z-50">
                    <Link href="/settings">
                        <button className="flex items-center gap-2 px-4 py-2 rounded-full bg-slate-900/50 border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800 hover:border-slate-500 transition-all text-sm font-medium backdrop-blur-sm">
                            <Settings className="w-4 h-4" />
                            <span>Configure System</span>
                        </button>
                    </Link>
                </div>

                <div className="text-center mb-16 space-y-4 relative pt-10">
                    {/* Sharp Glow behind text - reduced blur for cleaner look */}
                    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[300px] bg-cyan-900/20 rounded-full blur-[80px] -z-10" />
                    
                    <h1 className="text-5xl md:text-7xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-600 animate-in fade-in slide-in-from-bottom-5 duration-700 pb-2">
                        RSM Solution Nexus
                    </h1>
                    <p className="text-slate-200 text-xl max-w-2xl mx-auto animate-in fade-in slide-in-from-bottom-8 duration-700 delay-100 font-light tracking-wide">
                        The Operating System for Digital Solutions. <span className="text-slate-400 font-normal">Orchestrating Code, DevOps, and Intelligence.</span>
                    </p>
                </div>

                {/* Cards Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 w-full max-w-7xl px-4">
                    
                    <SpotlightCard 
                        href="/chat"
                        title="AL-App Factory"
                        icon="🏭"
                        description="AI-powered implementation of Business Central Apps. Create proposals and buildable code instantly."
                        cta="Enter Factory"
                        color="cyan"
                    />

                    <SpotlightCard 
                        href="/devops"
                        title="DevOps & Project"
                        icon="🚀"
                        description="Manage lifecycle, clone project templates, sync iterations, and orchestrate work items."
                        cta="Manage Projects"
                        color="blue"
                    />

                    <SpotlightCard 
                        href="/factory"
                        title="Agent Factory"
                        icon="🧩"
                        description="Visual Workflow Builder. Design autonomous agent flows with Drag & Drop."
                        cta="Open Builder"
                        color="emerald"
                    />

                    <SpotlightCard 
                        href="/knowledge"
                        title="Knowledge Base"
                        icon="📚"
                        description="Make our AI Agents smarter. Upload PDFs to the central Azure AI knowledge store."
                        cta="Manage Knowledge"
                        color="orange"
                    />

                    <SpotlightCard 
                        href="/agents"
                        title="Agent Squad"
                        icon="🧠"
                        description="Major Pain & The Squad. Orchestrating specialized agents for complex estimations."
                        cta="Open Command Center"
                        color="purple"
                    />

                    <SpotlightCard
                        href="/workspace"
                        title="Workspace"
                        icon="📋"
                        description="Persönliche & gemeinsame Todos, Notizen, Zeiterfassung und Projektverwaltung."
                        cta="Workspace öffnen"
                        color="amber"
                    />
                    
                </div>
                
                <p className="mt-20 text-slate-500 text-sm font-mono animate-in fade-in duration-1000">RSM Solution Nexus v1.3 • Digital Solutions</p>
            </main>
        </div>
    );
}

// Optimized Card with Rotating Border Effect
import { forwardRef } from "react";

const SpotlightCard = forwardRef(({ href, title, icon, description, cta, color, disabled, onClick, ...props }: any, ref) => {
    const Component = disabled ? 'div' : (href ? Link : 'button'); 
    
    // Map colors to gradient stops
    const gradients: any = {
        cyan: "from-cyan-500 via-blue-500 to-cyan-500",
        blue: "from-blue-500 via-cyan-500 to-blue-500",
        purple: "from-purple-500 via-pink-500 to-purple-500",
        orange: "from-orange-500 via-red-500 to-orange-500",
        emerald: "from-emerald-500 via-green-500 to-emerald-500",
        amber: "from-amber-500 via-yellow-500 to-amber-500"
    };

    const textColors: any = {
        cyan: "group-hover:text-cyan-300 text-cyan-400",
        blue: "group-hover:text-blue-300 text-blue-400",
        purple: "group-hover:text-purple-300 text-purple-400",
        orange: "group-hover:text-orange-300 text-orange-400",
        emerald: "group-hover:text-emerald-300 text-emerald-400",
        amber: "group-hover:text-amber-300 text-amber-400"
    };

    const gradient = gradients[color] || gradients.cyan;
    const textColor = textColors[color] || textColors.cyan;

    return (
        <Component 
            ref={ref}
            href={disabled ? undefined : href}
            onClick={disabled ? undefined : onClick}
            className={`
                group relative h-80 w-full rounded-xl overflow-hidden
                text-left block   /* Reset text alignment for buttons */
                ${disabled ? 'cursor-not-allowed opacity-60 grayscale' : 'cursor-pointer'}
            `}
            {...props}
        >
            {/* 1. Rotating Gradient Background (The Border) */}
            <div className={`
                absolute inset-[-50%] bg-[conic-gradient(var(--tw-gradient-stops))] ${gradient}
                opacity-0 group-hover:opacity-100 transition-opacity duration-500
                animate-[spin_4s_linear_infinite]
            `} />
            
            {/* 2. Static Border Fallback (for non-hover state) - Optional, or just dark border */}
            <div className="absolute inset-[1px] rounded-xl bg-slate-800/50 z-0" />

            {/* 3. Inner Content Container (The "Card") */}
            <div className="absolute inset-[1px] rounded-[11px] bg-[#0F1629] p-8 flex flex-col h-[calc(100%-2px)] z-10 transition-colors group-hover:bg-[#111827]">
                
                 {/* Icon */}
                <div className={`mb-6 rounded-lg bg-slate-900 w-12 h-12 flex items-center justify-center border border-slate-700/50 group-hover:border-white/10 transition-colors duration-300`}>
                        <span className="text-2xl">{icon}</span>
                </div>
                
                {/* Content */}
                <h3 className="text-2xl font-bold text-white mb-3 tracking-tight">
                    {title}
                </h3>
                
                <p className="text-slate-300 mb-auto leading-relaxed text-sm font-medium">
                    {description}
                </p>
                
                {/* CTA */}
                <span className={`inline-flex items-center font-bold mt-6 text-sm tracking-wide ${textColor} transition-transform group-hover:translate-x-1`}>
                    {cta} {disabled ? '' : '→'}
                </span>
            </div>
        </Component>
    );
});
SpotlightCard.displayName = "SpotlightCard";
