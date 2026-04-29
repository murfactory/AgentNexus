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
                            const label = row.name === "(none)" ? "Zentrale Dienste (z.B. GitHub, Lizenzen)" : row.name;
                            return (
                                <tr
                                    key={row.name}
                                    className="border-b border-slate-800/60 hover:bg-slate-800/30 transition-colors group relative cursor-default"
                                >
                                    <td className="py-2.5 pr-4 text-slate-200 font-mono text-xs relative">
                                        <div className="flex items-center gap-2">
                                            {label}
                                            {row.services && row.services.length > 0 && (
                                                <span className="text-slate-500 text-[10px] bg-slate-800/80 px-1.5 py-0.5 rounded cursor-help">Info</span>
                                            )}
                                        </div>
                                        
                                        {row.services && row.services.length > 0 && (
                                            <div className="absolute left-0 top-full mt-0 w-72 bg-slate-800 border border-slate-600 rounded-md p-3 shadow-2xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-20">
                                                <div className="text-[10px] font-semibold text-slate-400 uppercase mb-2">Enthaltene Dienste ({row.services.length})</div>
                                                <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto pr-1 custom-scrollbar">
                                                    {row.services.map(s => (
                                                        <div key={s.name} className="flex justify-between items-center text-xs">
                                                            <span className="text-slate-300 truncate mr-2" title={s.name}>{s.name}</span>
                                                            <span className="text-slate-400 whitespace-nowrap tabular-nums">{formatMoney(s.cost, currency)}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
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
