'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { catalogApi } from '../../lib/api-client';
import type { CatalogItem, CatalogSection } from '../../lib/types';

export function CatalogItemForm({
    item,
    sections,
}: {
    item: CatalogItem;
    sections: Array<Omit<CatalogSection, 'items'>>;
}) {
    const t = useTranslations('Projektscoping.admin.form');
    const tAdmin = useTranslations('Projektscoping.admin');
    const router = useRouter();
    const [form, setForm] = useState(item);
    const [appliesUS, setAppliesUS] = useState(item?.applicable_regions?.includes('US') ?? true);
    const [appliesDE, setAppliesDE] = useState(item?.applicable_regions?.includes('DE') ?? true);
    const [busy, setBusy] = useState(false);

    const noRegion = !appliesUS && !appliesDE;

    async function save(e: React.FormEvent) {
        e.preventDefault();
        if (noRegion) return;
        setBusy(true);
        try {
            const applicable_regions: 'US' | 'DE' | 'US,DE' =
                appliesUS && appliesDE ? 'US,DE' :
                appliesUS ? 'US' :
                appliesDE ? 'DE' : 'US,DE';   // safety fallback, save-button is disabled when both off
            await catalogApi.patchItem(item.id, {
                name: form.name,
                description: form.description,
                section_id: form.section_id,
                multiplier: form.multiplier,
                default_in_scope: form.default_in_scope,
                is_active: form.is_active,
                sort_order: form.sort_order,
                applicable_regions,
            });
            router.push('/settings/scope-catalog');
        } finally {
            setBusy(false);
        }
    }

    const inputCls =
        'mt-1 w-full rounded border border-[#2d3136] bg-[#0B1120] px-3 py-1.5 text-sm text-white';

    return (
        <form onSubmit={save} className="max-w-lg space-y-3">
            <label className="block">
                <span className="text-xs text-zinc-400">{t('name')}</span>
                <input
                    value={form.name}
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                    required
                    maxLength={255}
                    className={inputCls}
                />
            </label>
            <label className="block">
                <span className="text-xs text-zinc-400">{t('description')}</span>
                <textarea
                    value={form.description ?? ''}
                    rows={2}
                    onChange={e => setForm(f => ({ ...f, description: e.target.value || null }))}
                    className={inputCls}
                />
            </label>
            <label className="block">
                <span className="text-xs text-zinc-400">{t('section')}</span>
                <select
                    value={form.section_id}
                    onChange={e => setForm(f => ({ ...f, section_id: Number(e.target.value) }))}
                    className={inputCls}
                >
                    {sections.map(s => (
                        <option key={s.id} value={s.id}>
                            {s.name}
                        </option>
                    ))}
                </select>
            </label>
            <label className="block">
                <span className="text-xs text-zinc-400">{t('multiplier')}</span>
                <input
                    type="number"
                    step="0.05"
                    value={form.multiplier}
                    onChange={e => setForm(f => ({ ...f, multiplier: Number(e.target.value) }))}
                    className={inputCls}
                />
            </label>
            <label className="flex items-center gap-2 text-zinc-300">
                <input
                    type="checkbox"
                    checked={form.default_in_scope}
                    onChange={e => setForm(f => ({ ...f, default_in_scope: e.target.checked }))}
                />
                {t('defaultInScope')}
            </label>
            <label className="flex items-center gap-2 text-zinc-300">
                <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={e => setForm(f => ({ ...f, is_active: e.target.checked }))}
                />
                Active
            </label>
            <label className="block">
                <span className="text-xs text-zinc-400">{t('sortOrder')}</span>
                <input
                    type="number"
                    value={form.sort_order}
                    onChange={e => setForm(f => ({ ...f, sort_order: Number(e.target.value) }))}
                    className={inputCls}
                />
            </label>
            <div className="mb-3">
                <label className="block text-sm font-medium text-zinc-300 mb-1">
                    {tAdmin('applicableRegions.label')}
                </label>
                <div className="flex gap-4">
                    <label className="flex items-center gap-2 text-sm text-zinc-300">
                        <input
                            type="checkbox"
                            checked={appliesUS}
                            onChange={e => setAppliesUS(e.target.checked)}
                        />
                        {tAdmin('applicableRegions.us')}
                    </label>
                    <label className="flex items-center gap-2 text-sm text-zinc-300">
                        <input
                            type="checkbox"
                            checked={appliesDE}
                            onChange={e => setAppliesDE(e.target.checked)}
                        />
                        {tAdmin('applicableRegions.de')}
                    </label>
                </div>
                {noRegion && (
                    <p className="mt-1 text-xs text-red-400">
                        Mindestens eine Region muss gewählt sein.
                    </p>
                )}
            </div>
            <button
                type="submit"
                disabled={busy || noRegion}
                className="rounded bg-emerald-600 px-3 py-1.5 text-sm text-white hover:bg-emerald-500 disabled:opacity-50"
            >
                {t('save')}
            </button>
        </form>
    );
}
