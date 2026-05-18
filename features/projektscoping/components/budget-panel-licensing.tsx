'use client';
import { useTranslations } from 'next-intl';
import type { LicensingTotals } from '../lib/licensing';
import { fmtCurrency } from '../lib/format';

interface BudgetPanelLicensingProps {
    totals: LicensingTotals;
    region: 'US' | 'DE';
}

export function BudgetPanelLicensing({
    totals,
    region,
}: BudgetPanelLicensingProps) {
    const t = useTranslations('Projektscoping.licensing');

    if (totals.lines.length === 0) return null;

    return (
        <div className="rounded border border-[#2d3136] bg-[#0f1419] p-3 text-sm">
            <div className="mb-2 text-xs uppercase text-zinc-500">{t('rightPanel.title')}</div>

            {totals.total_monthly > 0 && (
                <div className="flex items-center justify-between py-0.5 text-zinc-300">
                    <span>{t('rightPanel.monthly')}</span>
                    <span>{fmtCurrency(totals.total_monthly, region)}</span>
                </div>
            )}
            {totals.total_annual > 0 && (
                <div className="flex items-center justify-between py-0.5 text-zinc-300">
                    <span>{t('rightPanel.annual')}</span>
                    <span>{fmtCurrency(totals.total_annual, region)}</span>
                </div>
            )}
            {totals.total_one_time > 0 && (
                <div className="flex items-center justify-between py-0.5 text-zinc-300">
                    <span>{t('rightPanel.oneTime')}</span>
                    <span>{fmtCurrency(totals.total_one_time, region)}</span>
                </div>
            )}

            <div className="mt-2 flex items-center justify-between border-t border-[#2d3136] pt-2 font-medium text-emerald-400">
                <span>{t('rightPanel.year1')}</span>
                <span>{fmtCurrency(totals.year_1_total, region)}</span>
            </div>
        </div>
    );
}
