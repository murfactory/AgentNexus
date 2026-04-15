'use client';

import React from 'react';
import { Container, Euro } from 'lucide-react';

interface CostIndicatorProps {
    totalCost: number;           // EUR, from workspace
    activeExecutions: number;    // currently running ACI containers
    executionCount: number;      // total executions so far
}

const COST_COLORS = {
    low: 'text-emerald-400',     // < 0.10
    medium: 'text-amber-400',    // 0.10 - 1.00
    high: 'text-red-400',        // > 1.00
};

function getCostColor(cost: number): string {
    if (cost < 0.10) return COST_COLORS.low;
    if (cost <= 1.00) return COST_COLORS.medium;
    return COST_COLORS.high;
}

function formatCost(cost: number): string {
    if (cost < 0.01) return cost.toFixed(4);
    if (cost < 1) return cost.toFixed(3);
    return cost.toFixed(2);
}

export function CostIndicator({ totalCost, activeExecutions, executionCount }: CostIndicatorProps) {
    const costColor = getCostColor(totalCost);

    return (
        <div
            className="flex items-center gap-2 text-[10px]"
            title={`${executionCount} Execution${executionCount !== 1 ? 's' : ''}, ~\u20AC${formatCost(totalCost)} total`}
        >
            {/* Active ACI containers */}
            {activeExecutions > 0 && (
                <span className="flex items-center gap-1 text-cyan-400">
                    <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500" />
                    </span>
                    <Container className="w-3 h-3" />
                    {activeExecutions} ACI active
                </span>
            )}

            {activeExecutions > 0 && (
                <span className="text-slate-700">|</span>
            )}

            {/* Cost display */}
            <span className={`flex items-center gap-1 ${costColor}`}>
                <Euro className="w-3 h-3" />
                ~{'\u20AC'}{formatCost(totalCost)}
            </span>
        </div>
    );
}
