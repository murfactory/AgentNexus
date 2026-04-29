"use client";

import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
} from "recharts";
import { formatMoney, formatMonth } from "../lib/format";
import type { MonthlyCostRow } from "../lib/types";

interface Props {
    data: MonthlyCostRow[];
    currency: string;
}

export function MonthlyTrendChart({ data, currency }: Props) {
    const chartData = data.map((d) => ({
        ...d,
        label: formatMonth(d.month),
    }));

    return (
        <div className="border border-slate-800 bg-slate-900/40 p-5">
            <h3 className="text-sm font-semibold text-white mb-1">Verlauf — letzte 12 Monate</h3>
            <p className="text-xs text-slate-500 mb-4">
                Aktueller Monat ist nur Month-to-Date und unvollständig.
            </p>
            <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                        <XAxis
                            dataKey="label"
                            stroke="#64748b"
                            tick={{ fontSize: 11 }}
                            tickLine={false}
                            axisLine={{ stroke: "#1e293b" }}
                        />
                        <YAxis
                            stroke="#64748b"
                            tick={{ fontSize: 11 }}
                            tickLine={false}
                            axisLine={{ stroke: "#1e293b" }}
                            tickFormatter={(v) => `${Math.round(v)}`}
                        />
                        <Tooltip
                            cursor={{ fill: "#1e293b66" }}
                            contentStyle={{
                                background: "#0f172a",
                                border: "1px solid #1e293b",
                                fontSize: 12,
                            }}
                            labelStyle={{ color: "#e2e8f0" }}
                            itemStyle={{ color: "#e2e8f0" }}
                            formatter={(value) => formatMoney(Number(value) || 0, currency)}
                        />
                        <Bar dataKey="cost" fill="#009cde" radius={[2, 2, 0, 0]} />
                    </BarChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
}
