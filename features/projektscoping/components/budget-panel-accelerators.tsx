'use client';
import { useTranslations } from 'next-intl';
import type { AcceleratorsTotals } from '../lib/accelerators';
import { fmtCurrency } from '../lib/format';

interface BudgetPanelAcceleratorsProps {
    totals: AcceleratorsTotals;
    region: 'US' | 'DE';
}

export function BudgetPanelAccelerators({
    totals,
    region,
}: BudgetPanelAcceleratorsProps) {
    const t = useTranslations('Projektscoping.accelerators');

    if (totals.lines.length === 0) return null;

    const discountAmount = totals.lines.reduce(
        (s, l) => s + l.monthly_price * totals.discount_pct,
        0,
    );

    return (
        <div className="rounded border border-[#2d3136] bg-[#0f1419] p-3 text-sm">
            <div className="mb-2 text-xs uppercase text-zinc-500">{t('rightPanel.title')}</div>

            {totals.lines.map(line => (
                <div key={line.catalog_item_id} className="flex items-center justify-between py-0.5 text-zinc-300">
                    <span>{line.name}</span>
                    <span>{fmtCurrency(line.monthly_line, region)}{t('monthlySuffix')}</span>
                </div>
            ))}

            <div className="mt-2 border-t border-[#2d3136] pt-2">
                <div className="flex items-center justify-between py-0.5 font-medium text-white">
                    <span>{t('rightPanel.subtotal')}</span>
                    <span>{fmtCurrency(totals.total_monthly, region)}/mo</span>
                </div>

                {totals.discount_pct > 0 && (
                    <div className="flex items-center justify-between py-0.5 text-xs text-zinc-400">
                        <span>{t('rightPanel.discount', { pct: Math.round(totals.discount_pct * 100) })}</span>
                        <span>-{fmtCurrency(discountAmount, region)}</span>
                    </div>
                )}

                <div className="mt-1 flex items-center justify-between font-medium text-emerald-400">
                    <span>{t('rightPanel.annual')}</span>
                    <span>{fmtCurrency(totals.total_annual, region)}</span>
                </div>
            </div>
        </div>
    );
}
