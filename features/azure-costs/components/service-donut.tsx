"use client";

import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { colorFor, formatMoney, topNWithRest } from "../lib/format";
import type { CostRow } from "../lib/types";

interface Props {
    rows: CostRow[];
    currency: string;
    total: number;
    title?: string;
}

export function ServiceDonut({ rows, currency, total, title = "Aktueller Monat nach Service" }: Props) {
    const data = topNWithRest(rows.filter((r) => r.cost > 0), 14);

    return (
        <div className="border border-slate-800 bg-slate-900/40 p-6">
            <h3 className="text-sm font-semibold text-white mb-6">{title}</h3>
            <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-8 items-center">
                <div className="h-[380px] relative">
                    <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                            <Pie
                                data={data}
                                dataKey="cost"
                                nameKey="name"
                                cx="50%"
                                cy="50%"
                                innerRadius={100}
                                outerRadius={170}
                                paddingAngle={1}
                                stroke="#0B1120"
                                strokeWidth={2}
                            >
                                {data.map((_, idx) => (
                                    <Cell key={idx} fill={colorFor(idx)} />
                                ))}
                            </Pie>
                            <Tooltip
                                contentStyle={{
                                    background: "#0f172a",
                                    border: "1px solid #1e293b",
                                    fontSize: 13,
                                }}
                                labelStyle={{ color: "#e2e8f0" }}
                                itemStyle={{ color: "#e2e8f0" }}
                                formatter={(value) => formatMoney(Number(value) || 0, currency)}
                            />
                        </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                        <span className="text-xs uppercase text-slate-500 tracking-wide">Gesamt</span>
                        <span className="text-2xl font-bold text-white mt-1">{formatMoney(total, currency)}</span>
                    </div>
                </div>
                <ul className="space-y-2.5">
                    {data.map((row, idx) => {
                        const pct = total > 0 ? (row.cost / total) * 100 : 0;
                        return (
                            <li key={row.name} className="flex items-center gap-3 text-sm">
                                <span
                                    className="h-3 w-3 flex-shrink-0"
                                    style={{ background: colorFor(idx) }}
                                />
                                <span className="flex-1 truncate text-slate-200">{row.name}</span>
                                <span className="tabular-nums text-slate-400 w-14 text-right">
                                    {pct.toFixed(1)} %
                                </span>
                                <span className="tabular-nums text-white w-24 text-right font-medium">
                                    {formatMoney(row.cost, currency)}
                                </span>
                            </li>
                        );
                    })}
                </ul>
            </div>
        </div>
    );
}
