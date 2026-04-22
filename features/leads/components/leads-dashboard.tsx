"use client";
import { useEffect, useState, useCallback } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Input } from "@/shared/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { Button } from "@/shared/components/ui/button";
import { Loader2, Lock, List, LayoutGrid } from "lucide-react";
import { StageBadge } from "./stage-badge";
import { NewLeadModal } from "./new-lead-modal";
import { LeadKanban } from "./lead-kanban";
import type { LeadListItem } from "@/features/leads/lib/types";
import { STAGES, type StageNum, type CloseReason } from "@/features/leads/lib/stages";

export function LeadsDashboard() {
    const t = useTranslations("Leads");
    const [leads, setLeads] = useState<LeadListItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [stage, setStage] = useState<string>("all");
    const [owner, setOwner] = useState<string>("me");
    const [q, setQ] = useState("");
    const [showNewModal, setShowNewModal] = useState(false);
    const [view, setView] = useState<"list" | "kanban">("list");

    async function handleStageChange(leadId: string, toStage: StageNum, closeReason: CloseReason | null) {
        const res = await fetch(`/api/leads/${leadId}/stage`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ to_stage: toStage, close_reason: closeReason }),
        });
        if (res.ok) {
            setLeads(prev => prev.map(l => l.id === leadId ? { ...l, stage: toStage, close_reason: closeReason } : l));
        }
    }

    const load = useCallback(async () => {
        setLoading(true);
        const sp = new URLSearchParams();
        if (stage !== "all") sp.set("stage", stage);
        if (owner !== "all") sp.set("owner", owner);
        if (q.trim()) sp.set("q", q.trim());
        try {
            const res = await fetch(`/api/leads?${sp.toString()}`);
            if (res.ok) {
                const data = await res.json();
                setLeads(data.leads ?? []);
            } else {
                setLeads([]);
            }
        } finally {
            setLoading(false);
        }
    }, [stage, owner, q]);

    useEffect(() => { load(); }, [stage, owner, load]);
    useEffect(() => {
        const h = setTimeout(() => { load(); }, 300);
        return () => clearTimeout(h);
    }, [q, load]);

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex rounded-md border border-[#2d3136] bg-[#1a1d21] p-0.5">
                    <button
                        onClick={() => setView("list")}
                        aria-pressed={view === "list"}
                        className={`px-3 py-1 text-xs rounded inline-flex items-center gap-1.5 transition ${view === "list" ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"}`}
                    >
                        <List className="w-3.5 h-3.5" />{t("view.list")}
                    </button>
                    <button
                        onClick={() => setView("kanban")}
                        aria-pressed={view === "kanban"}
                        className={`px-3 py-1 text-xs rounded inline-flex items-center gap-1.5 transition ${view === "kanban" ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"}`}
                    >
                        <LayoutGrid className="w-3.5 h-3.5" />{t("view.kanban")}
                    </button>
                </div>
                {view === "list" && (
                    <Select value={stage} onValueChange={setStage}>
                        <SelectTrigger className="w-[200px]"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">{t("filters.allStages")}</SelectItem>
                            {STAGES.map(s => (
                                <SelectItem key={s.num} value={String(s.num)}>{s.num} · {t(`stages.${s.num}`)}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                )}
                <Select value={owner} onValueChange={setOwner}>
                    <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value="me">{t("filters.myLeads")}</SelectItem>
                        <SelectItem value="all">{t("filters.allOwners")}</SelectItem>
                    </SelectContent>
                </Select>
                <Input
                    className="max-w-xs"
                    placeholder={t("filters.search")}
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                />
                <div className="flex-1" />
                <Button onClick={() => setShowNewModal(true)}>{t("actions.newLead")}</Button>
            </div>

            {loading ? (
                <div className="flex items-center gap-2 text-slate-400"><Loader2 className="w-4 h-4 animate-spin" />Loading…</div>
            ) : leads.length === 0 ? (
                <div className="rounded-xl border border-[#2d3136] bg-[#1a1d21] p-8 text-center">
                    <h3 className="text-white text-lg font-semibold">{t("empty.title")}</h3>
                    <p className="mt-2 text-slate-400">{t("empty.body")}</p>
                </div>
            ) : view === "kanban" ? (
                <LeadKanban leads={leads} onStageChange={handleStageChange} />
            ) : (
                <div className="overflow-x-auto rounded-xl border border-[#2d3136] bg-[#1a1d21]">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-900/40 text-slate-400">
                            <tr>
                                <th className="text-left px-4 py-2">{t("fields.companyName")}</th>
                                <th className="text-left px-4 py-2">{t("fields.stage")}</th>
                                <th className="text-left px-4 py-2">{t("fields.owner")}</th>
                                <th className="text-left px-4 py-2">{t("fields.primaryContact")}</th>
                                <th className="text-left px-4 py-2">{t("fields.industry")}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {leads.map(l => (
                                <tr key={l.id} className="border-t border-[#2d3136] hover:bg-slate-900/30 transition">
                                    <td className="px-4 py-2">
                                        <Link href={`/leads/${l.id}`} className="text-white hover:text-lime-300 font-medium flex items-center gap-2">
                                            {l.company_name}
                                            {l.is_private && <Lock className="w-3 h-3 text-slate-500" aria-label="privat" />}
                                        </Link>
                                    </td>
                                    <td className="px-4 py-2"><StageBadge stage={l.stage} closeReason={l.close_reason} /></td>
                                    <td className="px-4 py-2 text-slate-300">{l.owner_name}</td>
                                    <td className="px-4 py-2 text-slate-300">{l.primary_contact_name ?? "—"}</td>
                                    <td className="px-4 py-2 text-slate-400">{l.industry ?? "—"}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {showNewModal && (
                <NewLeadModal
                    open={showNewModal}
                    onClose={() => setShowNewModal(false)}
                    onCreated={() => { setShowNewModal(false); load(); }}
                />
            )}
        </div>
    );
}
