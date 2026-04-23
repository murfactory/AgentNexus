"use client";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Lock, ChevronDown, ChevronRight } from "lucide-react";
import { STAGES, type StageNum, type CloseReason } from "@/features/leads/lib/stages";
import type { LeadListItem } from "@/features/leads/lib/types";
import { StageChangeDialog } from "./stage-change-dialog";

const STAGE_BORDER: Record<string, string> = {
    slate: "border-slate-700",
    sky: "border-sky-800",
    cyan: "border-cyan-800",
    teal: "border-teal-800",
    indigo: "border-indigo-800",
    violet: "border-violet-800",
    fuchsia: "border-fuchsia-800",
    emerald: "border-emerald-800",
    amber: "border-amber-800",
    rose: "border-rose-800",
};

export function LeadKanban({ leads, onStageChange }: {
    leads: LeadListItem[];
    onStageChange: (leadId: string, toStage: StageNum, closeReason: CloseReason | null) => Promise<void>;
}) {
    const t = useTranslations("Leads");
    const [collapsed, setCollapsed] = useState<Set<number>>(new Set([7, 8, 9]));
    const [dragging, setDragging] = useState<string | null>(null);
    const [pendingClose, setPendingClose] = useState<{ leadId: string; currentStage: StageNum } | null>(null);

    const columns = useMemo(() => {
        const buckets: Record<number, LeadListItem[]> = {};
        for (const s of STAGES) buckets[s.num] = [];
        for (const l of leads) {
            if (buckets[l.stage] !== undefined) buckets[l.stage].push(l);
        }
        return buckets;
    }, [leads]);

    async function handleDrop(toStage: StageNum) {
        if (!dragging) return;
        const leadId = dragging;
        setDragging(null);
        const lead = leads.find(l => l.id === leadId);
        if (!lead || lead.stage === toStage) return;

        if (toStage === 9) {
            setPendingClose({ leadId, currentStage: lead.stage });
            return;
        }
        await onStageChange(leadId, toStage, null);
    }

    function toggleColumn(num: number) {
        setCollapsed(prev => {
            const next = new Set(prev);
            if (next.has(num)) next.delete(num); else next.add(num);
            return next;
        });
    }

    return (
        <div className="overflow-x-auto pb-4">
            <div className="flex gap-3 min-w-max">
                {STAGES.map(s => {
                    const bucket = columns[s.num] ?? [];
                    const isCollapsed = collapsed.has(s.num);
                    const borderCls = STAGE_BORDER[s.color] ?? STAGE_BORDER.slate;
                    return (
                        <section
                            key={s.num}
                            onDragOver={(e) => { e.preventDefault(); }}
                            onDrop={() => handleDrop(s.num as StageNum)}
                            className={`flex-shrink-0 rounded-xl border ${borderCls} bg-[#1a1d21]/50 ${isCollapsed ? "w-16" : "w-72"} transition-[width] duration-200`}
                        >
                            <header
                                onClick={() => toggleColumn(s.num)}
                                className="cursor-pointer px-3 py-2 flex items-center justify-between border-b border-[#2d3136] hover:bg-white/[0.02] transition-colors"
                            >
                                <div className="flex items-center gap-1.5 min-w-0">
                                    {isCollapsed ? <ChevronRight className="w-3.5 h-3.5 text-white/60 flex-shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 text-white/60 flex-shrink-0" />}
                                    <span className="font-mono text-xs text-white/60 flex-shrink-0">{s.num}</span>
                                    {!isCollapsed && <span className="text-xs font-semibold text-white truncate">{t(`stages.${s.num}`)}</span>}
                                </div>
                                <span className="text-xs text-white/60 font-mono flex-shrink-0 bg-white/5 px-1.5 rounded">{bucket.length}</span>
                            </header>
                            {!isCollapsed && (
                                <div className="p-2 space-y-2 min-h-[200px]">
                                    {bucket.map(l => (
                                        <KanbanCard
                                            key={l.id}
                                            lead={l}
                                            onDragStart={() => setDragging(l.id)}
                                            onDragEnd={() => setDragging(null)}
                                        />
                                    ))}
                                </div>
                            )}
                        </section>
                    );
                })}
            </div>

            {pendingClose && (
                <StageChangeDialog
                    open={true}
                    currentStage={9}
                    onClose={() => setPendingClose(null)}
                    onConfirm={async (stage, reason) => {
                        await onStageChange(pendingClose.leadId, stage, reason);
                        setPendingClose(null);
                    }}
                />
            )}
        </div>
    );
}

function KanbanCard({ lead, onDragStart, onDragEnd }: {
    lead: LeadListItem;
    onDragStart: () => void;
    onDragEnd: () => void;
}) {
    return (
        <Link
            href={`/leads/${lead.id}`}
            draggable
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            className="block rounded-md border border-[#2d3136] bg-[#0F1629] p-2.5 text-xs space-y-1 hover:border-blue-500/50 hover:bg-blue-500/5 transition-colors cursor-grab active:cursor-grabbing"
        >
            <div className="flex items-start justify-between gap-1.5">
                <span className="text-white font-medium truncate flex-1">{lead.company_name}</span>
                {lead.is_private && <Lock className="w-3 h-3 text-slate-500 flex-shrink-0" />}
            </div>
            {lead.primary_contact_name && (
                <div className="text-white/70 truncate">{lead.primary_contact_name}</div>
            )}
            <div className="flex items-center justify-between gap-2 text-[10px] text-white/50">
                <span className="truncate">{lead.industry || "—"}</span>
                <span className="font-mono flex-shrink-0">{lead.owner_name.split(" ")[0]}</span>
            </div>
        </Link>
    );
}
