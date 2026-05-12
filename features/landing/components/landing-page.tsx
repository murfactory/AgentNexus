"use client";

import { useState, useEffect, memo } from "react";
import { UniverseBackground } from "@/features/landing/components/universe-background";
import { Link } from "@/i18n/navigation";
import { Shield, Loader2, Lock } from "lucide-react";
import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "@/shared/components/language-switcher";

interface TileConfig {
    key: string;
    href: string;
    icon: string;
    tileKey: string;
    color: string;
    adminOnly?: boolean;
}

// Tile config (text comes from translations)
const ALL_TILES: TileConfig[] = [
    { key: "workspace", href: "/workspace", icon: "\ud83d\udccb", tileKey: "workspace", color: "amber" },
    { key: "al-app-factory", href: "/al-app-factory", icon: "\ud83c\udfed", tileKey: "al-app-factory", color: "cyan" },
    { key: "devops", href: "/devops", icon: "\ud83d\ude80", tileKey: "devops", color: "blue" },
    { key: "swarm", href: "/swarm", icon: "\u26a1", tileKey: "swarm", color: "emerald" },
    { key: "knowledge", href: "/knowledge", icon: "\ud83d\udcda", tileKey: "knowledge", color: "orange" },
    { key: "agents", href: "/agents", icon: "\ud83e\udde0", tileKey: "agents", color: "purple" },
    { key: "dev-board", href: "/dev-board", icon: "\ud83c\udfaf", tileKey: "devBoard", color: "cyan" },
    { key: "doc-generator", href: "/doc-generator", icon: "\ud83d\udcc4", tileKey: "docGenerator", color: "rose" },
    { key: "diagram-generator", href: "/diagram-generator", icon: "\ud83d\udcca", tileKey: "diagramGenerator", color: "purple" },
    { key: "resource-planner", href: "/resource-planner", icon: "\ud83d\udcc5", tileKey: "resourcePlanner", color: "emerald" },
    { key: "projektplaner", href: "/projektplaner", icon: "\ud83d\uddd3\ufe0f", tileKey: "projektplaner", color: "blue" },
    { key: "projektscoping", href: "/projektscoping", icon: "\ud83d\udcdd", tileKey: "projektscoping", color: "emerald" },
    { key: "leads", href: "/leads", icon: "\ud83e\uddf2", tileKey: "leads", color: "lime" },
    { key: "azure-costs", href: "/azure-costs", icon: "\ud83d\udcb6", tileKey: "azureCosts", color: "cyan", adminOnly: true },
    { key: "admin", href: "/admin", icon: "\ud83d\udee1\ufe0f", tileKey: "admin", color: "amber", adminOnly: true },
];

export function LandingPage() {
    const { data: session } = useSession();
    const t = useTranslations();
    const [visible, setVisible] = useState<Set<string>>(new Set());
    const [enabled, setEnabled] = useState<Set<string>>(new Set());
    const [role, setRole] = useState<string>("employee");
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetch("/api/workspace/me/tiles")
            .then(res => res.ok ? res.json() : null)
            .then(data => {
                if (data) {
                    setVisible(new Set<string>(data.visible || []));
                    setEnabled(new Set<string>(data.enabled || []));
                    setRole(data.role || "employee");
                }
            })
            .catch(() => {})
            .finally(() => setLoading(false));
    }, []);

    const visibleTiles = ALL_TILES.filter(t => {
        if (t.adminOnly) return role === "admin";
        return role === "admin" || visible.has(t.key);
    });

    return (
        <div className="min-h-screen bg-[#0B1120] relative overflow-hidden selection:bg-cyan-500/30">

            {/* Lightweight CSS-only star field */}
            <UniverseBackground />

            {/* Main Content */}
            <main className="flex flex-col relative z-20 flex-1 items-center justify-center h-full pt-20 px-4">

                {/* Header Section */}
                <div className="absolute top-6 right-6 z-50 flex items-center gap-2">
                    <LanguageSwitcher />
                </div>

                <div className="text-center mb-16 space-y-4 relative pt-10">
                    {/* Sharp Glow behind text - reduced blur for cleaner look */}
                    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[300px] bg-cyan-900/20 rounded-full blur-[80px] -z-10" />

                    <h1 className="text-5xl md:text-7xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-600 animate-in fade-in slide-in-from-bottom-5 duration-700 pb-2">
                        {t("Landing.title")}
                    </h1>
                    <p className="text-slate-200 text-xl max-w-2xl mx-auto animate-in fade-in slide-in-from-bottom-8 duration-700 delay-100 font-light tracking-wide">
                        {t("Landing.subtitle")}
                    </p>
                </div>

                {/* Cards Grid */}
                {loading ? (
                    <div className="flex items-center gap-3 text-slate-500">
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span>{t("Common.LoadingDashboard")}</span>
                    </div>
                ) : visibleTiles.length === 0 ? (
                    <div className="text-center text-slate-500 bg-slate-900/50 border border-slate-800 rounded-xl px-8 py-12 max-w-md">
                        <Shield className="w-12 h-12 mx-auto mb-4 text-slate-600" />
                        <h3 className="text-white font-semibold mb-2">{t("Common.NoModulesUnlocked")}</h3>
                        <p className="text-sm">{t("Common.ContactAdmin")}</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 w-full max-w-7xl px-4">
                        {visibleTiles.map((tile) => {
                            const msgKey = tile.tileKey;
                            const locked = !(role === "admin" || tile.adminOnly || enabled.has(tile.key));
                            return (
                                <SpotlightCard
                                    key={tile.key}
                                    href={tile.href}
                                    title={t(`Tiles.${msgKey}.title`)}
                                    icon={tile.icon}
                                    description={t(`Tiles.${msgKey}.description`)}
                                    cta={t(`Tiles.${msgKey}.cta`)}
                                    color={tile.color}
                                    locked={locked}
                                />
                            );
                        })}
                    </div>
                )}

                <p className="mt-20 text-slate-500 text-sm font-mono animate-in fade-in duration-1000">{t("Landing.footer")}</p>
            </main>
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
    rose: "from-rose-500/80 via-transparent to-rose-500/80",
    lime: "from-lime-500/80 via-transparent to-lime-500/80"
};

