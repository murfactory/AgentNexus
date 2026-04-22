"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Search, AlertCircle, Package, ArrowLeft } from "lucide-react";
import type { FactoryRepoSummary } from "@/features/al-app-factory/lib/repo-source";

interface RepoPickerProps {
    onBack: () => void;
    onSelect: (repo: FactoryRepoSummary) => void;
}

export function RepoPicker({ onBack, onSelect }: RepoPickerProps) {
    const t = useTranslations("ALAppFactory.landing");
    const [repos, setRepos] = useState<FactoryRepoSummary[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [q, setQ] = useState("");

    useEffect(() => {
        fetch("/api/al-app-factory/list-repos")
            .then(r => r.json())
            .then(j => {
                if (!j.success) throw new Error(j.error || "Unbekannter Fehler");
                setRepos(j.data);
            })
            .catch(e => setError(e.message));
    }, []);

    const filtered = (repos || []).filter(r =>
        !q || (r.appName || r.name).toLowerCase().includes(q.toLowerCase())
    );

    function formatRelativeI18n(iso: string): string {
        const then = new Date(iso).getTime();
        const now = Date.now();
        const days = Math.floor((now - then) / 86400000);
        if (days === 0) return t("todayLabel");
        if (days === 1) return t("yesterdayLabel");
        if (days < 30) return t("daysAgo", { days });
        const months = Math.floor(days / 30);
        if (months < 12) return t("monthsAgo", { months });
        const years = Math.floor(months / 12);
        return t("yearsAgo", { years });
    }

    return (
        <div className="flex flex-col h-full p-8 max-w-4xl mx-auto w-full">
            <button
                onClick={onBack}
                className="flex items-center gap-2 text-sm text-white/60 hover:text-white mb-6 self-start"
            >
                <ArrowLeft className="w-4 h-4" /> {t("backToChoice")}
            </button>

            <h1 className="text-2xl font-semibold text-white mb-2">{t("pickTitle")}</h1>
            <p className="text-sm text-white/60 mb-6">{t("pickSubtitle")}</p>

            <div className="relative mb-4">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40" />
                <input
                    value={q}
                    onChange={e => setQ(e.target.value)}
                    placeholder={t("searchPlaceholder")}
                    className="w-full bg-[#1a1d21] border border-[#2d3136] rounded-lg pl-10 pr-4 py-2.5 text-white placeholder:text-white/40 focus:outline-none focus:border-emerald-500/60"
                />
            </div>

            {error && (
                <div className="bg-red-950/40 border border-red-800/60 text-red-200 rounded-lg p-4 flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 mt-0.5 shrink-0" />
                    <div>
                        <div className="font-medium">{t("githubConnectFailed")}</div>
                        <div className="text-sm text-red-200/70 mt-1">{error}</div>
                    </div>
                </div>
            )}

            {!error && repos === null && (
                <ul className="space-y-2">
                    {[1, 2, 3, 4, 5].map(i => (
                        <li key={i} className="h-[4.5rem] rounded-lg bg-[#1a1d21] border border-[#2d3136] animate-pulse" />
                    ))}
                </ul>
            )}

            {!error && repos && repos.length === 0 && (
                <div className="bg-[#1a1d21] border border-[#2d3136] rounded-lg p-8 text-center">
                    <Package className="w-10 h-10 text-white/30 mx-auto mb-3" />
                    <div className="text-white/70">{t("noAppsYet")}</div>
                </div>
            )}

            {!error && filtered.length > 0 && (
                <ul className="space-y-2">
                    {filtered.map(r => (
                        <li key={r.fullName}>
                            <button
                                onClick={() => onSelect(r)}
                                className="w-full text-left bg-[#1a1d21] border border-[#2d3136] rounded-lg p-4 hover:border-emerald-500/60 hover:bg-[#1f2329] transition-all flex items-center gap-4"
                            >
                                <div className="w-10 h-10 rounded-lg bg-emerald-500/10 flex items-center justify-center shrink-0">
                                    <Package className="w-5 h-5 text-emerald-400" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="font-medium text-white truncate">{r.appName || r.name}</div>
                                    <div className="text-xs text-white/50 mt-0.5">
                                        {r.publisher || t("unknownPublisher")} · v{r.version || "?"} · {t("modifiedPrefix")} {formatRelativeI18n(r.pushedAt)}
                                    </div>
                                </div>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
