'use client';
import { useTranslations } from 'next-intl';
import type { LicensingTotals } from '../lib/licensing';

function fmtCurrency(value: number | null, region: 'US' | 'DE'): string {
    if (value === null) return '—';
    const symbol = region === 'US' ? '$' : '€';
    if (value === 0) return `${symbol}0`;
    if (Math.abs(value) >= 1000) return `${symbol}${(value / 1000).toFixed(1)}k`;
    return `${symbol}${value.toFixed(0)}`;
}

interface BudgetPanelLicensingProps {
    totals: LicensingTotals;
    implementationTotal: number | null;
    region: 'US' | 'DE';
}

export function BudgetPanelLicensing({
    totals,
    implementationTotal,
    region,
}: BudgetPanelLicensingProps) {
    const t = useTranslations('Projektscoping.licensing');

    if (totals.lines.length === 0) return null;

    const showGrandTotal = implementationTotal !== null && totals.year_1_total > 0;

    return (
        <div className="space-y-2">
            {/* Licensing breakdown */}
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

            {/* Grand total: Implementation + Licenses */}
            {showGrandTotal && (
                <div className="rounded border border-emerald-700/60 bg-[#0f1419] p-3 text-sm">
                    <div className="mb-1.5 text-xs uppercase text-zinc-500">
                        {t('rightPanel.grandTotalLabel')}
                    </div>
                    <div className="flex items-center justify-between font-semibold text-emerald-400">
                        <span>{t('rightPanel.grandTotal')}</span>
                        <span>
                            {fmtCurrency(
                                (implementationTotal ?? 0) + totals.year_1_total,
                                region,
                            )}
                        </span>
                    </div>
                </div>
            )}
        </div>
    );
}