const TEXT_COLORS: Record<string, string> = {
    cyan: "group-hover:text-cyan-300 text-cyan-400",
    blue: "group-hover:text-blue-300 text-blue-400",
    purple: "group-hover:text-purple-300 text-purple-400",
    orange: "group-hover:text-orange-300 text-orange-400",
    emerald: "group-hover:text-emerald-300 text-emerald-400",
    amber: "group-hover:text-amber-300 text-amber-400",
    rose: "group-hover:text-rose-300 text-rose-400",
    lime: "group-hover:text-lime-300 text-lime-400"
};

interface SpotlightCardProps {
    href?: string;
    title: string;
    icon: string;
    description: string;
    cta: string;
    color: string;
    locked?: boolean;
}

const SpotlightCard = memo(function SpotlightCard({ href, title, icon, description, cta, color, locked }: SpotlightCardProps) {
    const gradient = GRADIENTS[color] || GRADIENTS.cyan;
    const textColor = TEXT_COLORS[color] || TEXT_COLORS.cyan;

    const inner = (
        <>
            <div className={`
                absolute inset-[-50%] bg-[conic-gradient(var(--tw-gradient-stops))] ${gradient}
                opacity-0 ${locked ? "" : "group-hover:opacity-100"} transition-opacity duration-500
                animate-[spin_4s_linear_infinite]
            `} />
            <div className="absolute inset-[1px] rounded-xl bg-slate-800/50 z-0" />
            <div className={`absolute inset-[1px] rounded-[11px] bg-[#0F1629] p-8 flex flex-col h-[calc(100%-2px)] z-10 transition-colors ${locked ? "opacity-60" : "group-hover:bg-[#111827]"}`}>
                <span className={`text-5xl mb-6 block transition-transform duration-300 ${locked ? "" : "group-hover:scale-110"}`}>{icon}</span>
                <h3 className="text-xl font-bold mb-2 text-white transition-colors flex items-center gap-2">
                    {title}
                    {locked && <Lock className="w-4 h-4 text-slate-500" aria-label="Kein Zugriff" />}
                </h3>
                <p className="text-slate-400 text-sm leading-relaxed flex-1">{description}</p>
                <span className={`inline-flex items-center font-bold mt-6 text-sm tracking-wide ${locked ? "text-slate-500" : `${textColor} transition-transform group-hover:translate-x-1`}`}>
                    {locked ? "Kein Zugriff" : `${cta} \u2192`}
                </span>
            </div>
        </>
    );

    if (locked) {
        return (
            <button
                type="button"
                onClick={() => alert("Du hast keinen Zugriff auf dieses Feature. Wende dich an deinen Admin.")}
                className="group relative h-80 w-full rounded-xl overflow-hidden text-left block cursor-not-allowed"
                aria-label={`${title} (kein Zugriff)`}
            >
                {inner}
            </button>
        );
    }

    return (
        <Link
            href={href || "/"}
            className="group relative h-80 w-full rounded-xl overflow-hidden text-left block cursor-pointer"
        >
            {inner}
        </Link>
    );
});
