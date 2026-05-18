'use client';
import { useTranslations } from 'next-intl';
import { fmtCurrency } from '../lib/format';

interface BudgetPanelGrandTotalProps {
    // Already includes scope + modifications + admin fee (from computeBudget).
    implementationPlusTechnical: number | null;
    acceleratorsAnnual: number;
    licensingYear1: number;
    region: 'US' | 'DE';
}

export function BudgetPanelGrandTotal({
    implementationPlusTechnical,
    acceleratorsAnnual,
    licensingYear1,
    region,
}: BudgetPanelGrandTotalProps) {
    const t = useTranslations('Projektscoping.accelerators.rightPanel');

    const impl = implementationPlusTechnical ?? 0;
    const acc = acceleratorsAnnual;
    const lic = licensingYear1;
    const total = impl + acc + lic;

    if (total <= 0) return null;

    return (
        <div className="rounded border border-emerald-700/60 bg-[#0f1419] p-3 text-sm">
            <div className="mb-1.5 text-xs uppercase text-zinc-500">
                {t('grandTotalLabel')}
            </div>
            <div className="flex items-center justify-between font-semibold text-emerald-400">
                <span>{t('grandTotal')}</span>
                <span>{fmtCurrency(total, region)}</span>
            </div>
        </div>
    );
}
