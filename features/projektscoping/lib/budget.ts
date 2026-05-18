// Pure budget computation — Excel-port of `Scope & Estimate - v20.xlsm`.
// See: docs/superpowers/specs/2026-05-13-projektscoping-phase2-pricing-engine-design.md §5

import type { ScopeTreeNode, CatalogItem, ScopeItemState } from './types';

type ScopedItem = CatalogItem & { state: ScopeItemState };

export interface BudgetInput {
    project: {
        day_rate: number | null;
        admin_fee_pct: number;
        complexity_companies: number;
        complexity_industry: number;
        complexity_entity_type: number;
    };
    tree: ScopeTreeNode[];
    sectionAdjustments: Map<number, number>;   // catalog_section_id → adjustment
    modificationDays?: number;
}

export interface BudgetSectionRow {
    catalog_section_id: number;
    section_name: string;
    sigma: number;
    standard: number;
    days: number;
    adjustment: number;
    cost: number | null;
}

export interface BudgetResult {
    sections: BudgetSectionRow[];
    subtotal_days: number;
    subtotal_cost: number | null;
    admin_fee_amt: number | null;
    total_cost: number | null;
}

export function computeBudget(input: BudgetInput): BudgetResult {
    const { project, tree, sectionAdjustments } = input;
    const complexity =
        project.complexity_companies *
        project.complexity_industry *
        project.complexity_entity_type;
    const rate = project.day_rate;

    const sectionRows: BudgetSectionRow[] = [];
    let subtotalDays = 0;
    let subtotalCost: number | null = rate === null ? null : 0;

    for (const group of tree) {
        for (const section of group.sections) {
            const inScopeItems = (section.items as ScopedItem[]).filter(it => it.state.in_scope);
            const sigma = inScopeItems.reduce((acc, it) => acc + it.multiplier * complexity, 0);
            const standard = section.default_multiplier ?? 1;
            const days = sigma > 0 ? Math.ceil(standard * (1 + sigma)) : 0;
            const adjustment = sectionAdjustments.get(section.id) ?? 0;
            const cost = rate === null ? null : (days + adjustment) * rate;

            sectionRows.push({
                catalog_section_id: section.id,
                section_name: section.name,
                sigma,
                standard,
                days,
                adjustment,
                cost,
            });

            subtotalDays += days;
            if (subtotalCost !== null && cost !== null) subtotalCost += cost;
        }
    }

    const modDays = input.modificationDays ?? 0;
    const modCost = rate === null ? null : modDays * rate;
    subtotalDays += modDays;
    if (subtotalCost !== null && modCost !== null) subtotalCost += modCost;

    const adminFeeAmt = subtotalCost === null ? null : subtotalCost * project.admin_fee_pct;
    const totalCost = subtotalCost === null ? null : subtotalCost + (adminFeeAmt ?? 0);

    return {
        sections: sectionRows,
        subtotal_days: subtotalDays,
        subtotal_cost: subtotalCost,
        admin_fee_amt: adminFeeAmt,
        total_cost: totalCost,
    };
}
