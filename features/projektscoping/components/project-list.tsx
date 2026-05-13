'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';
import { projectsApi } from '../lib/api-client';
import type { ProjectListItem } from '../lib/types';
import { ProjectCreateDialog } from './project-create-dialog';

type View = 'active' | 'archived';

export function ProjectList() {
    const t = useTranslations('Projektscoping');
    const tStatus = useTranslations('Projektscoping.list.status');
    const [projects, setProjects] = useState<ProjectListItem[]>([]);
    const [openCreate, setOpenCreate] = useState(false);
    const [loading, setLoading] = useState(true);
    const [view, setView] = useState<View>('active');

    const reload = useCallback(async () => {
        setLoading(true);
        const { projects } = await projectsApi.list(view);
        setProjects(projects);
        setLoading(false);
    }, [view]);

    useEffect(() => {
        void reload();
    }, [reload]);

    const emptyKey = view === 'archived' ? 'list.emptyArchive' : 'list.empty';

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
                <div className="inline-flex rounded border border-[#2d3136] bg-[#1a1d21] p-0.5 text-sm">
                    <button
                        onClick={() => setView('active')}
                        className={`rounded px-3 py-1 ${
                            view === 'active'
                                ? 'bg-[#2d3136] text-white'
                                : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                    >
                        {t('list.tabActive')}
                    </button>
                    <button
                        onClick={() => setView('archived')}
                        className={`rounded px-3 py-1 ${
                            view === 'archived'
                                ? 'bg-[#2d3136] text-white'
                                : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                    >
                        {t('list.tabArchived')}
                    </button>
                </div>
                <span className="text-sm text-zinc-400">
                    {loading ? '…' : `${projects.length} ${t('pageTitle')}`}
                </span>
                <button
                    onClick={() => setOpenCreate(true)}
                    className="inline-flex items-center gap-2 rounded bg-emerald-600 px-3 py-1.5 text-sm text-white hover:bg-emerald-500"
                >
                    <Plus size={14} /> {t('createButton')}
                </button>
            </div>

            {loading ? (
                <div className="text-zinc-500">…</div>
            ) : projects.length === 0 ? (
                <div className="rounded border border-[#2d3136] bg-[#1a1d21] p-10 text-center text-zinc-400">
                    {t(emptyKey)}
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {projects.map(p => (
                        <Link
                            key={p.id}
                            href={`/projektscoping/${p.id}`}
                            className="block rounded border border-[#2d3136] bg-[#1a1d21] p-4 hover:border-emerald-700"
                        >
                            <div className="mb-1 text-lg font-medium text-white">{p.name}</div>
                            <div className="flex items-center gap-2 text-xs">
                                <span className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-300">{p.region}</span>
                                <span className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-300">
                                    {tStatus(p.status)}
                                </span>
                                <span className="ml-auto text-zinc-500">
                                    {new Date(p.updated_at).toLocaleDateString()}
                                </span>
                            </div>
                        </Link>
                    ))}
                </div>
            )}

            <ProjectCreateDialog
                open={openCreate}
                onClose={() => setOpenCreate(false)}
                onCreated={() => void reload()}
            />
        </div>
    );
}
