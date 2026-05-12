'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Region } from '../../lib/types';
import { CatalogGroupsTab } from './catalog-groups-tab';
import { CatalogSectionsTab } from './catalog-sections-tab';
import { CatalogItemsTab } from './catalog-items-tab';

type Tab = 'groups' | 'sections' | 'items';

export function CatalogOverview() {
    const t = useTranslations('Projektscoping.admin');
    const [region, setRegion] = useState<Region>('DE');
    const [tab, setTab] = useState<Tab>('items');
    const [showInactive, setShowInactive] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);
    const refresh = () => setRefreshKey(k => k + 1);

    return (
        <div className="space-y-4">
            <div className="flex items-center gap-2">
                <PillButton active={region === 'DE'} onClick={() => setRegion('DE')}>
                    {t('regionDE')}
                </PillButton>
                <PillButton active={region === 'US'} onClick={() => setRegion('US')}>
                    {t('regionUS')}
                </PillButton>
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
                    region={region}
                    showInactive={showInactive}
                    refreshKey={refreshKey}
                    onChanged={refresh}
                />
            )}
            {tab === 'sections' && (
                <CatalogSectionsTab
                    region={region}
                    showInactive={showInactive}
                    refreshKey={refreshKey}
                    onChanged={refresh}
                />
            )}
            {tab === 'items' && (
                <CatalogItemsTab
                    region={region}
                    showInactive={showInactive}
                    refreshKey={refreshKey}
                    onChanged={refresh}
                />
            )}
        </div>
    );
}

function PillButton({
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
            className={`rounded px-3 py-1.5 text-sm ${
                active ? 'bg-emerald-700 text-white' : 'bg-zinc-800 text-zinc-300'
            }`}
        >
            {children}
        </button>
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
