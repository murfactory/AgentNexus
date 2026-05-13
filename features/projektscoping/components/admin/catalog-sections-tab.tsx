'use client';
import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { catalogApi } from '../../lib/api-client';
import type { CatalogGroup, CatalogSection } from '../../lib/types';

interface Props {
    showInactive: boolean;
    refreshKey: number;
    onChanged: () => void;
}

export function CatalogSectionsTab({ showInactive, refreshKey, onChanged }: Props) {
    const t = useTranslations('Projektscoping.admin');
    const [groups, setGroups] = useState<Array<Omit<CatalogGroup, 'sections'>>>([]);
    const [sections, setSections] = useState<Array<Omit<CatalogSection, 'items'>>>([]);
    const [groupFilter, setGroupFilter] = useState<number | 'all'>('all');

    useEffect(() => {
        // 'US' arg ignored due to includeAllRegions=true — sections are universal in Phase 1.5.
        void catalogApi.tree('US', showInactive, true).then(flat => {
            setGroups(flat.groups);
            setSections(flat.sections);
        });
    }, [showInactive, refreshKey]);

    const filteredSections = useMemo(
        () => (groupFilter === 'all' ? sections : sections.filter(s => s.group_id === groupFilter)),
        [sections, groupFilter],
    );

    return (
        <div className="space-y-3">
            <select
                value={groupFilter}
                onChange={e =>
                    setGroupFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
                }
                className="rounded bg-zinc-800 px-2 py-1 text-sm text-white"
            >
                <option value="all">— {t('tabGroups')} —</option>
                {groups.map(g => (
                    <option key={g.id} value={g.id}>
                        {g.name}
                    </option>
                ))}
            </select>
            <table className="w-full text-sm">
                <thead className="text-left text-zinc-400">
                    <tr>
                        <th className="px-2 py-1">{t('form.name')}</th>
                        <th className="px-2 py-1">{t('form.code')}</th>
                        <th className="px-2 py-1">{t('form.defaultMultiplier')}</th>
                        <th className="px-2 py-1">{t('form.sortOrder')}</th>
                        <th className="px-2 py-1">{t('active')}</th>
                        <th className="px-2 py-1 text-right">{t('actions')}</th>
                    </tr>
                </thead>
                <tbody className="text-white">
                    {filteredSections.map(s => (
                        <tr key={s.id} className="border-t border-[#2d3136]">
                            <td className="px-2 py-1.5">{s.name}</td>
                            <td className="px-2 py-1.5 font-mono text-xs text-zinc-400">{s.code}</td>
                            <td className="px-2 py-1.5">{s.default_multiplier}</td>
                            <td className="px-2 py-1.5">{s.sort_order}</td>
                            <td className="px-2 py-1.5">{s.is_active ? '✓' : '—'}</td>
                            <td className="px-2 py-1.5 text-right">
                                {s.is_active ? (
                                    <button
                                        onClick={async () => {
                                            await catalogApi.softDeleteSection(s.id);
                                            onChanged();
                                        }}
                                        className="text-amber-400 hover:underline"
                                    >
                                        {t('softDelete')}
                                    </button>
                                ) : (
                                    <button
                                        onClick={async () => {
                                            await catalogApi.patchSection(s.id, { is_active: true });
                                            onChanged();
                                        }}
                                        className="text-emerald-400 hover:underline"
                                    >
                                        {t('restore')}
                                    </button>
                                )}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
