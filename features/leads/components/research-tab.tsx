"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/shared/components/ui/button";
import { Loader2, Sparkles, AlertCircle, RefreshCcw } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { DeepResearchPayload } from "@/features/leads/lib/deep-research";

type ReportMeta = {
    id: string;
    status: "queued" | "running" | "done" | "failed";
    model: string | null;
    error_message: string | null;
    generated_at: string;
};

type ReportFull = ReportMeta & {
    structured_json: string | null;
    narrative_md: string | null;
};

export function ResearchTab({ leadId, canEdit }: { leadId: string; canEdit: boolean }) {
    const t = useTranslations("Leads");
    const [reports, setReports] = useState<ReportMeta[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [selectedFull, setSelectedFull] = useState<ReportFull | null>(null);
    const [loadingList, setLoadingList] = useState(true);
    const [starting, setStarting] = useState(false);
    const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const loadList = useCallback(async () => {
        setLoadingList(true);
        try {
            const res = await fetch(`/api/leads/${leadId}/research`);
            if (res.ok) {
                const data = await res.json();
                const list = data.reports ?? [];
                setReports(list);
                if (!selectedId && list.length > 0) setSelectedId(list[0].id);
            }
        } finally {
            setLoadingList(false);
        }
    }, [leadId, selectedId]);

    useEffect(() => { loadList(); }, [loadList]);

    const loadSelected = useCallback(async () => {
        if (!selectedId) { setSelectedFull(null); return; }
        const res = await fetch(`/api/leads/${leadId}/research/${selectedId}`);
        if (res.ok) setSelectedFull(await res.json());
    }, [leadId, selectedId]);

    useEffect(() => { loadSelected(); }, [loadSelected]);

    // Poll while selected report is queued/running.
    useEffect(() => {
        if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
        if (selectedFull && (selectedFull.status === "queued" || selectedFull.status === "running")) {
            pollRef.current = setInterval(() => {
                loadSelected();
                loadList();
            }, 3000);
        }
        return () => { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; } };
    }, [selectedFull?.status, loadSelected, loadList]);

    async function startResearch() {
        setStarting(true);
        try {
            const res = await fetch(`/api/leads/${leadId}/research`, { method: "POST" });
            if (res.ok) {
                const data = await res.json();
                setSelectedId(data.report_id);
                await loadList();
            }
        } finally {
            setStarting(false);
        }
    }

    if (loadingList) {
        return <div className="flex items-center gap-2 text-slate-400"><Loader2 className="w-4 h-4 animate-spin" />Loading…</div>;
    }

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
                <h2 className="text-lg font-semibold text-white">{t("tabs.research")}</h2>
                {canEdit && (
                    <Button size="sm" onClick={startResearch} disabled={starting} className="border-blue-500/40 text-blue-300 hover:border-blue-500 hover:bg-blue-500/10 hover:text-blue-200" variant="outline">
                        {starting ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 mr-1.5" />}
                        {t("research.startNew")}
                    </Button>
                )}
            </div>

            {reports.length === 0 ? (
                <p className="text-slate-400 text-sm">{t("research.empty")}</p>
            ) : (
                <div className="grid grid-cols-12 gap-4">
                    <aside className="col-span-12 md:col-span-3 space-y-2">
                        {reports.map(r => (
                            <button
                                key={r.id}
                                onClick={() => setSelectedId(r.id)}
                                className={`w-full text-left rounded-md border p-2 text-xs transition-colors ${
                                    r.id === selectedId
                                        ? "border-blue-500/60 bg-blue-500/10 text-blue-200"
                                        : "border-[#2d3136] bg-[#1a1d21] text-white/80 hover:border-white/20 hover:bg-white/[0.03]"
                                }`}
                            >
                                <div className="flex items-center justify-between">
                                    <time className="font-mono">{new Date(r.generated_at).toLocaleDateString()}</time>
                                    <StatusPill status={r.status} />
                                </div>
                                <div className="text-[11px] opacity-60 mt-0.5">{r.model ?? "—"}</div>
                            </button>
                        ))}
                    </aside>
                    <div className="col-span-12 md:col-span-9">
                        {selectedFull ? <ReportView report={selectedFull} onRetry={startResearch} canRetry={canEdit} /> : <p className="text-slate-500 text-sm">…</p>}
                    </div>
                </div>
            )}
        </div>
    );
}

function StatusPill({ status }: { status: ReportMeta["status"] }) {
    const colors: Record<string, string> = {
        queued: "bg-slate-800 text-slate-300",
        running: "bg-sky-900/50 text-sky-300 animate-pulse",
        done: "bg-emerald-900/50 text-emerald-300",
        failed: "bg-rose-900/50 text-rose-300",
    };
    return <span className={`text-[10px] px-1.5 py-0.5 rounded ${colors[status] ?? colors.queued}`}>{status}</span>;
}

