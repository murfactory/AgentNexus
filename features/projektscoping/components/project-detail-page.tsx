'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { usePageTitle } from '@/shared/components/page-title';
import { projectsApi, catalogApi } from '../lib/api-client';
import { mergeCatalogWithState } from '../lib/catalog-merge';
import type {
    CatalogItem, ProjectListItem, ProjectStatus, ScopeItemState, ScopeTreeNode,
} from '../lib/types';

type ScopedItem = CatalogItem & { state: ScopeItemState };
import { ProjectHeader } from './project-header';
import { ScopeGroupAccordion } from './scope-group-accordion';

export function ProjectDetailPage({ projectId }: { projectId: number }) {
    const t = useTranslations('Projektscoping.detail');
    const [project, setProject] = useState<ProjectListItem | null>(null);
    const [tree, setTree] = useState<ScopeTreeNode[]>([]);
    const [loading, setLoading] = useState(true);
    const [showAllRegions, setShowAllRegions] = useState(false);

    usePageTitle(project?.name ?? '…');

    const load = useCallback(async () => {
        try {
            const detail = await projectsApi.detail(projectId);
            const flat = await catalogApi.tree(detail.project.region, false, showAllRegions);
            const merged = mergeCatalogWithState(
                { groups: flat.groups, sections: flat.sections, items: flat.items },
                detail.items,
            );
            setProject(detail.project);
            setTree(merged);
        } finally {
            setLoading(false);
        }
    }, [projectId, showAllRegions]);

    useEffect(() => {
        void load();
    }, [load]);

    const onItemPatch = useCallback(
        async (catalogItemId: number, patch: Partial<Omit<ScopeItemState, 'deprecated'>>) => {
            // Optimistic update
            setTree(prev =>
                prev.map(g => ({
                    ...g,
                    sections: g.sections.map(s => ({
                        ...s,
                        items: (s.items as ScopedItem[]).map(it =>
                            it.id === catalogItemId
                                ? ({ ...it, state: { ...it.state, ...patch } as ScopeItemState } as ScopedItem)
                                : it,
                        ),
                    })),
                })) as ScopeTreeNode[],
            );
            try {
                await projectsApi.patchItem(projectId, catalogItemId, patch);
            } catch {
                await load();
            }
        },
        [projectId, load],
    );

    const onHeaderPatch = useCallback(
        async (patch: { name?: string; status?: ProjectStatus }) => {
            await projectsApi.patchHeader(projectId, patch);
            await load();
        },
        [projectId, load],
    );

    const onArchive = useCallback(async () => {
        if (!confirm(t('archiveConfirm'))) return;
        await projectsApi.archive(projectId);
        await load();
    }, [projectId, load, t]);

    const onUnarchive = useCallback(async () => {
        if (!confirm(t('unarchiveConfirm'))) return;
        await projectsApi.patchHeader(projectId, { status: 'draft' });
        await load();
    }, [projectId, load, t]);

    const counts = useMemo(() => {
        const all = tree.flatMap(g => g.sections.flatMap(s => s.items));
        return { inScope: all.filter(i => i.state.in_scope).length, total: all.length };
    }, [tree]);

    if (loading || !project) {
        return <div className="p-6 text-zinc-400">…</div>;
    }

    return (
        <div className="p-6 space-y-4">
            <ProjectHeader project={project} onPatch={onHeaderPatch} />
            <div className="flex items-center gap-3 text-sm text-zinc-400">
                <span>{t('counterTemplate', { inScope: counts.inScope, total: counts.total })}</span>
                <label className="ml-4 flex items-center gap-1.5 text-xs text-zinc-400">
                    <input
                        type="checkbox"
                        checked={showAllRegions}
                        onChange={e => setShowAllRegions(e.target.checked)}
                    />
                    {t('showAllRegions')}
                </label>
                {project.status === 'archived' ? (
                    <button
                        onClick={onUnarchive}
                        className="ml-auto text-xs text-emerald-400 hover:underline"
                    >
                        {t('unarchiveButton')}
                    </button>
                ) : (
                    <button
                        onClick={onArchive}
                        className="ml-auto text-xs text-amber-400 hover:underline"
                    >
                        {t('archiveButton')}
                    </button>
                )}
            </div>
            <div className="space-y-2">
                {tree.map(g => (
                    <ScopeGroupAccordion
                        key={g.id}
                        group={g}
                        onItemPatch={onItemPatch}
                        projectRegion={project.region}
                    />
                ))}
            </div>
        </div>
    );
}
