"use client";

import { useEffect, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { Loader2, Shield, Users, Link2, Sparkles, ArrowRight } from "lucide-react";
import { usePageTitle } from "@/shared/components/page-title";

interface SectionDef {
    key: string;
    href: string;
    title: string;
    description: string;
    icon: typeof Users;
}

const SECTIONS: SectionDef[] = [
    {
        key: "users",
        href: "/admin/users",
        title: "Benutzerverwaltung",
        description: "Rollen, Aktivierung und Tile-Rechte pro User.",
        icon: Users,
    },
    {
        key: "connections",
        href: "/admin/connections",
        title: "Verbindungen",
        description: "Endpoints, API-Keys, Drittanbieter-Tokens.",
        icon: Link2,
    },
    {
        key: "tile-ai-settings",
        href: "/admin/tile-ai-settings",
        title: "Tile-KI-Einstellungen",
        description: "Modell, System-Prompt, Temperature pro Tile.",
        icon: Sparkles,
    },
];

export default function AdminHubPage() {
    usePageTitle("Administration");
    const router = useRouter();
    const [authorized, setAuthorized] = useState(false);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let cancelled = false;
        fetch("/api/workspace/me/tiles")
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
                if (cancelled) return;
                setAuthorized(data?.role === "admin");
                setLoading(false);
            })
            .catch(() => {
                if (cancelled) return;
                setAuthorized(false);
                setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    if (loading) {
        return (
            <div className="min-h-[calc(100vh-3.5rem-2.5rem)] flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-slate-500" />
            </div>
        );
    }

    if (!authorized) {
        return (
            <div className="min-h-[calc(100vh-3.5rem-2.5rem)] flex items-center justify-center px-4">
                <div className="text-center bg-slate-900/50 border border-slate-800 px-8 py-12 max-w-md">
                    <Shield className="w-12 h-12 mx-auto mb-4 text-slate-600" />
                    <h2 className="text-white font-bold text-lg mb-2">Nur für Admins</h2>
                    <p className="text-slate-400 text-sm mb-6">
                        Du benötigst Admin-Rechte um die Administration zu öffnen.
                    </p>
                    <button
                        onClick={() => router.push("/")}
                        className="px-6 py-2 bg-[#009cde] text-white text-sm font-medium hover:bg-[#007eb4] transition-colors"
                    >
                        Zurück zum Dashboard
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="text-white p-6">
            <header className="mb-8">
                <div className="flex items-center gap-3 mb-2">
                    <Shield className="h-5 w-5 text-[#009cde]" />
                    <h1 className="text-xl font-bold">Administration</h1>
                </div>
                <p className="text-sm text-slate-400 max-w-3xl">
                    Zentrale Anlaufstelle für administrative Aufgaben — Benutzer, Verbindungen zu
                    Drittsystemen und tile-spezifische KI-Konfiguration.
                </p>
            </header>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {SECTIONS.map((s) => {
                    const Icon = s.icon;
                    return (
                        <Link
                            key={s.key}
                            href={s.href}
                            className="group flex flex-col gap-3 border border-slate-800 bg-slate-900/40 p-5 transition-colors hover:border-[#009cde]/40 hover:bg-slate-900/70"
                        >
                            <div className="flex items-center justify-between">
                                <Icon className="h-6 w-6 text-[#009cde]" />
                                <ArrowRight className="h-4 w-4 text-slate-500 transition-transform group-hover:translate-x-0.5 group-hover:text-[#009cde]" />
                            </div>
                            <div>
                                <h2 className="text-base font-semibold text-white">{s.title}</h2>
                                <p className="text-xs text-slate-400 mt-1">{s.description}</p>
                            </div>
                        </Link>
                    );
                })}
            </div>
        </div>
    );
}
