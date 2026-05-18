'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

const DEBOUNCE_MS = 500;

interface InputsState {
    day_rate: number | null;
    admin_fee_pct: number;
    complexity_companies: number;
    complexity_industry: number;
    complexity_entity_type: number;
    accelerator_discount_pct?: number;
}

export function BudgetPanelInputs({
    initial,
    region,
    disabled,
    onCommit,
}: {
    initial: InputsState;
    region: 'US' | 'DE';
    disabled?: boolean;
    onCommit: (patch: Partial<InputsState>) => void;
}) {
    const t = useTranslations('Projektscoping.budget');
    const tAcc = useTranslations('Projektscoping.accelerators');
    const currency = region === 'US' ? 'USD' : 'EUR';

    const [dayRate, setDayRate] = useState(initial.day_rate?.toString() ?? '');
    const [adminFee, setAdminFee] = useState((initial.admin_fee_pct * 100).toString());
    const [companies, setCompanies] = useState(initial.complexity_companies.toString());
    const [industry, setIndustry] = useState(initial.complexity_industry.toString());
    const [entityType, setEntityType] = useState(initial.complexity_entity_type.toString());
    const [accDiscount, setAccDiscount] = useState(((initial.accelerator_discount_pct ?? 0) * 100).toString());

    useEffect(() => {
        const parsed = dayRate === '' ? null : parseFloat(dayRate);
        if (parsed !== null && isNaN(parsed)) return;
        if (parsed === initial.day_rate) return;
        const timer = setTimeout(() => onCommit({ day_rate: parsed }), DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [dayRate, initial.day_rate, onCommit]);

    useEffect(() => {
        const parsed = parseFloat(adminFee);
        if (isNaN(parsed)) return;
        const pct = parsed / 100;
        if (pct === initial.admin_fee_pct) return;
        const timer = setTimeout(() => onCommit({ admin_fee_pct: pct }), DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [adminFee, initial.admin_fee_pct, onCommit]);

    useEffect(() => {
        const parsed = parseFloat(companies);
        if (isNaN(parsed) || parsed === initial.complexity_companies) return;
        const timer = setTimeout(() => onCommit({ complexity_companies: parsed }), DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [companies, initial.complexity_companies, onCommit]);

    useEffect(() => {
        const parsed = parseFloat(industry);
        if (isNaN(parsed) || parsed === initial.complexity_industry) return;
        const timer = setTimeout(() => onCommit({ complexity_industry: parsed }), DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [industry, initial.complexity_industry, onCommit]);

    useEffect(() => {
        const parsed = parseFloat(entityType);
        if (isNaN(parsed) || parsed === initial.complexity_entity_type) return;
        const timer = setTimeout(() => onCommit({ complexity_entity_type: parsed }), DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [entityType, initial.complexity_entity_type, onCommit]);

    useEffect(() => {
        const parsed = parseFloat(accDiscount);
        if (isNaN(parsed)) return;
        const pct = parsed / 100;
        if (pct === (initial.accelerator_discount_pct ?? 0)) return;
        const timer = setTimeout(() => onCommit({ accelerator_discount_pct: pct }), DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [accDiscount, initial.accelerator_discount_pct, onCommit]);

    const compositeNum = parseFloat(companies) * parseFloat(industry) * parseFloat(entityType);
    const composite = Number.isFinite(compositeNum) ? compositeNum.toFixed(2) : '—';

    const inputCls = 'w-20 rounded bg-[#2d3136] px-2 py-1 text-right text-sm text-white disabled:opacity-50';

    return (
        <div className="rounded border border-[#2d3136] bg-[#0f1419] p-3 text-sm">
            <div className="mb-2 flex items-center justify-between">
                <span className="text-zinc-400">{t('dayRate')}</span>
                <div className="flex items-center gap-1">
                    <input
                        type="number"
                        value={dayRate}
                        disabled={disabled}
                        placeholder={t('dayRatePlaceholder')}
                        onChange={e => setDayRate(e.target.value)}
                        className={inputCls}
                    />
                    <span className="text-xs text-zinc-500">{currency}</span>
                </div>
            </div>

            <div className="my-2 text-xs uppercase text-zinc-500">{t('complexity')}</div>
            <div className="mb-1 flex items-center justify-between">
                <span className="text-zinc-400">{t('companies')}</span>
                <input type="number" step="0.1" min="0.01" value={companies} disabled={disabled} onChange={e => setCompanies(e.target.value)} className={inputCls} />
            </div>
            <div className="mb-1 flex items-center justify-between">
                <span className="text-zinc-400">{t('industry')}</span>
                <input type="number" step="0.1" min="0.01" value={industry} disabled={disabled} onChange={e => setIndustry(e.target.value)} className={inputCls} />
            </div>
            <div className="mb-1 flex items-center justify-between">
                <span className="text-zinc-400">{t('entityType')}</span>
                <input type="number" step="0.1" min="0.01" value={entityType} disabled={disabled} onChange={e => setEntityType(e.target.value)} className={inputCls} />
            </div>
            <div className="mb-2 flex items-center justify-between text-xs text-zinc-500">
                <span>{t('composite')}</span>
                <span>{composite}</span>
            </div>

            <div className="flex items-center justify-between">
                <span className="text-zinc-400">{t('adminFee')}</span>
                <div className="flex items-center gap-1">
                    <input type="number" step="0.5" value={adminFee} disabled={disabled} onChange={e => setAdminFee(e.target.value)} className={inputCls} />
                    <span className="text-xs text-zinc-500">%</span>
                </div>
            </div>

            <div className="mt-2 flex items-center justify-between">
                <span className="text-zinc-400">{tAcc('discount')}</span>
                <div className="flex items-center gap-1">
                    <input type="number" step="1" min="0" max="50" value={accDiscount} disabled={disabled} onChange={e => setAccDiscount(e.target.value)} className={inputCls} />
                    <span className="text-xs text-zinc-500">%</span>
                </div>
            </div>
        </div>
    );
}
