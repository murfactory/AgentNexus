"use client";

import { useState, useEffect, lazy, Suspense, memo } from "react";
import { UniverseBackground } from "@/features/landing/components/universe-background";
import Link from "next/link";
import { Settings, Users, Shield, Loader2 } from "lucide-react";
import { useSession } from "next-auth/react";

const AdminPanel = lazy(() =>
    import("@/features/landing/components/admin-panel").then(m => ({ default: m.AdminPanel }))
);

// Tile definitions
const ALL_TILES = [
    { key: "workspace", href: "/workspace", title: "Workspace", icon: "📋", description: "Persönliche & gemeinsame Todos, Notizen, Zeiterfassung und Projektverwaltung.", cta: "Workspace öffnen", color: "amber" },
    { key: "chat", href: "/chat", title: "AL-App Factory", icon: "🏭", description: "AI-powered implementation of Business Central Apps. Create proposals and buildable code instantly.", cta: "Enter Factory", color: "cyan" },
    { key: "devops", href: "/devops", title: "DevOps & Project", icon: "🚀", description: "Manage lifecycle, clone project templates, sync iterations, and orchestrate work items.", cta: "Manage Projects", color: "blue" },
    { key: "factory", href: "/factory", title: "Swarm Command Center", icon: "⚡", description: "Multi-Agent Orchestrierung. Koordinierte KI-Teams arbeiten parallel an komplexen Missionen.", cta: "Open Command Center", color: "emerald" },
    { key: "knowledge", href: "/knowledge", title: "Knowledge Base", icon: "📚", description: "Make our AI Agents smarter. Upload PDFs to the central Azure AI knowledge store.", cta: "Manage Knowledge", color: "orange" },
    { key: "agents", href: "/agents", title: "Agent Squad", icon: "🧠", description: "Major Pain & The Squad. Orchestrating specialized agents for complex estimations.", cta: "Open Command Center", color: "purple" },
    { key: "dev-board", href: "/dev-board", title: "Dev Board", icon: "🎯", description: "Kanban Board für Entwickler. DevOps-Tickets synchronisieren, AI-Analyse und Claude Code Automatisierung.", cta: "Board öffnen", color: "cyan" },
    { key: "doc-generator", href: "/doc-generator", title: "Doc Generator", icon: "📄", description: "KI-gestützte Erstellung von Business Requirements Documents und Solution Verification Documents aus DevOps Work Items.", cta: "Dokumente erstellen", color: "rose" },
];

export function LandingPage() {
    const { data: session } = useSession();
    const [tiles, setTiles] = useState<Record<string, boolean>>({});
    const [role, setRole] = useState<string>("employee");
    const [loading, setLoading] = useState(true);
    const [showAdmin, setShowAdmin] = useState(false);

    useEffect(() => {
        fetch("/api/workspace/tile-permissions")
            .then(res => res.ok ? res.json() : null)
            .then(data => {
                if (data) {
                    setTiles(data.tiles || {});
                    setRole(data.role || "employee");
                } else {
                    // Graceful fallback: show all tiles if API fails
                    const all: Record<string, boolean> = {};
                    ALL_TILES.forEach(t => all[t.key] = true);
                    setTiles(all);
                }
            })
            .catch(() => {
                const all: Record<string, boolean> = {};
                ALL_TILES.forEach(t => all[t.key] = true);
                setTiles(all);
            })
            .finally(() => setLoading(false));
    }, []);

    const visibleTiles = ALL_TILES.filter(t => tiles[t.key] !== false);

    return (
        <div className="min-h-screen bg-[#0B1120] relative overflow-hidden selection:bg-cyan-500/30">
            
            {/* Lightweight CSS-only star field */}
            <UniverseBackground />

            {/* Main Content */}
            <main className="flex flex-col relative z-20 flex-1 items-center justify-center h-full pt-20 px-4">
                
                {/* Header Section */}
                <div className="absolute top-6 right-6 z-50 flex items-center gap-2">
                    {role === "admin" && (
                        <button
                            onClick={() => setShowAdmin(true)}
                            className="flex items-center gap-2 px-4 py-2 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 hover:text-amber-300 hover:bg-amber-500/20 hover:border-amber-400/50 transition-all text-sm font-medium backdrop-blur-sm"
                        >
                            <Users className="w-4 h-4" />
                            <span>Benutzer verwalten</span>
                        </button>
                    )}
                    {role === "admin" && (
                        <Link href="/settings">
                            <button className="flex items-center gap-2 px-4 py-2 rounded-full bg-slate-900/50 border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800 hover:border-slate-500 transition-all text-sm font-medium backdrop-blur-sm">
                                <Settings className="w-4 h-4" />
                                <span>Configure System</span>
                            </button>
                        </Link>
                    )}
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
                {loading ? (
                    <div className="flex items-center gap-3 text-slate-500">
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span>Lade Dashboard...</span>
                    </div>
                ) : visibleTiles.length === 0 ? (
                    <div className="text-center text-slate-500 bg-slate-900/50 border border-slate-800 rounded-xl px-8 py-12 max-w-md">
                        <Shield className="w-12 h-12 mx-auto mb-4 text-slate-600" />
                        <h3 className="text-white font-semibold mb-2">Keine Module freigeschaltet</h3>
                        <p className="text-sm">Bitte wende dich an einen Administrator, um Zugang zu erhalten.</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 w-full max-w-7xl px-4">
                        {visibleTiles.map((tile) => (
                            <SpotlightCard
                                key={tile.key}
                                href={tile.href}
                                title={tile.title}
                                icon={tile.icon}
                                description={tile.description}
                                cta={tile.cta}
                                color={tile.color}
                            />
                        ))}
                    </div>
                )}
                
                <p className="mt-20 text-slate-500 text-sm font-mono animate-in fade-in duration-1000">RSM Solution Nexus v1.3 • Digital Solutions</p>
            </main>

            {/* Admin Modal (lazy-loaded) */}
            {showAdmin && (
                <Suspense fallback={
                    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[100] flex items-center justify-center">
                        <Loader2 className="w-8 h-8 animate-spin text-amber-400" />
                    </div>
                }>
                    <AdminPanel onClose={() => setShowAdmin(false)} />
                </Suspense>
            )}
        </div>
    );
}

