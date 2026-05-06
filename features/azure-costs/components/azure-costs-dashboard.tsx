"use client";

import { useEffect, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { AlertTriangle, Loader2, RefreshCw, Shield } from "lucide-react";
import { usePageTitle } from "@/shared/components/page-title";
import { KpiCards } from "./kpi-cards";
import { MonthlyTrendChart } from "./monthly-trend-chart";
import { ServiceDonut } from "./service-donut";
import { ResourceGroupTable } from "./rg-table";
import { ThresholdsCard } from "./thresholds-card";
import { ForecastCard } from "./forecast-card";
import { formatDateTime } from "../lib/format";
import type { CostOverview } from "../lib/types";

export function AzureCostsDashboard() {
    usePageTitle("Azure Kosten");
    const router = useRouter();

    const [authorized, setAuthorized] = useState<boolean | null>(null);
    const [overview, setOverview] = useState<CostOverview | null>(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        fetch("/api/workspace/me/tiles")
            .then((res) => (res.ok ? res.json() : null))
            .then(async (data) => {
                if (cancelled) return;
                const isAdmin = data?.role === "admin";
                setAuthorized(isAdmin);
                if (isAdmin) {
                    await loadOverview(false);
                } else {
                    setLoading(false);
                }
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

    async function loadOverview(force: boolean) {
        if (force) setRefreshing(true);
        else setLoading(true);
        setError(null);
        try {
            const res = await fetch("/api/azure-costs", {
                method: force ? "POST" : "GET",
            });
            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                throw new Error(body.error || `HTTP ${res.status}`);
            }
            const data: CostOverview = await res.json();
            setOverview(data);
        } catch (err: any) {
            setError(err?.message || "Unbekannter Fehler");
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }

    if (authorized === null || loading) {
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
                        Du benötigst Admin-Rechte um die Azure-Kosten einzusehen.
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
        <div className="text-white p-6 space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-xl font-bold flex items-center gap-2">
                        <span className="text-[#009cde]">€</span> Azure Kosten
                    </h1>
                    <p className="text-sm text-slate-400 mt-1">
                        Übersicht der laufenden Cloud-Kosten — gecacht für 1 Stunde, manuelle
                        Aktualisierung jederzeit möglich.
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    {overview && (
                        <span className="text-xs text-slate-500">
                            Stand: {formatDateTime(overview.fetchedAt)}
                            {overview.stale && (
                                <span className="ml-2 text-amber-400">
                                    (Cache — Refresh fehlgeschlagen)
                                </span>
                            )}
                        </span>
                    )}
                    <button
                        onClick={() => loadOverview(true)}
                        disabled={refreshing}
                        className="flex items-center gap-2 px-3 py-1.5 bg-[#009cde] hover:bg-[#007eb4] text-white text-sm font-medium transition-colors disabled:opacity-50"
                    >
                        <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
                        Aktualisieren
                    </button>
                </div>
            </header>

            {error && (
                <div className="border border-rose-900/60 bg-rose-950/30 p-4 flex items-start gap-3">
                    <AlertTriangle className="h-5 w-5 text-rose-400 flex-shrink-0 mt-0.5" />
                    <div>
                        <div className="font-semibold text-rose-200">Fehler beim Laden</div>
                        <div className="text-xs text-rose-300/80 mt-1 font-mono">{error}</div>
                        <p className="text-xs text-slate-400 mt-2">
                            Prüfe ob <code className="text-slate-300">AZURE_SUBSCRIPTION_ID</code>{" "}
                            gesetzt ist und die Identity die Rolle{" "}
                            <code className="text-slate-300">Cost Management Reader</code> auf der
                            Subscription hat.
                        </p>
                    </div>
                </div>
            )}

            {overview && (
                <>
                    <KpiCards overview={overview} />

                    <MonthlyTrendChart
                        data={overview.monthlyTrend}
                        currency={overview.currency}
                    />

                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                        <ServiceDonut
                            rows={overview.mtd.byService}
                            currency={overview.currency}
                            total={overview.mtd.total}
                        />
                        <ResourceGroupTable
                            rows={overview.mtd.byResourceGroup}
                            currency={overview.currency}
                            total={overview.mtd.total}
                        />
                    </div>

                    <ForecastCard overview={overview} />

                    <ThresholdsCard currencyLabel={overview.currency === "EUR" ? "€" : overview.currency} />

                    <div className="text-[11px] text-slate-600 text-right">
                        Subscription: <span className="font-mono">{overview.subscriptionId}</span>
                    </div>
                </>
            )}
        </div>
    );
}
