'use client';
import { useTranslations } from 'next-intl';
import type { MigrationCategory, ResolvedMigrationEntry } from '../lib/migration-plan';

export function MigrationTable({
    category,
    entries,
}: {
    category: MigrationCategory;
    entries: ResolvedMigrationEntry[];
}) {
    const t = useTranslations('Projektscoping.migration');
    const inScopeCount = entries.filter(e => e.in_scope).length;
    return (
        <div className="space-y-2">
            <div className="text-sm font-medium text-zinc-300">
                {t(`categories.${category}`)} — {t('summary', { inScope: inScopeCount, total: entries.length })}
            </div>
            <div className="overflow-hidden rounded border border-[#2d3136] bg-[#1a1d21]">
                <table className="w-full text-sm">
                    <thead className="bg-[#0f1419] text-xs uppercase text-zinc-500">
                        <tr>
                            <th className="px-3 py-2 text-left">{t('table.name')}</th>
                            <th className="px-3 py-2 text-left">{t('table.status')}</th>
                            <th className="px-3 py-2 text-left">{t('table.approach')}</th>
                            <th className="px-3 py-2 text-left">{t('table.process')}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2d3136]">
                        {entries.map((e, i) => (
                            <tr key={i} className={e.in_scope ? 'text-zinc-100' : 'text-zinc-500'}>
                                <td className="px-3 py-2">{e.name}</td>
                                <td className="px-3 py-2">
                                    {e.in_scope
                                        ? <span className="text-emerald-400">✓ {t('inScope')}</span>
                                        : <span>{t('outOfScope')}</span>}
                                </td>
                                <td className="px-3 py-2">{e.in_scope ? e.approach : t('outOfScope')}</td>
                                <td className="px-3 py-2">{e.in_scope ? e.migration_process : t('outOfScope')}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
