'use client';
import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { Modification, ProjectListItem, ScopeTreeNode, ScopingProjectLicense } from '../lib/types';
import type { LicensingTotals } from '../lib/licensing';
import { computeBudget } from '../lib/budget';
import { computeModificationsTotals } from '../lib/modifications';
import { computeAcceleratorsTotals } from '../lib/accelerators';
import { BudgetPanelInputs } from './budget-panel-inputs';
import { BudgetPanelSections } from './budget-panel-sections';
import { BudgetPanelAccelerators } from './budget-panel-accelerators';
import { BudgetPanelTechnical } from './budget-panel-technical';
import { BudgetPanelLicensing } from './budget-panel-licensing';
import { BudgetPanelGrandTotal } from './budget-panel-grand-total';

interface BudgetPanelProps {
    project: ProjectListItem;
    tree: ScopeTreeNode[];
    sectionAdjustments: Map<number, number>;
    modifications: Modification[];
    licenses: ScopingProjectLicense[];
    licensingTotals?: LicensingTotals;
    disabled?: boolean;
    onProjectPatch: (patch: {
        day_rate?: number | null;
        admin_fee_pct?: number;
        complexity_companies?: number;
        complexity_industry?: number;
        complexity_entity_type?: number;
        accelerator_discount_pct?: number;
    }) => void;
}

export function BudgetPanel({
    project,
    tree,
    sectionAdjustments,
    modifications,
    licenses: _licenses,
    licensingTotals,
    disabled,
    onProjectPatch,
}: BudgetPanelProps) {
    const t = useTranslations('Projektscoping.budget');

    const modificationsTotals = useMemo(
        () => computeModificationsTotals(modifications, project.day_rate),
        [modifications, project.day_rate],
    );

    const acceleratorsTotals = useMemo(() => {
        const flatItems = tree.flatMap(g => g.sections.flatMap(s => (s.items as any[]).map(it => ({
            catalog_item_id: it.id,
            name: it.name,
            monthly_price: it.monthly_price,
            in_scope: it.state?.in_scope ?? false,
        }))));
        return computeAcceleratorsTotals(flatItems, project.region, project.accelerator_discount_pct);
    }, [tree, project.region, project.accelerator_discount_pct]);

    const result = computeBudget({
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

    return (
        <aside className="sticky top-20 space-y-3">
            <h2 className="text-base font-medium text-white">💰 {t('title')}</h2>
            <BudgetPanelInputs
                initial={{
                    day_rate: project.day_rate,
                    admin_fee_pct: project.admin_fee_pct,
                    complexity_companies: project.complexity_companies,
                    complexity_industry: project.complexity_industry,
                    complexity_entity_type: project.complexity_entity_type,
                    accelerator_discount_pct: project.accelerator_discount_pct,
                }}
                region={project.region}
                disabled={disabled}
                onCommit={onProjectPatch}
            />
            <BudgetPanelSections result={result} region={project.region} />
            <BudgetPanelAccelerators totals={acceleratorsTotals} region={project.region} />
            {modifications.length > 0 && (
                <BudgetPanelTechnical
                    totals={modificationsTotals}
                    adminFeePct={project.admin_fee_pct}
                    region={project.region}
                    dayRate={project.day_rate}
                />
            )}
            {licensingTotals && (
                <BudgetPanelLicensing
                    totals={licensingTotals}
                    region={project.region}
                />
            )}
            <BudgetPanelGrandTotal
                implementationPlusTechnical={result.total_cost}
                acceleratorsAnnual={acceleratorsTotals.total_annual}
                licensingYear1={licensingTotals?.year_1_total ?? 0}
                region={project.region}
            />
        </aside>
    );
}
