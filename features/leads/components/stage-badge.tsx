"use client";
import { useTranslations } from "next-intl";
import { stageByNum, type StageNum, type CloseReason } from "@/features/leads/lib/stages";

const COLOR_CLS: Record<string, string> = {
    slate: "bg-slate-800 text-slate-300 border-slate-600",
    sky: "bg-sky-900/50 text-sky-300 border-sky-700",
    cyan: "bg-cyan-900/50 text-cyan-300 border-cyan-700",
    teal: "bg-teal-900/50 text-teal-300 border-teal-700",
    indigo: "bg-indigo-900/50 text-indigo-300 border-indigo-700",
    violet: "bg-violet-900/50 text-violet-300 border-violet-700",
    fuchsia: "bg-fuchsia-900/50 text-fuchsia-300 border-fuchsia-700",
    emerald: "bg-emerald-900/50 text-emerald-300 border-emerald-700",
    amber: "bg-amber-900/50 text-amber-300 border-amber-700",
    rose: "bg-rose-900/50 text-rose-300 border-rose-700",
};

export function StageBadge({ stage, closeReason }: { stage: StageNum; closeReason?: CloseReason | null }) {
    const t = useTranslations("Leads.stages");
    const s = stageByNum(stage);
    const cls = COLOR_CLS[s.color] ?? COLOR_CLS.slate;
    const label = t(String(stage));
    const suffix = stage === 9 && closeReason ? ` · ${closeReason}` : "";
    return (
        <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${cls}`}>
            <span className="mr-1 font-mono opacity-60">{stage}</span>{label}{suffix}
        </span>
    );
}
