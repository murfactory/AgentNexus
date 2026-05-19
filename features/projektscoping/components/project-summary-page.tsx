'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { usePageTitle } from '@/shared/components/page-title';
import { projectsApi, catalogApi } from '../lib/api-client';
import { mergeCatalogWithState } from '../lib/catalog-merge';
import { computeBudget } from '../lib/budget';
import { computeLicensingTotals } from '../lib/licensing';
import { computeAcceleratorsTotals } from '../lib/accelerators';
import { computeModificationsTotals } from '../lib/modifications';
import { computeSummary } from '../lib/summary';
import type {
    Modification, ProjectListItem, ProjectStatus, ScopingProjectLicense, ScopeTreeNode,
} from '../lib/types';
import { ProjectHeader } from './project-header';
import { ProjectTabs } from './project-tabs';
import { SummaryTableOnetime } from './summary-table-onetime';
import { SummaryTableTco } from './summary-table-tco';

export function ProjectSummaryPage({ projectId }: { projectId: number }) {
    const t = useTranslations('Projektscoping.summary');
    const [project, setProject] = useState<ProjectListItem | null>(null);
    const [tree, setTree] = useState<ScopeTreeNode[]>([]);
    const [sectionAdjustments, setSectionAdjustments] = useState<Map<number, number>>(new Map());
    const [licenses, setLicenses] = useState<ScopingProjectLicense[]>([]);
    const [modifications, setModifications] = useState<Modification[]>([]);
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
            const adj = new Map<number, number>();
            for (const s of detail.sections ?? []) adj.set(s.catalog_section_id, s.adjustment);
            setProject(detail.project);
            setTree(merged);
            setSectionAdjustments(adj);
            setLicenses(detail.licenses ?? []);
            setModifications(detail.modifications ?? []);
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

    const summary = useMemo(() => {
        if (!project) return null;
        const modificationsTotals = computeModificationsTotals(modifications, project.day_rate);
        const budget = computeBudget({
            project: {
                day_rate: project.day_rate,
                admin_fee_pct: project.admin_fee_pct,
                complexity_companies: project.complexity_companies,
                complexity_industry: project.complexity_industry,
                complexity_entity_type: project.complexity_entity_type,
            },
            tree,
            sectionAdjustments,
            modificationDays: modificationsTotals.total_days,
        });
        const licensingTotals = computeLicensingTotals(
            licenses.map(l => ({
                id: l.id,
                catalog_unit_price: l.catalog_unit_price,
                catalog_name: l.catalog_name,
                custom_name: l.custom_name,
                unit_price_override: l.unit_price_override,
                qty: l.qty,
                billing_cycle: l.billing_cycle,
            })),
            project.region,
        );
        const acceleratorsTotals = computeAcceleratorsTotals(
            tree.flatMap(g => g.sections.flatMap(s => (s.items as any[]).map(it => ({
                catalog_item_id: it.id,
                name: it.name,
                monthly_price: it.monthly_price,
                in_scope: it.state?.in_scope ?? false,
            })))),
            project.region,
            project.accelerator_discount_pct,
        );
        return computeSummary({
            budget,
            licensing: licensingTotals,
            accelerators: acceleratorsTotals,
            modifications: modificationsTotals,
            adminFeePct: project.admin_fee_pct,
            region: project.region,
        });
    }, [project, tree, sectionAdjustments, licenses, modifications]);

    if (loading || !project || !summary) {
        return <div className="p-6 text-zinc-400">…</div>;
    }

    const adminFeeAmt = summary.one_time_services_total !== null && summary.one_time_services_subtotal !== null
        ? summary.one_time_services_total - summary.one_time_services_subtotal
        : null;

    return (
        <div className="space-y-4 p-6">
            <ProjectHeader project={project} onPatch={onHeaderPatch} />
            <ProjectTabs projectId={projectId} />
            <h2 className="text-base font-medium text-white">📊 {t('title')}</h2>
            <SummaryTableOnetime
                buckets={summary.buckets}
                subtotal={summary.one_time_services_subtotal}
                adminFeeAmt={adminFeeAmt}
                total={summary.one_time_services_total}
                adminFeePct={project.admin_fee_pct}
                region={project.region}
            />
            <SummaryTableTco rows={summary.five_year} total={summary.five_year_total} region={project.region} />
        </div>
    );
}
