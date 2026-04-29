"use client";

import { TrendingUp, TrendingDown, Calendar, Wallet } from "lucide-react";
import { formatMoney } from "../lib/format";
import type { CostOverview } from "../lib/types";

interface Props {
    overview: CostOverview;
}

export function KpiCards({ overview }: Props) {
    const { mtd, previousMonth, deltaPct, currency } = overview;
    const deltaPositive = deltaPct !== null && deltaPct >= 0;

    return (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <KpiCard
                icon={<Wallet className="h-4 w-4 text-[#009cde]" />}
                label="Aktueller Monat (MTD)"
                value={formatMoney(mtd.total, currency)}
                subtitle={`${mtd.byService.length} Services aktiv`}
            />
            <KpiCard
                icon={<Calendar className="h-4 w-4 text-slate-400" />}
                label="Vormonat (komplett)"
                value={formatMoney(previousMonth.total, currency)}
                subtitle={`${previousMonth.byService.length} Services`}
            />
            <KpiCard
                icon={
                    deltaPct === null ? (
                        <TrendingUp className="h-4 w-4 text-slate-400" />
                    ) : deltaPositive ? (
                        <TrendingUp className="h-4 w-4 text-rose-400" />
                    ) : (
                        <TrendingDown className="h-4 w-4 text-emerald-400" />
                    )
                }
                label="Δ vs. Vormonat"
                value={
                    deltaPct === null
                        ? "—"
                        : `${deltaPositive ? "+" : ""}${deltaPct.toFixed(1)} %`
                }
                subtitle={
                    deltaPct === null
                        ? "Vormonat war 0"
                        : deltaPositive
                          ? "höher als Vormonat"
                          : "niedriger als Vormonat"
                }
                accent={deltaPct === null ? "neutral" : deltaPositive ? "negative" : "positive"}
            />
        </div>
    );
}

interface KpiCardProps {
    icon: React.ReactNode;
    label: string;
    value: string;
    subtitle: string;
    accent?: "positive" | "negative" | "neutral";
}

function KpiCard({ icon, label, value, subtitle, accent = "neutral" }: KpiCardProps) {
    const valueColor =
        accent === "positive"
            ? "text-emerald-400"
            : accent === "negative"
              ? "text-rose-400"
              : "text-white";

    return (
        <div className="border border-slate-800 bg-slate-900/40 p-5">
            <div className="flex items-center justify-between">
                <span className="text-xs uppercase tracking-wide text-slate-400">{label}</span>
                {icon}
            </div>
            <div className={`mt-3 text-2xl font-bold ${valueColor}`}>{value}</div>
            <div className="mt-1 text-xs text-slate-500">{subtitle}</div>
        </div>
    );
}
