'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { catalogApi } from '../../lib/api-client';
import type { CatalogGroup } from '../../lib/types';

interface Props {
    showInactive: boolean;
    refreshKey: number;
    onChanged: () => void;
}

export function CatalogGroupsTab({ showInactive, refreshKey, onChanged }: Props) {
    const t = useTranslations('Projektscoping.admin');
    const [groups, setGroups] = useState<Array<Omit<CatalogGroup, 'sections'>>>([]);

    useEffect(() => {
        // 'US' arg ignored due to includeAllRegions=true — groups are universal in Phase 1.5.
        void catalogApi.tree('US', showInactive, true).then(flat => {
            setGroups(flat.groups);
        });
    }, [showInactive, refreshKey]);

    return (
        <div className="space-y-3">
            <table className="w-full text-sm">
                <thead className="text-left text-zinc-400">
                    <tr>
                        <th className="px-2 py-1">{t('form.name')}</th>
                        <th className="px-2 py-1">{t('form.code')}</th>
                        <th className="px-2 py-1">{t('form.sortOrder')}</th>
                        <th className="px-2 py-1">{t('active')}</th>
                        <th className="px-2 py-1 text-right">{t('actions')}</th>
                    </tr>
                </thead>
                <tbody className="text-white">
                    {groups.map(g => (
                        <tr key={g.id} className="border-t border-[#2d3136]">
                            <td className="px-2 py-1.5">{g.name}</td>
                            <td className="px-2 py-1.5 font-mono text-xs text-zinc-400">{g.code}</td>
                            <td className="px-2 py-1.5">{g.sort_order}</td>
                            <td className="px-2 py-1.5">{g.is_active ? '✓' : '—'}</td>
                            <td className="px-2 py-1.5 text-right">
                                {g.is_active ? (
                                    <button
                                        onClick={async () => {
                                            await catalogApi.softDeleteGroup(g.id);
                                            onChanged();
                                        }}
                                        className="text-amber-400 hover:underline"
                                    >
                                        {t('softDelete')}
                                    </button>
                                ) : (
                                    <button
                                        onClick={async () => {
                                            await catalogApi.patchGroup(g.id, { is_active: true });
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
