'use client';
import { useTranslations } from 'next-intl';
import type { ModificationsTotals } from '../lib/modifications';
import { fmtCurrency } from '../lib/format';

interface BudgetPanelTechnicalProps {
    totals: ModificationsTotals;
    adminFeePct: number;
    region: 'US' | 'DE';
    dayRate: number | null;
}

export function BudgetPanelTechnical({
    totals,
    adminFeePct,
    region,
    dayRate,
}: BudgetPanelTechnicalProps) {
    const t = useTranslations('Projektscoping.technical.rightPanel');

    if (totals.total_days === 0) return null;

    const subtotalCost = totals.total_cost;
    const adminFeeAmt = subtotalCost === null ? null : subtotalCost * adminFeePct;
    const totalTechnical = subtotalCost === null || adminFeeAmt === null
        ? null
        : subtotalCost + adminFeeAmt;

    const typeLabels: Record<string, string> = {
        modification: t('modifications'),
        integration: t('integrations'),
        customization: t('customizations'),
        configuration: t('configurations'),
    };

    const typeEntries = Object.entries(totals.by_type).filter(([, days]) => days > 0);

    return (
        <div className="rounded border border-[#2d3136] bg-[#0f1419] p-3 text-sm">
            <div className="mb-2 text-xs uppercase text-zinc-500">{t('title')}</div>

            {typeEntries.map(([type, days]) => {
                const cost = dayRate === null ? null : days * dayRate;
                return (
                    <div key={type} className="flex items-center justify-between py-0.5 text-zinc-300">
                        <span>{typeLabels[type] ?? type}</span>
                        <span>{days}d · {fmtCurrency(cost, region)}</span>
                    </div>
                );
            })}

            <div className="mt-2 border-t border-[#2d3136] pt-2">
                <div className="flex items-center justify-between py-0.5 font-medium text-white">
                    <span>{t('subtotal')}</span>
                    <span>{totals.total_days}d · {fmtCurrency(subtotalCost, region)}</span>
                </div>
                <div className="flex items-center justify-between py-0.5 text-xs text-zinc-400">
                    <span>{t('adminFee', { pct: Math.round(adminFeePct * 100) })}</span>
                    <span>+{fmtCurrency(adminFeeAmt, region)}</span>
                </div>
                <div className="mt-1 flex items-center justify-between font-medium text-emerald-400">
                    <span>{t('total')}</span>
                    <span>{fmtCurrency(totalTechnical, region)}</span>
                </div>
            </div>
        </div>
    );
}
