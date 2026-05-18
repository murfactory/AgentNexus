'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { usePageTitle } from '@/shared/components/page-title';
import { projectsApi, catalogApi, licensesApi } from '../lib/api-client';
import type { CreateLicenseBody, UpdateLicenseBody } from '../lib/api-client';
import { mergeCatalogWithState } from '../lib/catalog-merge';
import { computeLicensingTotals } from '../lib/licensing';
import type {
    CatalogItem, Modification, ProjectListItem, ProjectStatus, ScopeItemState, ScopeTreeNode,
    ScopingProjectLicense,
} from '../lib/types';

type ScopedItem = CatalogItem & { state: ScopeItemState };
import { ProjectHeader } from './project-header';
import { ProjectTabs } from './project-tabs';
import { ScopeGroupAccordion } from './scope-group-accordion';
import { BudgetPanel } from './budget-panel';
import { LicenseSection } from './license-section';

export function ProjectDetailPage({ projectId }: { projectId: number }) {
    const t = useTranslations('Projektscoping.detail');
    const [project, setProject] = useState<ProjectListItem | null>(null);
    const [tree, setTree] = useState<ScopeTreeNode[]>([]);
    const [sectionAdjustments, setSectionAdjustments] = useState<Map<number, number>>(new Map());
    const [modifications, setModifications] = useState<Modification[]>([]);
    const [licenses, setLicenses] = useState<ScopingProjectLicense[]>([]);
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
            const adj = new Map<number, number>();
            for (const s of detail.sections ?? []) {
                adj.set(s.catalog_section_id, s.adjustment);
            }
            setProject(detail.project);
            setTree(merged);
            setSectionAdjustments(adj);
            setModifications(detail.modifications ?? []);
            setLicenses(detail.licenses ?? []);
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

    const onSectionAdjustmentChange = useCallback(
        async (catalogSectionId: number, adjustment: number) => {
            setSectionAdjustments(prev => {
                const next = new Map(prev);
                next.set(catalogSectionId, adjustment);
                return next;
            });
            try {
                await projectsApi.patchSection(projectId, catalogSectionId, { adjustment });
            } catch {
                await load();
            }
        },
        [projectId, load],
    );

    const onHeaderPatch = useCallback(
        async (patch: {
            name?: string;
            status?: ProjectStatus;
            day_rate?: number | null;
            admin_fee_pct?: number;
            complexity_companies?: number;
            complexity_industry?: number;
            complexity_entity_type?: number;
        }) => {
            setProject(prev => (prev ? { ...prev, ...patch } as ProjectListItem : prev));
            try {
                await projectsApi.patchHeader(projectId, patch);
            } catch {
                await load();
            }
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

    const licensingTotals = useMemo(
        () =>
            computeLicensingTotals(
                licenses.map(l => ({
                    id: l.id,
                    catalog_unit_price: l.catalog_unit_price,
                    catalog_name: l.catalog_name,
                    custom_name: l.custom_name,
                    unit_price_override: l.unit_price_override,
                    qty: l.qty,
                    billing_cycle: l.billing_cycle,
                })),
                project?.region ?? 'US',
            ),
        [licenses, project?.region],
    );

    const addLicense = useCallback(
        async (body: CreateLicenseBody) => {
            try {
                await licensesApi.create(projectId, body);
            } finally {
                await load();
            }
        },
        [projectId, load],
    );

    const patchLicense = useCallback(
        async (lineId: number, patch: UpdateLicenseBody) => {
            setLicenses(prev =>
                prev.map(l =>
                    l.id === lineId ? ({ ...l, ...patch } as ScopingProjectLicense) : l,
                ),
            );
            try {
                await licensesApi.patch(projectId, lineId, patch);
            } catch {
                await load();
            }
        },
        [projectId, load],
    );

    const deleteLicense = useCallback(
        async (lineId: number) => {
            setLicenses(prev => prev.filter(l => l.id !== lineId));
            try {
                await licensesApi.delete(projectId, lineId);
            } catch {
                await load();
            }
        },
        [projectId, load],
    );

    const counts = useMemo(() => {
        const all = tree.flatMap(g => g.sections.flatMap(s => s.items));
        return { inScope: all.filter(i => i.state.in_scope).length, total: all.length };
    }, [tree]);

    if (loading || !project) {
        return <div className="p-6 text-zinc-400">…</div>;
    }

    const isArchived = project.status === 'archived';

    return (
        <div className="grid grid-cols-1 gap-4 p-6 lg:grid-cols-[1fr_320px]">
            <div className="space-y-4">
                <ProjectHeader project={project} onPatch={onHeaderPatch} />
                <ProjectTabs projectId={projectId} />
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
                            sectionAdjustments={sectionAdjustments}
                            onSectionAdjustmentChange={onSectionAdjustmentChange}
                            disabled={isArchived}
                        />
                    ))}
                </div>
                <LicenseSection
                    licenses={licenses}
                    totals={licensingTotals}
                    region={project.region}
                    disabled={isArchived}
                    onAdd={addLicense}
                    onPatch={patchLicense}
                    onDelete={deleteLicense}
                />
            </div>
            <BudgetPanel
                project={project}
                tree={tree}
                sectionAdjustments={sectionAdjustments}
                modifications={modifications}
                licenses={licenses}
                licensingTotals={licensingTotals}
                disabled={isArchived}
                onProjectPatch={onHeaderPatch}
            />
        </div>
    );
}
