'use client';
import { useTranslations } from 'next-intl';
import type { FiveYearRow } from '../lib/summary';
import { fmtCurrency } from '../lib/format';

interface Props {
    rows: FiveYearRow[];
    total: number | null;
    region: 'US' | 'DE';
}

export function SummaryTableTco({ rows, total, region }: Props) {
    const t = useTranslations('Projektscoping.summary');

    if (total === null) return null;

    return (
        <div className="rounded border border-[#2d3136] bg-[#1a1d21] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#2d3136] text-sm font-medium text-zinc-300">
                {t('tco.title')}
            </div>
            <table className="w-full text-sm">
                <thead className="bg-[#0f1419] text-xs uppercase text-zinc-500">
                    <tr>
                        <th className="px-4 py-2 text-left">{t('tco.year')}</th>
                        <th className="px-4 py-2 text-right">{t('tco.oneTime')}</th>
                        <th className="px-4 py-2 text-right">{t('tco.recurring')}</th>
                        <th className="px-4 py-2 text-right">{t('tco.yearTotal')}</th>
                        <th className="px-4 py-2 text-right">{t('tco.cumulative')}</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-[#2d3136]">
                    {rows.map(row => (
                        <tr key={row.year} className="text-zinc-100">
                            <td className="px-4 py-2">{row.year}</td>
                            <td className="px-4 py-2 text-right">{row.one_time > 0 ? fmtCurrency(row.one_time, region) : <span className="text-zinc-500">—</span>}</td>
                            <td className="px-4 py-2 text-right">{fmtCurrency(row.recurring, region)}</td>
                            <td className="px-4 py-2 text-right">{fmtCurrency(row.total, region)}</td>
                            <td className="px-4 py-2 text-right">{fmtCurrency(row.cumulative, region)}</td>
                        </tr>
                    ))}
                    <tr className="bg-emerald-900/20 text-emerald-400 font-semibold">
                        <td className="px-4 py-2" colSpan={4}>{t('tco.fiveYearTotal')}</td>
                        <td className="px-4 py-2 text-right">{fmtCurrency(total, region)}</td>
                    </tr>
                </tbody>
            </table>
        </div>
    );
}
