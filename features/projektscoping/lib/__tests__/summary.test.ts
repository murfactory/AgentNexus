import { describe, it, expect } from 'vitest';
import { computeSummary } from '../summary';
import type { BudgetResult } from '../budget';
import type { LicensingTotals } from '../licensing';
import type { AcceleratorsTotals } from '../accelerators';
import type { ModificationsTotals } from '../modifications';

const emptyBudget = (subtotal_cost: number | null = null, subtotal_days = 0): BudgetResult => ({
    sections: [],
    subtotal_days,
    subtotal_cost,
    admin_fee_amt: null,
    total_cost: null,
});

const emptyLic: LicensingTotals = {
    lines: [],
    total_monthly: 0,
    total_annual: 0,
    total_one_time: 0,
    year_1_total: 0,
    currency: 'USD',
};

const emptyAcc: AcceleratorsTotals = {
    lines: [],
    total_monthly: 0,
    total_annual: 0,
    discount_pct: 0,
    currency: 'USD',
};

const emptyMods: ModificationsTotals = {
    total_days: 0,
    by_type: { modification: 0, integration: 0, customization: 0, configuration: 0 },
    total_cost: null,
};

describe('computeSummary', () => {
    it('day_rate=null → all costs null', () => {
        const r = computeSummary({
            budget: emptyBudget(null),
            licensing: emptyLic,
            accelerators: emptyAcc,
            modifications: emptyMods,
            adminFeePct: 0.05,
            region: 'US',
        });
        expect(r.one_time_services_total).toBeNull();
        expect(r.year_1_total).toBeNull();
        expect(r.currency).toBe('USD');
    });

    it('functional only — PM is 15% of functional, admin fee on (F+T+PM)', () => {
        // Budget: 18 days × $800 = $14,400 functional
        const budget = emptyBudget(14400, 18);
        const r = computeSummary({
            budget,
            licensing: emptyLic,
            accelerators: emptyAcc,
            modifications: emptyMods,
            adminFeePct: 0.05,
            region: 'US',
        });
        const functional = r.buckets.find(b => b.label === 'implementation_functional')!;
        const pm = r.buckets.find(b => b.label === 'project_management')!;
        expect(functional.cost).toBe(14400);
        expect(pm.cost).toBeCloseTo(14400 * 0.15);
        // subtotal = F + T + PM = 14400 + 0 + 2160 = 16560
        // admin_fee = 16560 * 0.05 = 828
        // one_time_total = 17388
        expect(r.one_time_services_subtotal).toBeCloseTo(16560);
        expect(r.one_time_services_total).toBeCloseTo(17388);
    });

    it('with mods + lic + acc → year_1 + 5-year compose correctly', () => {
        const budget = emptyBudget(20000, 25);
        const mods: ModificationsTotals = {
            total_days: 5,
            by_type: { modification: 0, integration: 5, customization: 0, configuration: 0 },
            total_cost: 4000,
        };
        const lic: LicensingTotals = {
            lines: [{ id: 1, name: 'Essential', effective_price: 70, qty: 10, billing_cycle: 'monthly', is_custom: false, is_override: false, line_total: 700 }],
            total_monthly: 700,
            total_annual: 8400,
            total_one_time: 2000,
            year_1_total: 10400,
            currency: 'USD',
        };
        const acc: AcceleratorsTotals = {
            lines: [],
            total_monthly: 0,
            total_annual: 1200,
            discount_pct: 0,
            currency: 'USD',
        };
        const r = computeSummary({
            budget,
            licensing: lic,
            accelerators: acc,
            modifications: mods,
            adminFeePct: 0.05,
            region: 'US',
        });
        // functional = 20000 - 4000 = 16000
        // technical = 4000
        // pm = (16000+4000) * 0.15 = 3000
        // subtotal = 23000
        // admin_fee = 1150
        // one_time_total = 24150
        expect(r.one_time_services_total).toBeCloseTo(24150);
        // year_1 = 24150 + 10400 + 1200 = 35750
        expect(r.year_1_total).toBeCloseTo(35750);
        // recurring annual = 8400 + 1200 = 9600
        expect(r.recurring_annual).toBe(9600);
        // 5-year:
        //   y1: oneTime = 24150 + 2000 = 26150, recurring = 8400 + 1200 = 9600, total = 35750
        //   y2-5: 9600 each → 4 × 9600 = 38400
        //   5-year-total = 35750 + 38400 = 74150
        expect(r.five_year_total).toBeCloseTo(74150);
        expect(r.five_year[0].total).toBeCloseTo(35750);
        expect(r.five_year[1].total).toBe(9600);
        expect(r.five_year[4].cumulative).toBeCloseTo(74150);
    });

    it('DE region → currency EUR', () => {
        const r = computeSummary({
            budget: emptyBudget(0, 0),
            licensing: emptyLic,
            accelerators: emptyAcc,
            modifications: emptyMods,
            adminFeePct: 0.05,
            region: 'DE',
        });
        expect(r.currency).toBe('EUR');
    });
});
