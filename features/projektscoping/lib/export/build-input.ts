// features/projektscoping/lib/export/build-input.ts
// Assembles all computed values needed by the PPTX builder from a raw DB detail record + catalog tree.

import type { ScopeTreeNode } from '../types';
import type { BudgetResult } from '../budget';
import type { LicensingTotals } from '../licensing';
import type { ModificationsTotals } from '../modifications';
import type { AcceleratorsTotals } from '../accelerators';
import type { SummaryResult } from '../summary';
import type { TimelineResult } from '../timeline';
import type { MigrationPlanByCategory } from '../migration-plan';
import type { ScopingProjectListRow } from '@/shared/lib/db/projektscoping-client';
import { computeBudget } from '../budget';
import { computeLicensingTotals } from '../licensing';
import { computeModificationsTotals } from '../modifications';
import { computeAcceleratorsTotals } from '../accelerators';
import { computeSummary } from '../summary';
import { computeTimeline } from '../timeline';
import { computeMigrationPlan } from '../migration-plan';

export type BuildInput = {
    project: ScopingProjectListRow;
    tree: ScopeTreeNode[];
    budget: BudgetResult;
    licensing: LicensingTotals;
    accelerators: AcceleratorsTotals;
    modifications: ModificationsTotals;
    summary: SummaryResult;
    timeline: TimelineResult | null;
    migration: MigrationPlanByCategory;
};

type GetScopingProjectDetail = NonNullable<Awaited<ReturnType<typeof import('@/shared/lib/db/projektscoping-client').getScopingProject>>>;

export function assembleBuildInput(detail: GetScopingProjectDetail, tree: ScopeTreeNode[]): BuildInput {
    const p = detail.project;

    const modifications = computeModificationsTotals(detail.modifications, p.day_rate);

    const sectionAdjustments = new Map(
        detail.sections.map(s => [s.catalog_section_id, s.adjustment] as [number, number]),
    );

    const budget = computeBudget({
        project: {
            day_rate: p.day_rate,
            admin_fee_pct: p.admin_fee_pct,
            complexity_companies: p.complexity_companies,
            complexity_industry: p.complexity_industry,
            complexity_entity_type: p.complexity_entity_type,
        },
        tree,
        sectionAdjustments,
        modificationDays: modifications.total_days,
    });

    const licensing = computeLicensingTotals(
        detail.licenses.map(l => ({
            id: l.id,
            catalog_unit_price: l.catalog_unit_price,
            catalog_name: l.catalog_name,
            custom_name: l.custom_name,
            unit_price_override: l.unit_price_override,
            qty: l.qty,
            billing_cycle: l.billing_cycle,
        })),
        p.region,
    );

    const accelerators = computeAcceleratorsTotals(
        tree.flatMap(g =>
            g.sections.flatMap(s =>
                (s.items as Array<{ id: number; name: string; monthly_price: number | null; state: { in_scope: boolean } }>).map(it => ({
                    catalog_item_id: it.id,
                    name: it.name,
                    monthly_price: it.monthly_price,
                    in_scope: it.state?.in_scope ?? false,
                })),
            ),
        ),
        p.region,
        p.accelerator_discount_pct,
    );

    const summary = computeSummary({
        budget,
        licensing,
        accelerators,
        modifications,
        adminFeePct: p.admin_fee_pct,
        region: p.region,
    });

    const timeline = computeTimeline(summary.one_time_services_total, 2);
    const migration = computeMigrationPlan(tree);

    return { project: p, tree, budget, licensing, accelerators, modifications, summary, timeline, migration };
}
