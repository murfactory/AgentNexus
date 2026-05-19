// features/projektscoping/lib/summary.ts

import type { BudgetResult } from './budget';
import type { LicensingTotals } from './licensing';
import type { ModificationsTotals } from './modifications';
import type { AcceleratorsTotals } from './accelerators';

export type SummaryBucket = {
    label: 'implementation_functional' | 'implementation_technical' | 'project_management' | 'admin_fee';
    days: number | null;       // null when not applicable (admin_fee, etc.)
    cost: number | null;
};

export type FiveYearRow = {
    year: number;              // 1..5
    one_time: number;
    recurring: number;
    total: number;
    cumulative: number;
};

export type SummaryResult = {
    buckets: SummaryBucket[];
    one_time_services_subtotal: number | null;   // F + T + PM, pre admin-fee
    one_time_services_total: number | null;      // Σ above × (1 + admin_fee)
    year_1_total: number | null;                 // one_time + lic_year_1 + acc_year_1
    recurring_annual: number;                    // lic_annual + acc_annual
    five_year: FiveYearRow[];
    five_year_total: number | null;
    currency: 'USD' | 'EUR';
};

const PM_RATIO = 0.15;          // 15% of (Functional + Technical)

export function computeSummary({
    budget,
    licensing,
    accelerators,
    modifications,
    adminFeePct,
    region,
}: {
    budget: BudgetResult;
    licensing: LicensingTotals | null;
    accelerators: AcceleratorsTotals;
    modifications: ModificationsTotals;
    adminFeePct: number;
    region: 'US' | 'DE';
}): SummaryResult {
    // budget.subtotal_cost already includes Functional (scope items) + Technical (modificationDays).
    // We need to split:
    //   functional = budget.subtotal_cost - modifications.total_cost
    //   technical  = modifications.total_cost
    // Then PM = (functional + technical) × PM_RATIO
    // Then admin_fee = (functional + technical + PM) × adminFeePct
    // Then one_time_services_total = functional + technical + PM + admin_fee

    const functional_cost = budget.subtotal_cost === null
        ? null
        : Math.max(0, budget.subtotal_cost - (modifications.total_cost ?? 0));
    const technical_cost = modifications.total_cost;
    // has_money: we have a rate if budget produced a cost. technical_cost null with 0 days = $0.
    const has_money = functional_cost !== null && (technical_cost !== null || modifications.total_days === 0);
    const tech_cost_val = technical_cost ?? 0;
    const pm_cost = has_money
        ? (functional_cost! + tech_cost_val) * PM_RATIO
        : null;
    const ft_pm_subtotal = has_money
        ? functional_cost! + tech_cost_val + pm_cost!
        : null;
    const admin_fee_cost = ft_pm_subtotal === null
        ? null
        : ft_pm_subtotal * adminFeePct;
    const one_time_services_total = ft_pm_subtotal === null
        ? null
        : ft_pm_subtotal + admin_fee_cost!;

    const functional_days = budget.subtotal_days - modifications.total_days;
    const technical_days = modifications.total_days;
    const pm_days_estimate = Math.ceil((functional_days + technical_days) * PM_RATIO);

    const buckets: SummaryBucket[] = [
        { label: 'implementation_functional', days: functional_days, cost: functional_cost },
        { label: 'implementation_technical', days: technical_days, cost: technical_cost },
        { label: 'project_management', days: pm_days_estimate, cost: pm_cost },
        { label: 'admin_fee', days: null, cost: admin_fee_cost },
    ];

    const lic_year_1 = licensing?.year_1_total ?? 0;
    const lic_annual = licensing?.total_annual ?? 0;     // monthly × 12 (excludes one_time)
    const acc_annual = accelerators.total_annual;
    const recurring_annual = lic_annual + acc_annual;

    const year_1_total = one_time_services_total === null
        ? null
        : one_time_services_total + lic_year_1 + acc_annual;

    // 5-year rows
    const five_year: FiveYearRow[] = [];
    let cumulative = 0;
    for (let y = 1; y <= 5; y++) {
        const oneTime = y === 1 ? (one_time_services_total ?? 0) + (licensing?.total_one_time ?? 0) : 0;
        const recurring = y === 1
            ? lic_annual + acc_annual           // year 1: full lic_year_1 minus one_time (= lic_annual) + acc_annual
            : recurring_annual;
        const total = oneTime + recurring;
        cumulative += total;
        five_year.push({ year: y, one_time: oneTime, recurring, total, cumulative });
    }
    const five_year_total = cumulative;

    return {
        buckets,
        one_time_services_subtotal: ft_pm_subtotal,
        one_time_services_total,
        year_1_total,
        recurring_annual,
        five_year,
        five_year_total,
        currency: region === 'US' ? 'USD' : 'EUR',
    };
}
