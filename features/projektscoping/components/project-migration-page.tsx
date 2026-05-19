'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { usePageTitle } from '@/shared/components/page-title';
import { projectsApi, catalogApi } from '../lib/api-client';
import { mergeCatalogWithState } from '../lib/catalog-merge';
import { computeMigrationPlan } from '../lib/migration-plan';
import type { ProjectListItem, ProjectStatus, ScopeTreeNode } from '../lib/types';
import { ProjectHeader } from './project-header';
import { ProjectTabs } from './project-tabs';
import { MigrationTable } from './migration-table';

export function ProjectMigrationPage({ projectId }: { projectId: number }) {
    const t = useTranslations('Projektscoping.migration');
    const [project, setProject] = useState<ProjectListItem | null>(null);
    const [tree, setTree] = useState<ScopeTreeNode[]>([]);
    const [loading, setLoading] = useState(true);

    usePageTitle(project?.name ?? '…');

    const load = useCallback(async () => {
        try {
            const detail = await projectsApi.detail(projectId);
            const flat = await catalogApi.tree(detail.project.region, false, false);
            const merged = mergeCatalogWithState(
                { groups: flat.groups, sections: flat.sections, items: flat.items },
                detail.items,
            );
            setProject(detail.project);
            setTree(merged);
        } finally {
            setLoading(false);
        }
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

    const plan = useMemo(() => computeMigrationPlan(tree), [tree]);

    if (loading || !project) {
        return <div className="p-6 text-zinc-400">…</div>;
    }

    return (
        <div className="space-y-4 p-6">
            <ProjectHeader project={project} onPatch={onHeaderPatch} />
            <ProjectTabs projectId={projectId} />
            <h2 className="text-base font-medium text-white">📦 {t('title')}</h2>
            <MigrationTable category="setup" entries={plan.setup} />
            <MigrationTable category="master" entries={plan.master} />
            <MigrationTable category="transactional" entries={plan.transactional} />
            <MigrationTable category="historical" entries={plan.historical} />
        </div>
    );
}
