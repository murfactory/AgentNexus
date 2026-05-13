'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ScopingProjectLicense } from '../lib/types';
import type { LicensingTotals } from '../lib/licensing';
import type { CreateLicenseBody, UpdateLicenseBody } from '../lib/api-client';
import { LicenseRow } from './license-row';
import { LicenseCatalogPicker } from './license-catalog-picker';

function fmtCurrency(value: number | null, region: 'US' | 'DE'): string {
    if (value === null) return '—';
    const symbol = region === 'US' ? '$' : '€';
    if (value === 0) return `${symbol}0`;
    if (Math.abs(value) >= 1000) return `${symbol}${(value / 1000).toFixed(1)}k`;
    return `${symbol}${value.toFixed(0)}`;
}

interface LicenseSectionProps {
    licenses: ScopingProjectLicense[];
    totals: LicensingTotals;
    region: 'US' | 'DE';
    disabled?: boolean;
    onAdd: (body: CreateLicenseBody) => void;
    onPatch: (lineId: number, patch: UpdateLicenseBody) => void;
    onDelete: (lineId: number) => void;
}

export function LicenseSection({
    licenses,
    totals,
    region,
    disabled,
    onAdd,
    onPatch,
    onDelete,
}: LicenseSectionProps) {
    const t = useTranslations('Projektscoping.licensing');
    const [pickerOpen, setPickerOpen] = useState(false);

    function handlePickFromCatalog(catalogLicenseId: number) {
        onAdd({ kind: 'catalog', catalog_license_id: catalogLicenseId, qty: 1, unit_price_override: null });
    }

    function handleAddCustom() {
        onAdd({
            kind: 'custom',
            custom_name: 'Custom',
            qty: 1,
            unit_price_override: 0,
            billing_cycle: 'monthly',
        });
    }

    const summary =
        licenses.length === 0
            ? t('summaryEmpty')
            : t('summary', {
                n: licenses.length,
                yearly: fmtCurrency(totals.total_annual, region),
                oneTime: fmtCurrency(totals.total_one_time, region),
            });

    return (
        <div className="rounded border border-emerald-700 bg-[#1a1d21]">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-emerald-700/40 px-4 py-3">
                <span className="text-sm font-medium text-emerald-400">{t('title')}</span>
                <span className="text-xs text-zinc-400">{summary}</span>
            </div>

            {/* Body */}
            <div className="px-4 py-3">
                {licenses.length === 0 ? (
                    <p className="py-4 text-center text-sm text-zinc-500">{t('empty')}</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b border-[#2d3136] text-xs text-zinc-500">
                                    <th className="pb-1.5 pr-2 text-left font-normal">{t('table.name')}</th>
                                    <th className="pb-1.5 pr-2 text-center font-normal">{t('table.qty')}</th>
                                    <th className="pb-1.5 pr-2 text-right font-normal">{t('table.price')}</th>
                                    <th className="pb-1.5 pr-2 text-center font-normal">{t('table.cycle')}</th>
                                    <th className="pb-1.5 pr-2 text-right font-normal">{t('table.total')}</th>
                                    <th className="pb-1.5 text-center font-normal">{t('table.actions')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {licenses.map(l => (
                                    <LicenseRow
                                        key={l.id}
                                        license={l}
                                        region={region}
                                        disabled={disabled}
                                        onPatch={onPatch}
                                        onDelete={onDelete}
                                    />
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Footer */}
            {!disabled && (
                <div className="flex gap-2 border-t border-[#2d3136] px-4 py-2">
                    <button
                        onClick={() => setPickerOpen(true)}
                        className="rounded border border-[#2d3136] px-2.5 py-1 text-xs text-emerald-400 hover:bg-emerald-900/20"
                    >
                        {t('addFromCatalog')}
                    </button>
                    <button
                        onClick={handleAddCustom}
                        className="rounded border border-[#2d3136] px-2.5 py-1 text-xs text-zinc-300 hover:bg-[#2d3136]"
                    >
                        {t('addCustom')}
                    </button>
                </div>
            )}

            <LicenseCatalogPicker
                open={pickerOpen}
                onClose={() => setPickerOpen(false)}
                onPick={handlePickFromCatalog}
                region={region}
            />
        </div>
    );
}
