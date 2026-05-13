'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { projectsApi } from '../lib/api-client';
import type { Region } from '../lib/types';

export function ProjectCreateDialog({
    open,
    onClose,
    onCreated,
}: {
    open: boolean;
    onClose: () => void;
    onCreated: () => void;
}) {
    const t = useTranslations('Projektscoping.createDialog');
    const router = useRouter();
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [region, setRegion] = useState<Region>('DE');
    const [busy, setBusy] = useState(false);

    if (!open) return null;

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        if (!name.trim()) return;
        setBusy(true);
        try {
            const { project } = await projectsApi.create({
                name: name.trim(),
                description: description.trim() || null,
                region,
            });
            onCreated();
            onClose();
            setName('');
            setDescription('');
            router.push(`/projektscoping/${project.id}`);
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <form
                onSubmit={submit}
                className="w-full max-w-md space-y-4 rounded border border-[#2d3136] bg-[#1a1d21] p-6"
            >
                <h2 className="text-lg font-medium text-white">{t('title')}</h2>

                <label className="block">
                    <span className="text-xs text-zinc-400">{t('name')}</span>
                    <input
                        value={name}
                        onChange={e => setName(e.target.value)}
                        required
                        maxLength={200}
                        className="mt-1 w-full rounded border border-[#2d3136] bg-[#0B1120] px-3 py-1.5 text-sm text-white"
                    />
                </label>

                <label className="block">
                    <span className="text-xs text-zinc-400">{t('description')}</span>
                    <textarea
                        value={description}
                        onChange={e => setDescription(e.target.value)}
                        maxLength={1000}
                        rows={3}
                        className="mt-1 w-full rounded border border-[#2d3136] bg-[#0B1120] px-3 py-1.5 text-sm text-white"
                    />
                </label>

                <div>
                    <span className="text-xs text-zinc-400">{t('region')}</span>
                    <div className="mt-1 flex gap-3 text-sm">
                        <label className="flex items-center gap-1.5 text-white">
                            <input
                                type="radio"
                                name="region"
                                value="DE"
                                checked={region === 'DE'}
                                onChange={() => setRegion('DE')}
                            />{' '}
                            {t('regionDE')}
                        </label>
                        <label className="flex items-center gap-1.5 text-white">
                            <input
                                type="radio"
                                name="region"
                                value="US"
                                checked={region === 'US'}
                                onChange={() => setRegion('US')}
                            />{' '}
                            {t('regionUS')}
                        </label>
                    </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={busy}
                        className="rounded border border-[#2d3136] px-3 py-1.5 text-sm text-zinc-300 disabled:opacity-50"
                    >
                        {t('cancel')}
                    </button>
                    <button
                        type="submit"
                        disabled={busy || !name.trim()}
                        className="rounded bg-emerald-600 px-3 py-1.5 text-sm text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                        {t('submit')}
                    </button>
                </div>
            </form>
        </div>
    );
}
