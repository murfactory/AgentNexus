'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ScopingProjectLicense } from '../lib/types';
import type { UpdateLicenseBody } from '../lib/api-client';

const DEBOUNCE_MS = 500;

function fmtCurrency(value: number | null, region: 'US' | 'DE'): string {
    if (value === null) return '—';
    const symbol = region === 'US' ? '$' : '€';
    if (value === 0) return `${symbol}0`;
    if (Math.abs(value) >= 1000) return `${symbol}${(value / 1000).toFixed(1)}k`;
    return `${symbol}${value.toFixed(0)}`;
}

interface LicenseRowProps {
    license: ScopingProjectLicense;
    region: 'US' | 'DE';
    disabled?: boolean;
    onPatch: (lineId: number, patch: UpdateLicenseBody) => void;
    onDelete: (lineId: number) => void;
}

export function LicenseRow({ license, region, disabled, onPatch, onDelete }: LicenseRowProps) {
    const t = useTranslations('Projektscoping.licensing');

    const isCustom = license.catalog_license_id === null;
    const effectivePrice = license.unit_price_override ?? license.catalog_unit_price ?? 0;
    const isOverride =
        !isCustom &&
        license.unit_price_override !== null &&
        license.unit_price_override !== license.catalog_unit_price;

    // --- local state for debounced inputs ---
    const [qtyStr, setQtyStr] = useState(String(license.qty));
    const [priceStr, setPriceStr] = useState(String(effectivePrice));
    const [customName, setCustomName] = useState(license.custom_name ?? '');
    const [cycle, setCycle] = useState(license.billing_cycle);

    // Stale-sync: when parent updates license (e.g. after server rollback), reset locals
    useEffect(() => { setQtyStr(String(license.qty)); }, [license.qty]);
    useEffect(() => {
        setPriceStr(String(license.unit_price_override ?? license.catalog_unit_price ?? 0));
    }, [license.unit_price_override, license.catalog_unit_price]);
    useEffect(() => { setCustomName(license.custom_name ?? ''); }, [license.custom_name]);
    useEffect(() => { setCycle(license.billing_cycle); }, [license.billing_cycle]);

    // Debounce qty
    useEffect(() => {
        const parsed = parseInt(qtyStr, 10);
        if (isNaN(parsed) || parsed === license.qty) return;
        const timer = setTimeout(() => onPatch(license.id, { qty: parsed }), DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [qtyStr, license.id, license.qty, onPatch]);

    // Debounce price
    useEffect(() => {
        if (priceStr === '') return; // handled separately on blur
        const parsed = parseFloat(priceStr);
        if (isNaN(parsed)) return;
        const currentOverride = license.unit_price_override;
        const catalogPrice = license.catalog_unit_price ?? 0;
        // no-op when parsed equals current effective to avoid loops
        if (parsed === (currentOverride ?? catalogPrice)) return;
        const timer = setTimeout(
            () => onPatch(license.id, { unit_price_override: parsed }),
            DEBOUNCE_MS,
        );
        return () => clearTimeout(timer);
    }, [priceStr, license.id, license.unit_price_override, license.catalog_unit_price, onPatch]);

    // Debounce custom name
    useEffect(() => {
        if (!isCustom) return;
        const trimmed = customName.trim();
        if (trimmed === (license.custom_name ?? '')) return;
        const timer = setTimeout(() => onPatch(license.id, { custom_name: trimmed }), DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [customName, isCustom, license.id, license.custom_name, onPatch]);

    function handleCycleChange(e: React.ChangeEvent<HTMLSelectElement>) {
        const val = e.target.value as 'monthly' | 'one_time';
        setCycle(val);
        onPatch(license.id, { billing_cycle: val });
    }

    function handlePriceBlur() {
        // If user cleared the field on a catalog row → reset override
        if (priceStr === '' && !isCustom) {
            onPatch(license.id, { unit_price_override: null });
            setPriceStr(String(license.catalog_unit_price ?? 0));
        }
    }

    function handleDelete() {
        if (!confirm(t('deleteConfirm'))) return;
        onDelete(license.id);
    }

    const lineTotal = parseInt(qtyStr, 10) * parseFloat(priceStr || '0');
    const formattedTotal = isNaN(lineTotal)
        ? '—'
        : cycle === 'monthly'
        ? `${fmtCurrency(lineTotal, region)}/${t('cycle.monthly')}`
        : fmtCurrency(lineTotal, region);

    return (
        <tr className="border-b border-[#2d3136] text-sm last:border-0">
            {/* Name */}
            <td className="py-1.5 pr-2 text-left">
                <div className="flex items-center gap-1.5">
                    {isCustom && (
                        <span className="rounded bg-amber-400/10 px-1 py-0.5 text-[10px] font-medium text-amber-400">
                            {t('customLabel')}
                        </span>
                    )}
                    {isCustom ? (
                        <input
                            type="text"
                            value={customName}
                            disabled={disabled}
                            onChange={e => setCustomName(e.target.value)}
                            className="min-w-0 flex-1 rounded bg-[#2d3136] px-1.5 py-0.5 text-sm text-zinc-100 disabled:opacity-50"
                        />
                    ) : (
                        <span className="text-zinc-200">{license.catalog_name}</span>
                    )}
                </div>
            </td>

            {/* Qty */}
            <td className="py-1.5 pr-2 text-center">
                <input
                    type="number"
                    min={0}
                    value={qtyStr}
                    disabled={disabled}
                    onChange={e => setQtyStr(e.target.value)}
                    className="w-14 rounded bg-[#2d3136] px-1.5 py-0.5 text-right text-sm text-zinc-100 disabled:opacity-50"
                />
            </td>

            {/* Price */}
            <td className="py-1.5 pr-2 text-right">
                <div className="flex items-center justify-end gap-1">
                    <input
                        type="number"
                        min={0}
                        step={0.01}
                        value={priceStr}
                        disabled={disabled}
                        onChange={e => setPriceStr(e.target.value)}
                        onBlur={handlePriceBlur}
                        className={`w-20 rounded bg-[#2d3136] px-1.5 py-0.5 text-right text-sm disabled:opacity-50 ${
                            isOverride ? 'text-amber-400' : 'text-zinc-100'
                        }`}
                    />
                    {isOverride && (
                        <span className="text-[10px] text-amber-400">{t('overrideHint')}</span>
                    )}
                </div>
            </td>

            {/* Cycle */}
            <td className="py-1.5 pr-2 text-center">
                <select
                    value={cycle}
                    disabled={disabled || !isCustom}
                    onChange={handleCycleChange}
                    className="rounded bg-[#2d3136] px-1.5 py-0.5 text-sm text-zinc-100 disabled:opacity-50"
                >
                    <option value="monthly">{t('cycle.monthly')}</option>
                    <option value="one_time">{t('cycle.one_time')}</option>
                </select>
            </td>

            {/* Total */}
            <td className="py-1.5 pr-2 text-right text-zinc-300">{formattedTotal}</td>

            {/* Delete */}
            <td className="py-1.5 text-center">
                <button
                    onClick={handleDelete}
                    disabled={disabled}
                    title={t('delete')}
                    className="rounded p-1 text-zinc-500 hover:text-red-400 disabled:opacity-50"
                >
                    ⋯
                </button>
            </td>
        </tr>
    );
}