// ============================================================
// Memoized Card with Rotating Border Effect
// ============================================================

const GRADIENTS: Record<string, string> = {
    cyan: "from-cyan-500/80 via-transparent to-cyan-500/80",
    blue: "from-blue-500/80 via-transparent to-blue-500/80",
    purple: "from-purple-500/80 via-transparent to-purple-500/80",
    orange: "from-orange-500/80 via-transparent to-orange-500/80",
    emerald: "from-emerald-500/80 via-transparent to-emerald-500/80",
    amber: "from-amber-500/80 via-transparent to-amber-500/80",
    rose: "from-rose-500/80 via-transparent to-rose-500/80"
};

const TEXT_COLORS: Record<string, string> = {
    cyan: "group-hover:text-cyan-300 text-cyan-400",
    blue: "group-hover:text-blue-300 text-blue-400",
    purple: "group-hover:text-purple-300 text-purple-400",
    orange: "group-hover:text-orange-300 text-orange-400",
    emerald: "group-hover:text-emerald-300 text-emerald-400",
    amber: "group-hover:text-amber-300 text-amber-400",
    rose: "group-hover:text-rose-300 text-rose-400"
};

interface SpotlightCardProps {
    href?: string;
    title: string;
    icon: string;
    description: string;
    cta: string;
    color: string;
}

const SpotlightCard = memo(function SpotlightCard({ href, title, icon, description, cta, color }: SpotlightCardProps) {
    const gradient = GRADIENTS[color] || GRADIENTS.cyan;
    const textColor = TEXT_COLORS[color] || TEXT_COLORS.cyan;

    return (
        <Link
            href={href || "/"}
            className="group relative h-80 w-full rounded-xl overflow-hidden text-left block cursor-pointer"
        >
            {/* Rotating Gradient Border */}
            <div className={`
                absolute inset-[-50%] bg-[conic-gradient(var(--tw-gradient-stops))] ${gradient}
                opacity-0 group-hover:opacity-100 transition-opacity duration-500
                animate-[spin_4s_linear_infinite]
            `} />

            {/* Static Border Fallback */}
            <div className="absolute inset-[1px] rounded-xl bg-slate-800/50 z-0" />

            {/* Inner Content */}
            <div className="absolute inset-[1px] rounded-[11px] bg-[#0F1629] p-8 flex flex-col h-[calc(100%-2px)] z-10 transition-colors group-hover:bg-[#111827]">
                <span className="text-5xl mb-6 block group-hover:scale-110 transition-transform duration-300">{icon}</span>
                <h3 className="text-xl font-bold mb-2 text-white transition-colors">{title}</h3>
                <p className="text-slate-400 text-sm leading-relaxed flex-1">{description}</p>
                <span className={`inline-flex items-center font-bold mt-6 text-sm tracking-wide ${textColor} transition-transform group-hover:translate-x-1`}>
                    {cta} →
                </span>
            </div>
        </Link>
    );
});
