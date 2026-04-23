"use client";
import { useTranslations } from "next-intl";
import { stageByNum, type StageNum, type CloseReason } from "@/features/leads/lib/stages";

const COLOR_CLS: Record<string, string> = {
    slate: "bg-slate-500/15 text-slate-200 border-slate-400/40",
    sky: "bg-sky-500/15 text-sky-200 border-sky-400/40",
    cyan: "bg-cyan-500/15 text-cyan-200 border-cyan-400/40",
    teal: "bg-teal-500/15 text-teal-200 border-teal-400/40",
    indigo: "bg-indigo-500/15 text-indigo-200 border-indigo-400/40",
    violet: "bg-violet-500/15 text-violet-200 border-violet-400/40",
    fuchsia: "bg-fuchsia-500/15 text-fuchsia-200 border-fuchsia-400/40",
    emerald: "bg-emerald-500/15 text-emerald-200 border-emerald-400/40",
    amber: "bg-amber-500/15 text-amber-200 border-amber-400/40",
    rose: "bg-rose-500/15 text-rose-200 border-rose-400/40",
};

export function StageBadge({ stage, closeReason }: { stage: StageNum; closeReason?: CloseReason | null }) {
    const t = useTranslations("Leads.stages");
    const s = stageByNum(stage);
    const cls = COLOR_CLS[s.color] ?? COLOR_CLS.slate;
    const label = t(String(stage));
    const suffix = stage === 9 && closeReason ? ` · ${closeReason}` : "";
    return (
        <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${cls}`}>
            <span className="mr-1 font-mono opacity-70">{stage}</span>{label}{suffix}
        </span>
    );
}
