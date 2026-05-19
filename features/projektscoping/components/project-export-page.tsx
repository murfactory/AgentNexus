'use client';
import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { usePageTitle } from '@/shared/components/page-title';
import { projectsApi } from '../lib/api-client';
import type { ProjectListItem, ProjectStatus } from '../lib/types';
import { ProjectHeader } from './project-header';
import { ProjectTabs } from './project-tabs';

export function ProjectExportPage({ projectId }: { projectId: number }) {
    const t = useTranslations('Projektscoping.export');
    const [project, setProject] = useState<ProjectListItem | null>(null);
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    usePageTitle(project?.name ?? '…');

    const load = useCallback(async () => {
        try {
            const detail = await projectsApi.detail(projectId);
            setProject(detail.project);
        } finally { setLoading(false); }
    }, [projectId]);

    useEffect(() => { void load(); }, [load]);

    const onHeaderPatch = useCallback(async (patch: {
        name?: string; status?: ProjectStatus; day_rate?: number | null;
        admin_fee_pct?: number; complexity_companies?: number;
        complexity_industry?: number; complexity_entity_type?: number;
        accelerator_discount_pct?: number;
    }) => {
        setProject(prev => prev ? { ...prev, ...patch } as ProjectListItem : prev);
        try { await projectsApi.patchHeader(projectId, patch); } catch { await load(); }
    }, [projectId, load]);

    const onExport = useCallback(async () => {
        if (!project) return;
        setExporting(true);
        setError(null);
        try {
            const r = await fetch(`/api/projektscoping/projects/${projectId}/export`, { method: 'POST' });
            if (!r.ok) {
                const j = await r.json().catch(() => ({}));
                throw new Error(j.detail ?? j.error ?? `HTTP ${r.status}`);
            }
            const blob = await r.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `Scoping_${project.name.replace(/[^a-zA-Z0-9]/g, '_')}.pptx`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
        } finally {
            setExporting(false);
        }
    }, [projectId, project]);

    if (loading || !project) return <div className="p-6 text-zinc-400">…</div>;

    return (
        <div className="space-y-4 p-6">
            <ProjectHeader project={project} onPatch={onHeaderPatch} />
            <ProjectTabs projectId={projectId} />
            <h2 className="text-base font-medium text-white">📥 {t('title')}</h2>
            <p className="text-sm text-zinc-400 max-w-2xl">{t('description')}</p>
            <div className="flex items-center gap-3">
                <button
                    onClick={onExport}
                    disabled={exporting}
                    data-export-pptx
                    className="rounded bg-emerald-600 px-6 py-3 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                    {exporting ? t('exporting') : t('button')}
                </button>
            </div>
            {error && (
                <div className="rounded border border-red-700/40 bg-red-900/20 p-3 text-sm text-red-300 max-w-2xl">
                    {t('error')}: {error}
                </div>
            )}
        </div>
    );
}
