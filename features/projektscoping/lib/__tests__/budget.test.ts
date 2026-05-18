import { describe, it, expect } from 'vitest';
import { computeBudget } from '../budget';

describe('computeBudget', () => {
    it('includes modificationDays in subtotal + admin fee', () => {
        const result = computeBudget({
            project: { day_rate: 800, admin_fee_pct: 0.05, complexity_companies: 1, complexity_industry: 1, complexity_entity_type: 1 },
            tree: [],
            sectionAdjustments: new Map(),
            modificationDays: 5,
        });
        expect(result.subtotal_days).toBe(5);
        expect(result.subtotal_cost).toBe(4000);    // 5 × 800
        expect(result.admin_fee_amt).toBe(200);     // 4000 × 0.05
        expect(result.total_cost).toBe(4200);
    });
});
