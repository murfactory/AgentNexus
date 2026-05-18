'use client';
import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { usePageTitle } from '@/shared/components/page-title';
import {
    projectsApi, modificationsApi,
    type CreateModificationBody, type UpdateModificationBody,
} from '../lib/api-client';
import type { Modification, ProjectListItem, ProjectStatus } from '../lib/types';
import { ProjectHeader } from './project-header';
import { ProjectTabs } from './project-tabs';
import { ModificationsTable } from './modifications-table';
import { BudgetPanel } from './budget-panel';

export function ProjectTechnicalPage({ projectId }: { projectId: number }) {
    const t = useTranslations('Projektscoping.technical');
    const [project, setProject] = useState<ProjectListItem | null>(null);
    const [modifications, setModifications] = useState<Modification[]>([]);
    const [loading, setLoading] = useState(true);

    usePageTitle(project?.name ?? '…');

    const load = useCallback(async () => {
        try {
            const detail = await projectsApi.detail(projectId);
            setProject(detail.project);
            setModifications(detail.modifications ?? []);
        } finally {
            setLoading(false);
        }
    }, [projectId]);

    useEffect(() => { void load(); }, [load]);

    const onAdd = useCallback(async (input: CreateModificationBody) => {
        try { await modificationsApi.create(projectId, input); } finally { await load(); }
    }, [projectId, load]);

    const onPatch = useCallback(async (modId: number, patch: UpdateModificationBody) => {
        setModifications(prev => prev.map(m => m.id === modId ? { ...m, ...patch } as Modification : m));
        try { await modificationsApi.patch(projectId, modId, patch); } catch { await load(); }
    }, [projectId, load]);

    const onDelete = useCallback(async (modId: number) => {
        setModifications(prev => prev.filter(m => m.id !== modId));
        try { await modificationsApi.delete(projectId, modId); } catch { await load(); }
    }, [projectId, load]);

    const onHeaderPatch = useCallback(async (patch: {
        name?: string;
        status?: ProjectStatus;
        day_rate?: number | null;
        admin_fee_pct?: number;
        complexity_companies?: number;
        complexity_industry?: number;
        complexity_entity_type?: number;
    }) => {
        setProject(prev => prev ? { ...prev, ...patch } as ProjectListItem : prev);
        try { await projectsApi.patchHeader(projectId, patch); } catch { await load(); }
    }, [projectId, load]);

    if (loading || !project) {
        return <div className="p-6 text-zinc-400">…</div>;
    }

    const isArchived = project.status === 'archived';

    return (
        <div className="grid grid-cols-1 gap-4 p-6 lg:grid-cols-[1fr_320px]">
            <div className="space-y-4">
                <ProjectHeader project={project} onPatch={onHeaderPatch} />
                <ProjectTabs projectId={projectId} />
                <h2 className="text-base font-medium text-white">🔧 {t('title')}</h2>
                <ModificationsTable
                    modifications={modifications}
                    disabled={isArchived}
                    onAdd={onAdd}
                    onPatch={onPatch}
                    onDelete={onDelete}
                />
            </div>
            <BudgetPanel
                project={project}
                tree={[]}
                sectionAdjustments={new Map()}
                modifications={modifications}
                licenses={[]}
                disabled={isArchived}
                onProjectPatch={onHeaderPatch}
            />
        </div>
    );
}
