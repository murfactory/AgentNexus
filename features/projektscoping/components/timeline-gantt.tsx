'use client';
import { useTranslations } from 'next-intl';
import type { TimelineResult, TimelineSegmentKey } from '../lib/timeline';

interface Props { result: TimelineResult; }

const SEGMENT_ORDER: TimelineSegmentKey[] = [
    'staffing', 'mobilize', 'implementation', 'deployment',
    'go_live', 'project_management', 'managed_app_services',
];

export function TimelineGantt({ result }: Props) {
    const t = useTranslations('Projektscoping.timeline');
    const months = Array.from({ length: result.total_months }, (_, i) => i + 1);

    return (
        <div className="rounded border border-[#2d3136] bg-[#1a1d21] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#2d3136] text-sm text-zinc-400">
                {t('info', { bracket: result.bracket, total: result.total_months })}
            </div>
            <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead className="bg-[#0f1419] text-xs uppercase text-zinc-500">
                        <tr>
                            <th className="px-3 py-2 text-left sticky left-0 bg-[#0f1419]">Phase</th>
                            {months.map(m => (
                                <th key={m} className="px-2 py-2 text-center min-w-[3rem]">M{m}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2d3136]">
                        {SEGMENT_ORDER.map(key => {
                            const seg = result.segments.find(s => s.key === key);
                            if (!seg) return null;
                            return (
                                <tr key={key} className="text-zinc-300">
                                    <td className="px-3 py-2 sticky left-0 bg-[#1a1d21] font-medium">{t(`phase.${key}`)}</td>
                                    {months.map(m => {
                                        const active = m >= seg.start_month && m <= seg.end_month;
                                        return (
                                            <td key={m} className="p-1 text-center">
                                                <div className={active
                                                    ? 'h-6 rounded bg-emerald-500/40 border border-emerald-500'
                                                    : 'h-6 rounded bg-zinc-800/30'} />
                                            </td>
                                        );
                                    })}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
