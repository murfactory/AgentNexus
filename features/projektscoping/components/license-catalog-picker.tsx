'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { licensesApi } from '../lib/api-client';
import type { ScopeLicenseCatalog } from '../lib/types';

function fmtCurrency(value: number | null, region: 'US' | 'DE'): string {
    if (value === null) return '—';
    const symbol = region === 'US' ? '$' : '€';
    if (value === 0) return `${symbol}0`;
    if (Math.abs(value) >= 1000) return `${symbol}${(value / 1000).toFixed(1)}k`;
    return `${symbol}${value.toFixed(0)}`;
}

interface LicenseCatalogPickerProps {
    open: boolean;
    onClose: () => void;
    onPick: (catalogLicenseId: number) => void;
    region?: 'US' | 'DE';
}

export function LicenseCatalogPicker({ open, onClose, onPick, region = 'US' }: LicenseCatalogPickerProps) {
    const t = useTranslations('Projektscoping.licensing');
    const [catalog, setCatalog] = useState<ScopeLicenseCatalog[]>([]);
    const [search, setSearch] = useState('');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!open) return;
        setLoading(true);
        licensesApi
            .listCatalog()
            .then(r => setCatalog(r.licenses))
            .finally(() => setLoading(false));
    }, [open]);

    if (!open) return null;

    const filtered = catalog.filter(c => {
        const q = search.toLowerCase();
        return c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q);
    });

    function handlePick(id: number) {
        onPick(id);
        onClose();
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="flex w-full max-w-lg flex-col rounded border border-[#2d3136] bg-[#1a1d21] shadow-xl">
                {/* Header */}
                <div className="border-b border-[#2d3136] px-5 py-4">
                    <h2 className="text-base font-medium text-white">{t('picker.title')}</h2>
                </div>

                {/* Search */}
                <div className="px-5 py-3">
                    <input
                        type="text"
                        placeholder={t('picker.search')}
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        autoFocus
                        className="w-full rounded border border-[#2d3136] bg-[#0B1120] px-3 py-1.5 text-sm text-white placeholder-zinc-500 focus:border-emerald-600 focus:outline-none"
                    />
                </div>

                {/* List */}
                <div className="max-h-80 overflow-y-auto px-2">
                    {loading && (
                        <div className="py-6 text-center text-sm text-zinc-400">…</div>
                    )}
                    {!loading && filtered.length === 0 && (
                        <div className="py-6 text-center text-sm text-zinc-400">{t('picker.empty')}</div>
                    )}
                    {!loading &&
                        filtered.map(c => (
                            <button
                                key={c.id}
                                data-license-pick={c.id}
                                onClick={() => handlePick(c.id)}
                                className="flex w-full items-center justify-between rounded px-3 py-2 text-left text-sm hover:bg-[#2d3136]"
                            >
                                <span className="text-zinc-100">{c.name}</span>
                                <div className="flex items-center gap-2 text-xs text-zinc-400">
                                    <span className="rounded bg-emerald-900/40 px-1.5 py-0.5 text-emerald-400">
                                        {t(`cycle.${c.billing_cycle}`)}
                                    </span>
                                    <span>{fmtCurrency(c.unit_price, region)}</span>
                                </div>
                            </button>
                        ))}
                </div>

                {/* Footer */}
                <div className="border-t border-[#2d3136] px-5 py-3 text-right">
                    <button
                        onClick={onClose}
                        className="rounded border border-[#2d3136] px-3 py-1.5 text-sm text-zinc-300 hover:bg-[#2d3136]"
                    >
                        {t('picker.cancel')}
                    </button>
                </div>
            </div>
        </div>
    );
}
