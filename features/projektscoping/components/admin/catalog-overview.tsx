'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { CatalogGroupsTab } from './catalog-groups-tab';
import { CatalogSectionsTab } from './catalog-sections-tab';
import { CatalogItemsTab } from './catalog-items-tab';

type Tab = 'groups' | 'sections' | 'items';
export type RegionFilter = 'all' | 'US' | 'DE' | 'universal';

export function CatalogOverview() {
    const t = useTranslations('Projektscoping.admin');
    const [regionFilter, setRegionFilter] = useState<RegionFilter>('all');
    const [tab, setTab] = useState<Tab>('items');
    const [showInactive, setShowInactive] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);
    const refresh = () => setRefreshKey(k => k + 1);

    return (
        <div className="space-y-4">
            <div className="flex items-center gap-2">
                <label className="text-sm text-zinc-400">
                    {t('regionFilter.label')}:
                </label>
                <select
                    value={regionFilter}
                    onChange={e => setRegionFilter(e.target.value as RegionFilter)}
                    className="rounded border border-[#2d3136] bg-[#1a1d21] px-2 py-1 text-sm text-white"
                >
                    <option value="all">{t('regionFilter.all')}</option>
                    <option value="US">{t('regionFilter.us')}</option>
                    <option value="DE">{t('regionFilter.de')}</option>
                    <option value="universal">{t('regionFilter.universal')}</option>
                </select>
                <label className="ml-auto flex items-center gap-2 text-sm text-zinc-300">
                    <input
                        type="checkbox"
                        checked={showInactive}
                        onChange={e => setShowInactive(e.target.checked)}
                    />
                    {t('showInactive')}
                </label>
            </div>
            <div className="flex gap-2 border-b border-[#2d3136]">
                <SubTab active={tab === 'groups'} onClick={() => setTab('groups')}>
                    {t('tabGroups')}
                </SubTab>
                <SubTab active={tab === 'sections'} onClick={() => setTab('sections')}>
                    {t('tabSections')}
                </SubTab>
                <SubTab active={tab === 'items'} onClick={() => setTab('items')}>
                    {t('tabItems')}
                </SubTab>
            </div>
            {tab === 'groups' && (
                <CatalogGroupsTab
                    showInactive={showInactive}
                    refreshKey={refreshKey}
                    onChanged={refresh}
                />
            )}
            {tab === 'sections' && (
                <CatalogSectionsTab
                    showInactive={showInactive}
                    refreshKey={refreshKey}
                    onChanged={refresh}
                />
            )}
            {tab === 'items' && (
                <CatalogItemsTab
                    regionFilter={regionFilter}
                    showInactive={showInactive}
                    refreshKey={refreshKey}
                    onChanged={refresh}
                />
            )}
        </div>
    );
}

function SubTab({
    active,
    onClick,
    children,
}: {
    active: boolean;
    onClick: () => void;
    children: React.ReactNode;
}) {
    return (
        <button
            onClick={onClick}
            className={`px-3 py-2 text-sm ${
                active ? 'border-b-2 border-emerald-500 text-white' : 'text-zinc-400'
            }`}
        >
            {children}
        </button>
    );
}