function ReportView({ report, onRetry, canRetry }: { report: ReportFull; onRetry: () => void; canRetry: boolean }) {
    const t = useTranslations("Leads.research");
    if (report.status === "queued" || report.status === "running") {
        return (
            <div className="rounded-md border border-[#2d3136] bg-[#1a1d21] p-8 text-center space-y-3">
                <Loader2 className="w-8 h-8 mx-auto text-sky-400 animate-spin" />
                <p className="text-slate-300">{t("generating")}</p>
                <p className="text-slate-500 text-xs">{t("generatingHint")}</p>
            </div>
        );
    }
    if (report.status === "failed") {
        return (
            <div className="rounded-md border border-rose-900/40 bg-rose-950/20 p-6 space-y-3">
                <div className="flex items-center gap-2 text-rose-300"><AlertCircle className="w-5 h-5" /><span className="font-semibold">{t("failed")}</span></div>
                <p className="text-rose-200 text-xs font-mono">{report.error_message ?? "Unknown error"}</p>
                {canRetry && (
                    <Button size="sm" variant="outline" onClick={onRetry} className="border-rose-900/50">
                        <RefreshCcw className="w-3.5 h-3.5 mr-1.5" />{t("retry")}
                    </Button>
                )}
            </div>
        );
    }

    let structured: DeepResearchPayload | null = null;
    try {
        structured = report.structured_json ? JSON.parse(report.structured_json) : null;
    } catch {
        structured = null;
    }

    return (
        <div className="space-y-4">
            {structured && <StructuredGrid data={structured} />}
            {report.narrative_md && (
                <div className="prose prose-invert max-w-none rounded-md border border-[#2d3136] bg-[#1a1d21] p-6">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{report.narrative_md}</ReactMarkdown>
                </div>
            )}
            {structured && structured.sources.length > 0 && (
                <div className="rounded-md border border-[#2d3136] bg-[#1a1d21] p-4">
                    <h3 className="text-sm font-semibold text-white mb-2">{t("sources")}</h3>
                    <ul className="space-y-1 text-sm">
                        {structured.sources.map((s, i) => (
                            <li key={i}>
                                <a href={s.url} target="_blank" rel="noreferrer" className="text-blue-400 hover:text-blue-300 break-all">{s.title || s.url}</a>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}

function StructuredGrid({ data }: { data: DeepResearchPayload }) {
    const t = useTranslations("Leads.research");
    return (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Card title={t("cards.company")}>
                <Row label="Branche" value={data.firma.branche} />
                <Row label="Mitarbeiter" value={data.firma.mitarbeiter} />
                <Row label="Umsatz" value={data.firma.umsatz_range} />
                <Row label="HQ" value={data.firma.hq} />
                <Row label="International" value={data.firma.internationalitaet} />
            </Card>
            <Card title={t("cards.erp")}>
                <Row label="Vendor" value={data.erp_status.vermuteter_vendor} />
                <Row label="Digitalisierung" value={data.erp_status.digitalisierungsgrad} />
                {data.erp_status.signale.length > 0 && (
                    <div className="mt-2">
                        <div className="text-xs text-white/60 mb-1">Signale</div>
                        <ul className="text-xs text-white/80 space-y-0.5 list-disc list-inside">
                            {data.erp_status.signale.slice(0, 5).map((s, i) => <li key={i}>{s}</li>)}
                        </ul>
                    </div>
                )}
            </Card>
            <Card title={t("cards.opportunity")}>
                {data.rsm_opportunity.angle.length > 0 ? (
                    <ul className="text-xs text-white/80 space-y-1 list-disc list-inside">
                        {data.rsm_opportunity.angle.slice(0, 4).map((a, i) => <li key={i}><span className="text-white font-medium">{a.thema}:</span> {a.begruendung}</li>)}
                    </ul>
                ) : <span className="text-xs text-white/50">—</span>}
            </Card>
        </div>
    );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <div className="rounded-md border border-[#2d3136] bg-[#1a1d21] p-3 space-y-1">
            <h3 className="text-xs font-semibold text-white/70 uppercase tracking-wider">{title}</h3>
            {children}
        </div>
    );
}

function Row({ label, value }: { label: string; value: string | null | undefined }) {
    return (
        <div className="flex justify-between gap-2 text-xs">
            <span className="text-white/60">{label}</span>
            <span className="text-white/90 text-right">{value || "—"}</span>
        </div>
    );
}
