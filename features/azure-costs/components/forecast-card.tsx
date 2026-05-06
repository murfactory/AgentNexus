"use client";

import { TrendingUp, ArrowUpRight, ArrowDownRight, Minus } from "lucide-react";
import { formatMoney, formatMonth } from "../lib/format";
import type { CostOverview } from "../lib/types";

interface ForecastMonth {
    month: string; // ISO 'YYYY-MM-01'
    amount: number;
    basis: string;
    isCurrent: boolean;
    deltaPct: number | null; // change vs. previous month in sequence
    previousLabel: string;
}

function computeForecast(overview: CostOverview): ForecastMonth[] {
    const now = new Date();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth(); // 0-indexed

    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const dayOfMonth = now.getUTCDate();

    const currentProjected =
        dayOfMonth > 0 ? (overview.mtd.total / dayOfMonth) * daysInMonth : overview.mtd.total;

    // Last completed month (drop the final MTD entry from the trend)
    const completedMonths = overview.monthlyTrend.slice(0, -1);
    const lastCompleted = completedMonths.length > 0 ? completedMonths[completedMonths.length - 1] : null;
    const lastCompletedLabel = lastCompleted ? formatMonth(lastCompleted.month) : "Vormonat";

    const results: ForecastMonth[] = [];

    // Current month — projected from MTD
    const currentMonthStr = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
    const currentDelta =
        lastCompleted && lastCompleted.cost > 0
            ? ((currentProjected - lastCompleted.cost) / lastCompleted.cost) * 100
            : null;
    results.push({
        month: currentMonthStr,
        amount: currentProjected,
        basis: `Hochrechnung (Tag ${dayOfMonth} / ${daysInMonth})`,
        isCurrent: true,
        deltaPct: currentDelta,
        previousLabel: lastCompletedLabel,
    });

    // Next 2 months — run-rate of current month carries forward
    for (let i = 1; i <= 2; i++) {
        const forecastDate = new Date(Date.UTC(year, month + i, 1));
        const prev = results[results.length - 1];
        const delta = prev.amount > 0 ? ((currentProjected - prev.amount) / prev.amount) * 100 : 0;
        results.push({
            month: forecastDate.toISOString().slice(0, 10),
            amount: currentProjected,
            basis: "Run-Rate aktueller Monat",
            isCurrent: false,
            deltaPct: delta,
            previousLabel: formatMonth(prev.month),
        });
    }

    return results;
}

function DeltaBadge({ pct, label }: { pct: number | null; label: string }) {
    if (pct === null) {
        return null;
    }
    const isFlat = Math.abs(pct) < 0.5;
    const isUp = pct > 0;
    const Icon = isFlat ? Minus : isUp ? ArrowUpRight : ArrowDownRight;
    const color = isFlat
        ? "text-slate-300 bg-slate-800/60 border-slate-700/60"
        : isUp
        ? "text-amber-300 bg-amber-950/40 border-amber-900/60"
        : "text-emerald-300 bg-emerald-950/40 border-emerald-900/60";
    const sign = isFlat ? "±" : isUp ? "+" : "";
    return (
        <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 border text-[11px] font-medium ${color}`}
            title={`vs. ${label}`}
        >
            <Icon className="w-3 h-3" />
            <span className="tabular-nums">
                {sign}
                {pct.toFixed(1)} %
            </span>
        </span>
    );
}

interface Props {
    overview: CostOverview;
}

export function ForecastCard({ overview }: Props) {
    const forecast = computeForecast(overview);
    const maxAmount = Math.max(...forecast.map((f) => f.amount), 1);

    return (
        <div className="border border-slate-800 bg-slate-900/40 p-5">
            <div className="flex items-center gap-2 mb-1">
                <TrendingUp className="w-4 h-4 text-[#009cde]" />
                <h3 className="text-sm font-semibold text-white">Forecast — nächste 3 Monate</h3>
            </div>
            <p className="text-xs text-slate-500 mb-5">
                Aktueller Monat: lineare Hochrechnung auf Basis MTD &middot; Folgemonate: Run-Rate
                des aktuellen Monats fortgeschrieben &middot; Δ in % jeweils zum Vormonat
            </p>

            <div className="grid grid-cols-3 gap-4">
                {forecast.map((item) => {
                    const pct = (item.amount / maxAmount) * 100;
                    return (
                        <div
                            key={item.month}
                            className={`p-4 border ${
                                item.isCurrent
                                    ? "border-[#009cde]/40 bg-[#009cde]/5"
                                    : "border-slate-800/60 bg-slate-800/20"
                            }`}
                        >
                            <div className="flex items-center justify-between mb-1 gap-2">
                                <div className="text-xs text-slate-400 truncate">
                                    {formatMonth(item.month)}
                                    {item.isCurrent && (
                                        <span className="ml-2 text-[#009cde]">lfd. Monat</span>
                                    )}
                                </div>
                                <DeltaBadge pct={item.deltaPct} label={item.previousLabel} />
                            </div>
                            <div className="text-2xl font-bold text-white tabular-nums">
                                {formatMoney(item.amount, overview.currency)}
                            </div>
                            <div className="mt-3 h-1.5 bg-slate-800">
                                <div
                                    className={`h-full transition-all ${
                                        item.isCurrent ? "bg-[#009cde]" : "bg-slate-500"
                                    }`}
                                    style={{ width: `${Math.min(100, pct)}%` }}
                                />
                            </div>
                            <div className="text-[10px] text-slate-500 mt-2">{item.basis}</div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
