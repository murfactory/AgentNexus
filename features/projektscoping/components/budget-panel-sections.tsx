'use client';
import { useTranslations } from 'next-intl';
import type { BudgetResult } from '../lib/budget';

function fmtCurrency(value: number | null, region: 'US' | 'DE'): string {
    if (value === null) return '—';
    const symbol = region === 'US' ? '$' : '€';
    if (value === 0) return `${symbol}0`;
    if (Math.abs(value) >= 1000) return `${symbol}${(value / 1000).toFixed(1)}k`;
    return `${symbol}${value.toFixed(0)}`;
}

export function BudgetPanelSections({
    result,
    region,
}: {
    result: BudgetResult;
    region: 'US' | 'DE';
}) {
    const t = useTranslations('Projektscoping.budget');

    return (
        <div className="rounded border border-[#2d3136] bg-[#0f1419] p-3 text-sm">
            <div className="mb-2 text-xs uppercase text-zinc-500">{t('sections')}</div>
            {result.sections.map(s => (
                <div key={s.catalog_section_id} className="flex items-center justify-between py-0.5">
                    <span className={s.days === 0 ? 'text-zinc-500' : 'text-zinc-100'}>{s.section_name}</span>
                    <span className={s.days === 0 ? 'text-zinc-500' : 'text-zinc-100'}>
                        {s.days === 0 ? '—' : `${s.days}d · ${fmtCurrency(s.cost, region)}`}
                    </span>
                </div>
            ))}

            <div className="mt-3 border-t border-[#2d3136] pt-2">
                <div className="flex items-center justify-between font-medium text-white">
                    <span>{t('subtotal')}</span>
                    <span>{result.subtotal_days}d · {fmtCurrency(result.subtotal_cost, region)}</span>
                </div>
                <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>{t('adminFee')}</span>
                    <span>+{fmtCurrency(result.admin_fee_amt, region)}</span>
                </div>
                <div className="mt-1 flex items-center justify-between font-medium text-emerald-400">
                    <span>{t('total')}</span>
                    <span>{fmtCurrency(result.total_cost, region)}</span>
                </div>
            </div>
        </div>
    );
}
