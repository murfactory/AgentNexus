'use client';
import { useTranslations } from 'next-intl';
import type { SummaryBucket } from '../lib/summary';
import { fmtCurrency } from '../lib/format';

interface Props {
    buckets: SummaryBucket[];
    subtotal: number | null;
    adminFeeAmt: number | null;
    total: number | null;
    adminFeePct: number;
    region: 'US' | 'DE';
}

export function SummaryTableOnetime({ buckets, subtotal, adminFeeAmt, total, adminFeePct, region }: Props) {
    const t = useTranslations('Projektscoping.summary');

    if (total === null) {
        return (
            <div className="rounded border border-amber-700/40 bg-[#1a1d21] p-4 text-sm text-amber-300">
                {t('emptyHint')}
            </div>
        );
    }

    return (
        <div className="rounded border border-[#2d3136] bg-[#1a1d21] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#2d3136] text-sm font-medium text-zinc-300">
                {t('onetime.title')}
            </div>
            <table className="w-full text-sm">
                <thead className="bg-[#0f1419] text-xs uppercase text-zinc-500">
                    <tr>
                        <th className="px-4 py-2 text-left">{t('onetime.item')}</th>
                        <th className="px-4 py-2 text-right">{t('onetime.days')}</th>
                        <th className="px-4 py-2 text-right">{t('onetime.cost')}</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-[#2d3136]">
                    {buckets.filter(b => b.label !== 'admin_fee').map(b => (
                        <tr key={b.label} className="text-zinc-100">
                            <td className="px-4 py-2">{t(`onetime.buckets.${b.label}`)}</td>
                            <td className="px-4 py-2 text-right">{b.days ?? '—'}{b.days !== null ? 'd' : ''}</td>
                            <td className="px-4 py-2 text-right">{fmtCurrency(b.cost, region)}</td>
                        </tr>
                    ))}
                    <tr className="bg-[#0f1419] text-zinc-100 font-medium">
                        <td className="px-4 py-2">{t('onetime.subtotal')}</td>
                        <td className="px-4 py-2 text-right">—</td>
                        <td className="px-4 py-2 text-right">{fmtCurrency(subtotal, region)}</td>
                    </tr>
                    <tr className="text-xs text-zinc-400">
                        <td className="px-4 py-2">{t('onetime.buckets.admin_fee', { pct: Math.round(adminFeePct * 100) })}</td>
                        <td className="px-4 py-2 text-right">—</td>
                        <td className="px-4 py-2 text-right">+{fmtCurrency(adminFeeAmt, region)}</td>
                    </tr>
                    <tr className="bg-emerald-900/20 text-emerald-400 font-semibold">
                        <td className="px-4 py-2">{t('onetime.total')}</td>
                        <td className="px-4 py-2 text-right">—</td>
                        <td className="px-4 py-2 text-right">{fmtCurrency(total, region)}</td>
                    </tr>
                </tbody>
            </table>
        </div>
    );
}
