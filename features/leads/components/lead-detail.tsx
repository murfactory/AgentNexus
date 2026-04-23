"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { Button } from "@/shared/components/ui/button";
import { Loader2, Trash2, Lock, LockOpen, ExternalLink } from "lucide-react";
import { StageBadge } from "./stage-badge";
import { StageChangeDialog } from "./stage-change-dialog";
import { OverviewTab } from "./overview-tab";
import { ContactsTab } from "./contacts-tab";
import { NotesTab } from "./notes-tab";
import { HistoryTab } from "./history-tab";
import { ResearchTab } from "./research-tab";
import type { LeadDetail as LeadDetailType } from "@/features/leads/lib/types";
import type { StageNum, CloseReason } from "@/features/leads/lib/stages";

export function LeadDetail({ leadId }: { leadId: string }) {
    const t = useTranslations("Leads");
    const router = useRouter();
    const [lead, setLead] = useState<LeadDetailType | null>(null);
    const [loading, setLoading] = useState(true);
    const [notFoundState, setNotFoundState] = useState(false);
    const [stageDialog, setStageDialog] = useState(false);
    const [me, setMe] = useState<{ id: number; role: string } | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [leadRes, meRes] = await Promise.all([
                fetch(`/api/leads/${leadId}`),
                fetch(`/api/workspace/me`),
            ]);
            if (leadRes.status === 404) { setNotFoundState(true); return; }
            if (leadRes.ok) setLead(await leadRes.json());
            if (meRes.ok) {
                const m = await meRes.json();
                setMe({ id: m.id, role: m.role });
            }
        } finally { setLoading(false); }
    }, [leadId]);
    useEffect(() => { load(); }, [load]);

    async function changeStage(to: StageNum, reason: CloseReason | null) {
        const res = await fetch(`/api/leads/${leadId}/stage`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ to_stage: to, close_reason: reason }),
        });
        if (res.ok) {
            setStageDialog(false);
            await load();
        }
    }

    async function togglePrivate() {
        if (!lead) return;
        await fetch(`/api/leads/${leadId}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ is_private: !lead.is_private }),
        });
        await load();
    }

    async function onDelete() {
        if (!confirm(t("actions.confirmDelete"))) return;
        const res = await fetch(`/api/leads/${leadId}`, { method: "DELETE" });
        if (res.ok) router.push("/leads");
    }

    if (loading) return <div className="flex items-center gap-2 text-slate-400"><Loader2 className="w-4 h-4 animate-spin" />Loading…</div>;
    if (notFoundState || !lead) return <div className="text-slate-400">{t("history.notFound")}</div>;

    const canEdit = !!me && (me.role === "admin" || me.id === lead.owner_user_id);

    return (
        <div className="space-y-6">
            <div className="flex items-start justify-between gap-4">
                <div className="space-y-2 min-w-0 flex-1">
                    <h1 className="text-3xl font-bold text-white truncate">{lead.company_name}</h1>
                    {lead.website && (
                        <a href={lead.website} target="_blank" rel="noreferrer" className="text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 text-sm">
                            {lead.website}<ExternalLink className="w-3 h-3" />
                        </a>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                            onClick={() => canEdit && setStageDialog(true)}
                            disabled={!canEdit}
                            className={canEdit ? "cursor-pointer" : "cursor-default"}
                            aria-label={t("actions.changeStage")}
                        >
                            <StageBadge stage={lead.stage} closeReason={lead.close_reason} />
                        </button>
                        <span className="text-white/60 text-sm">Owner: <span className="text-white/90">{lead.owner_name}</span></span>
                        {canEdit && (
                            <Button size="sm" variant="ghost" onClick={togglePrivate} className="text-white/60 hover:text-white">
                                {lead.is_private ? <Lock className="w-3.5 h-3.5 mr-1" /> : <LockOpen className="w-3.5 h-3.5 mr-1" />}
                                {t("actions.markPrivate")}
                            </Button>
                        )}
                    </div>
                </div>
                {canEdit && (
                    <Button variant="outline" size="icon" onClick={onDelete} className="text-rose-400 hover:text-rose-300 border-rose-900/50 hover:bg-rose-500/10" aria-label={t("actions.deleteLead")}>
                        <Trash2 className="w-4 h-4" />
                    </Button>
                )}
            </div>

            <Tabs defaultValue="overview">
                <TabsList>
                    <TabsTrigger value="overview">{t("tabs.overview")}</TabsTrigger>
                    <TabsTrigger value="contacts">{t("tabs.contacts")}</TabsTrigger>
                    <TabsTrigger value="notes">{t("tabs.notes")}</TabsTrigger>
                    <TabsTrigger value="research">{t("tabs.research")}</TabsTrigger>
                    <TabsTrigger value="history">{t("tabs.history")}</TabsTrigger>
                </TabsList>
                <TabsContent value="overview" className="pt-4"><OverviewTab lead={lead} canEdit={canEdit} onReload={load} /></TabsContent>
                <TabsContent value="contacts" className="pt-4"><ContactsTab leadId={lead.id} canEdit={canEdit} /></TabsContent>
                <TabsContent value="notes" className="pt-4"><NotesTab lead={lead} canEdit={canEdit} /></TabsContent>
                <TabsContent value="research" className="pt-4"><ResearchTab leadId={lead.id} canEdit={canEdit} /></TabsContent>
                <TabsContent value="history" className="pt-4"><HistoryTab history={lead.stage_history} /></TabsContent>
            </Tabs>

            {stageDialog && (
                <StageChangeDialog
                    open={stageDialog}
                    currentStage={lead.stage}
                    onClose={() => setStageDialog(false)}
                    onConfirm={changeStage}
                />
            )}
        </div>
    );
}
