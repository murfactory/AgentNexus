'use client';
import { useTranslations } from 'next-intl';
import type { ProjectListItem, ScopeTreeNode, ScopingProjectLicense } from '../lib/types';
import type { LicensingTotals } from '../lib/licensing';
import { computeBudget } from '../lib/budget';
import { BudgetPanelInputs } from './budget-panel-inputs';
import { BudgetPanelSections } from './budget-panel-sections';
import { BudgetPanelLicensing } from './budget-panel-licensing';

interface BudgetPanelProps {
    project: ProjectListItem;
    tree: ScopeTreeNode[];
    sectionAdjustments: Map<number, number>;
    licenses: ScopingProjectLicense[];
    licensingTotals: LicensingTotals;
    disabled?: boolean;
    onProjectPatch: (patch: {
        day_rate?: number | null;
        admin_fee_pct?: number;
        complexity_companies?: number;
        complexity_industry?: number;
        complexity_entity_type?: number;
    }) => void;
}

export function BudgetPanel({
    project,
    tree,
    sectionAdjustments,
    licenses: _licenses,
    licensingTotals,
    disabled,
    onProjectPatch,
}: BudgetPanelProps) {
    const t = useTranslations('Projektscoping.budget');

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
                }}
                region={project.region}
                disabled={disabled}
                onCommit={onProjectPatch}
            />
            <BudgetPanelSections result={result} region={project.region} />
            <BudgetPanelLicensing
                totals={licensingTotals}
                implementationTotal={result.total_cost}
                region={project.region}
            />
        </aside>
    );
}
