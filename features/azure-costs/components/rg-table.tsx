"use client";

import { formatMoney } from "../lib/format";
import type { CostRow } from "../lib/types";

interface Props {
    rows: CostRow[];
    currency: string;
    total: number;
}

export function ResourceGroupTable({ rows, currency, total }: Props) {
    return (
        <div className="border border-slate-800 bg-slate-900/40 p-5">
            <h3 className="text-sm font-semibold text-white mb-4">Aktueller Monat nach Resource Group</h3>
            <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-800">
                            <th className="py-2 pr-4 font-medium">Resource Group</th>
                            <th className="py-2 pr-4 font-medium text-right">Anteil</th>
                            <th className="py-2 pr-4 font-medium text-right">Kosten</th>
                            <th className="py-2 font-medium">Verteilung</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => {
                            const pct = total > 0 ? (row.cost / total) * 100 : 0;
                            const label = row.name === "(none)" ? "— (Subscription-level)" : row.name;
                            return (
                                <tr
                                    key={row.name}
                                    className="border-b border-slate-800/60 hover:bg-slate-800/30 transition-colors"
                                >
                                    <td className="py-2.5 pr-4 text-slate-200 font-mono text-xs">
                                        {label}
                                    </td>
                                    <td className="py-2.5 pr-4 text-right tabular-nums text-slate-400 text-xs">
                                        {pct.toFixed(1)} %
                                    </td>
                                    <td className="py-2.5 pr-4 text-right tabular-nums text-white">
                                        {formatMoney(row.cost, currency)}
                                    </td>
                                    <td className="py-2.5 min-w-[120px]">
                                        <div className="h-1.5 bg-slate-800 relative">
                                            <div
                                                className="absolute inset-y-0 left-0 bg-[#009cde]"
                                                style={{ width: `${Math.min(100, pct)}%` }}
                                            />
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                    <tfoot>
                        <tr className="border-t border-slate-700">
                            <td className="py-2.5 pr-4 text-xs uppercase tracking-wide text-slate-500">
                                Summe
                            </td>
                            <td />
                            <td className="py-2.5 pr-4 text-right font-bold text-white tabular-nums">
                                {formatMoney(total, currency)}
                            </td>
                            <td />
                        </tr>
                    </tfoot>
                </table>
            </div>
        </div>
    );
}
