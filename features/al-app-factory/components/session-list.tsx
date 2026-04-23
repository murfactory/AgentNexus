// features/al-app-factory/components/session-list.tsx
"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useTranslations, useLocale } from "next-intl";
import { formatDistanceToNow } from "date-fns";
import { de, enUS } from "date-fns/locale";
import { MessageSquare, MoreVertical, Share2, Archive, Pencil, Users, User as UserIcon } from "lucide-react";

interface SessionSummary {
    id: string;
    title: string;
    mode: "new" | "extend";
    is_shared: boolean;
    updated_at: string;
    owner_email: string | null;
}

type Tab = "mine" | "team";

export function SessionList() {
    const t = useTranslations("ALAppFactory.sidebar");
    const locale = useLocale();
    const params = useParams<{ sessionId?: string }>();
    const activeId = params?.sessionId;
    const router = useRouter();
    const [tab, setTab] = useState<Tab>("mine");
    const [rows, setRows] = useState<SessionSummary[]>([]);
    const [loading, setLoading] = useState(true);
    const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
    const [, startTransition] = useTransition();

    async function load() {
        setLoading(true);
        try {
            const res = await fetch(`/api/al-app-factory/sessions?scope=${tab}`, { cache: "no-store" });
            const j = await res.json();
            if (j.success) setRows(j.data);
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => { void load(); }, [tab]);

    async function onRename(id: string, currentTitle: string) {
        const next = prompt(t("renameAction"), currentTitle);
        if (!next || next === currentTitle) return;
        await fetch(`/api/al-app-factory/sessions/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title: next }),
        });
        setMenuOpenId(null);
        await load();
    }

    async function onToggleShare(id: string, current: boolean) {
        await fetch(`/api/al-app-factory/sessions/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ is_shared: !current }),
        });
        setMenuOpenId(null);
        await load();
    }

    async function onArchive(id: string) {
        if (!confirm(t("archiveAction") + "?")) return;
        await fetch(`/api/al-app-factory/sessions/${id}`, { method: "DELETE" });
        setMenuOpenId(null);
        if (activeId === id) startTransition(() => router.push("/al-app-factory"));
        await load();
    }

    const dfLocale = locale === "de" ? de : enUS;

    return (
        <div className="flex flex-col h-full">
            <div className="flex gap-1 p-2 border-b border-white/10">
                <button
                    onClick={() => setTab("mine")}
                    className={`flex-1 flex items-center justify-center gap-1.5 text-xs font-medium px-2 py-1.5 rounded transition ${tab === "mine" ? "bg-white/10 text-white" : "text-gray-400 hover:text-white"}`}
                >
                    <UserIcon className="w-3.5 h-3.5" /> {t("tabMine")}
                </button>
                <button
                    onClick={() => setTab("team")}
                    className={`flex-1 flex items-center justify-center gap-1.5 text-xs font-medium px-2 py-1.5 rounded transition ${tab === "team" ? "bg-white/10 text-white" : "text-gray-400 hover:text-white"}`}
                >
                    <Users className="w-3.5 h-3.5" /> {t("tabTeam")}
                </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {loading && (
                    <>
                        <div className="h-9 rounded bg-white/5 animate-pulse" />
                        <div className="h-9 rounded bg-white/5 animate-pulse" />
                        <div className="h-9 rounded bg-white/5 animate-pulse" />
                    </>
                )}
                {!loading && rows.length === 0 && (
                    <div className="text-xs text-gray-500 px-2 py-4 text-center">{t("empty")}</div>
                )}
                {!loading && rows.map(row => {
                    const isActive = activeId === row.id;
                    const menuOpen = menuOpenId === row.id;
                    const canEdit = tab === "mine";
                    return (
                        <div key={row.id} className={`relative group rounded transition ${isActive ? "bg-cyan-500/10 border border-cyan-500/30" : "hover:bg-white/5"}`}>
                            <Link href={`/al-app-factory/sessions/${row.id}`} className="flex items-start gap-2 px-2 py-2 min-h-[2.25rem]">
                                <MessageSquare className="w-4 h-4 mt-0.5 shrink-0 text-gray-400" />
                                <div className="flex-1 min-w-0">
                                    <div className="text-sm text-white truncate">{row.title}</div>
                                    <div className="text-[10px] text-gray-500 flex items-center gap-1.5">
                                        {formatDistanceToNow(new Date(row.updated_at), { addSuffix: true, locale: dfLocale })}
                                        {row.is_shared && <span className="px-1 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">{t("sharedBadge")}</span>}
                                    </div>
                                </div>
                            </Link>
                            {canEdit && (
                                <div className={`absolute right-1 top-1 transition ${menuOpen ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}>
                                    <button
                                        onClick={(e) => { e.stopPropagation(); e.preventDefault(); setMenuOpenId(menuOpen ? null : row.id); }}
                                        className="p-1 rounded hover:bg-white/10 text-gray-400 hover:text-white"
                                    >
                                        <MoreVertical className="w-4 h-4" />
                                    </button>
                                    {menuOpen && (
                                        <>
                                            {/* Click-outside catcher */}
                                            <div className="fixed inset-0 z-10" onClick={() => setMenuOpenId(null)} />
                                            <div className="absolute right-0 top-full mt-1 w-48 bg-slate-900 border border-white/10 rounded shadow-xl z-20">
                                                <button onClick={() => onRename(row.id, row.title)} className="flex items-center gap-2 w-full px-3 py-2 text-xs text-white hover:bg-white/5">
                                                    <Pencil className="w-3.5 h-3.5" /> {t("renameAction")}
                                                </button>
                                                <button onClick={() => onToggleShare(row.id, row.is_shared)} className="flex items-center gap-2 w-full px-3 py-2 text-xs text-white hover:bg-white/5">
                                                    <Share2 className="w-3.5 h-3.5" /> {row.is_shared ? t("unshareAction") : t("shareAction")}
                                                </button>
                                                <button onClick={() => onArchive(row.id)} className="flex items-center gap-2 w-full px-3 py-2 text-xs text-red-300 hover:bg-red-500/10">
                                                    <Archive className="w-3.5 h-3.5" /> {t("archiveAction")}
                                                </button>
                                            </div>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
