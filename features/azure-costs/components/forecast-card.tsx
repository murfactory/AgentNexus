"use client";

import { TrendingUp } from "lucide-react";
import { formatMoney, formatMonth } from "../lib/format";
import type { CostOverview } from "../lib/types";

interface ForecastMonth {
    month: string; // ISO 'YYYY-MM-01'
    amount: number;
    basis: string;
    isCurrent: boolean;
}

function computeForecast(overview: CostOverview): ForecastMonth[] {
    const now = new Date();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth(); // 0-indexed

    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const dayOfMonth = now.getUTCDate();

    const currentProjected =
        dayOfMonth > 0 ? (overview.mtd.total / dayOfMonth) * daysInMonth : overview.mtd.total;

    // Last 3 completed months (exclude current MTD entry which is last in the trend array)
    const completedMonths = overview.monthlyTrend.slice(0, -1).slice(-3);
    const baseline =
        completedMonths.length > 0
            ? completedMonths.reduce((sum, m) => sum + m.cost, 0) / completedMonths.length
            : currentProjected;

    const results: ForecastMonth[] = [];

    // Current month projected
    const currentMonthStr = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
    results.push({
        month: currentMonthStr,
        amount: currentProjected,
        basis: `Hochrechnung (Tag ${dayOfMonth} / ${daysInMonth})`,
        isCurrent: true,
    });

    // Next 2 months based on trailing average
    for (let i = 1; i <= 2; i++) {
        const forecastDate = new Date(Date.UTC(year, month + i, 1));
        results.push({
            month: forecastDate.toISOString().slice(0, 10),
            amount: baseline,
            basis: `auf Basis der letzten ${completedMonths.length} Monate`,
            isCurrent: false,
        });
    }

    return results;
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
                Aktueller Monat: lineare Hochrechnung auf Basis MTD &middot; Folgemonate: Ø der
                letzten abgeschlossenen Monate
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
                            <div className="text-xs text-slate-400 mb-1">
                                {formatMonth(item.month)}
                                {item.isCurrent && (
                                    <span className="ml-2 text-[#009cde]">lfd. Monat</span>
                                )}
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
