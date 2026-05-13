'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { catalogApi } from '../../lib/api-client';
import type { CatalogGroup, CatalogSection, CatalogItem } from '../../lib/types';
import type { RegionFilter } from './catalog-overview';

interface Props {
    regionFilter: RegionFilter;
    showInactive: boolean;
    refreshKey: number;
    onChanged: () => void;
}

export function CatalogItemsTab({ regionFilter, showInactive, refreshKey, onChanged }: Props) {
    const t = useTranslations('Projektscoping.admin');
    const [groups, setGroups] = useState<Array<Omit<CatalogGroup, 'sections'>>>([]);
    const [sections, setSections] = useState<Array<Omit<CatalogSection, 'items'>>>([]);
    const [items, setItems] = useState<CatalogItem[]>([]);
    const [groupFilter, setGroupFilter] = useState<number | 'all'>('all');
    const [sectionFilter, setSectionFilter] = useState<number | 'all'>('all');

    useEffect(() => {
        // 'US' arg is ignored due to includeAllRegions=true — Admin sees everything.
        void catalogApi.tree('US', showInactive, true).then(flat => {
            setGroups(flat.groups);
            setSections(flat.sections);
            setItems(flat.items);
        });
    }, [showInactive, refreshKey]);

    const sectionsInGroup = useMemo(
        () => (groupFilter === 'all' ? sections : sections.filter(s => s.group_id === groupFilter)),
        [sections, groupFilter],
    );

    const filteredItems = useMemo(() => {
        let result = items;
        // Region filter (client-side, since includeAllRegions=true returns all).
        result = result.filter(it => {
            if (regionFilter === 'all') return true;
            if (regionFilter === 'universal') return it.applicable_regions === 'US,DE';
            return it.applicable_regions.includes(regionFilter);
        });
        if (sectionFilter !== 'all') {
            result = result.filter(i => i.section_id === sectionFilter);
        } else if (groupFilter !== 'all') {
            const sectionIds = new Set(sectionsInGroup.map(s => s.id));
            result = result.filter(i => sectionIds.has(i.section_id));
        }
        return result;
    }, [items, regionFilter, groupFilter, sectionFilter, sectionsInGroup]);

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
                <select
                    value={groupFilter}
                    onChange={e => {
                        const v = e.target.value;
                        setGroupFilter(v === 'all' ? 'all' : Number(v));
                        setSectionFilter('all');
                    }}
                    className="rounded bg-zinc-800 px-2 py-1 text-sm text-white"
                >
                    <option value="all">— {t('tabGroups')} —</option>
                    {groups.map(g => (
                        <option key={g.id} value={g.id}>
                            {g.name}
                        </option>
                    ))}
                </select>
                <select
                    value={sectionFilter}
                    onChange={e =>
                        setSectionFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
                    }
                    className="rounded bg-zinc-800 px-2 py-1 text-sm text-white"
                >
                    <option value="all">— {t('tabSections')} —</option>
                    {sectionsInGroup.map(s => (
                        <option key={s.id} value={s.id}>
                            {s.name}
                        </option>
                    ))}
                </select>
            </div>
            <table className="w-full text-sm">
                <thead className="text-left text-zinc-400">
                    <tr>
                        <th className="px-2 py-1">{t('form.name')}</th>
                        <th className="px-2 py-1">{t('form.multiplier')}</th>
                        <th className="px-2 py-1">{t('form.defaultInScope')}</th>
                        <th className="px-2 py-1">{t('active')}</th>
                        <th className="px-2 py-1 text-right">{t('actions')}</th>
                    </tr>
                </thead>
                <tbody className="text-white">
                    {filteredItems.map(it => (
                        <tr key={it.id} className="border-t border-[#2d3136]">
                            <td className="px-2 py-1.5">{it.name}</td>
                            <td className="px-2 py-1.5">{it.multiplier}</td>
                            <td className="px-2 py-1.5">{it.default_in_scope ? '✓' : ''}</td>
                            <td className="px-2 py-1.5">{it.is_active ? '✓' : '—'}</td>
                            <td className="px-2 py-1.5 text-right space-x-3">
                                <Link
                                    href={`/settings/scope-catalog/items/${it.id}`}
                                    className="text-emerald-400 hover:underline"
                                >
                                    {t('edit')}
                                </Link>
                                {it.is_active ? (
                                    <button
                                        onClick={async () => {
                                            await catalogApi.softDeleteItem(it.id);
                                            onChanged();
                                        }}
                                        className="text-amber-400 hover:underline"
                                    >
                                        {t('softDelete')}
                                    </button>
                                ) : (
                                    <button
                                        onClick={async () => {
                                            await catalogApi.patchItem(it.id, { is_active: true });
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
