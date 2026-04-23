"use client";
import { useTranslations } from "next-intl";
import type { LeadStageHistoryEntry } from "@/features/leads/lib/types";

export function HistoryTab({ history }: { history: LeadStageHistoryEntry[] }) {
    const t = useTranslations("Leads");
    if (history.length === 0) return <p className="text-slate-400">{t("history.empty")}</p>;
    return (
        <ol className="space-y-2">
            {history.map(h => (
                <li key={h.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-[#2d3136] bg-[#1a1d21] px-3 py-2 text-sm">
                    <time className="text-white/50 font-mono text-xs">{new Date(h.changed_at).toLocaleString()}</time>
                    <span className="text-white font-medium">{h.changed_by_name ?? `User #${h.changed_by}`}</span>
                    <span className="text-white/40">·</span>
                    {h.from_stage === null ? (
                        <span className="text-white/70">{t("history.created")} (→ {h.to_stage} {t(`stages.${h.to_stage}`)})</span>
                    ) : (
                        <span className="text-white/70">
                            {h.from_stage} {t(`stages.${h.from_stage}`)} → {h.to_stage} {t(`stages.${h.to_stage}`)}
                            {h.close_reason && <span className="ml-1 text-rose-400">({h.close_reason})</span>}
                        </span>
                    )}
                </li>
            ))}
        </ol>
    );
}
