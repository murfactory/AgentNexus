import { describe, it, expect } from 'vitest';
import { computeAcceleratorsTotals } from '../accelerators';

const make = (id: number, name: string, price: number | null, in_scope: boolean) =>
    ({ catalog_item_id: id, name, monthly_price: price, in_scope });

describe('computeAcceleratorsTotals', () => {
    it('returns zero totals for empty input', () => {
        const t = computeAcceleratorsTotals([], 'US', 0);
        expect(t.total_monthly).toBe(0);
        expect(t.total_annual).toBe(0);
        expect(t.lines).toHaveLength(0);
    });

    it('filters items with null monthly_price', () => {
        const t = computeAcceleratorsTotals([
            make(1, 'A', null, true),
            make(2, 'B', 100, true),
        ], 'US', 0);
        expect(t.lines).toHaveLength(1);
        expect(t.total_monthly).toBe(100);
    });

    it('filters items not in_scope', () => {
        const t = computeAcceleratorsTotals([
            make(1, 'A', 200, false),
            make(2, 'B', 100, true),
        ], 'US', 0);
        expect(t.lines).toHaveLength(1);
        expect(t.total_monthly).toBe(100);
    });

    it('applies discount to each line', () => {
        const t = computeAcceleratorsTotals([
            make(1, 'A', 200, true),
            make(2, 'B', 100, true),
        ], 'US', 0.1);
        expect(t.lines[0].effective_price).toBeCloseTo(180);
        expect(t.lines[1].effective_price).toBeCloseTo(90);
        expect(t.total_monthly).toBeCloseTo(270);
        expect(t.total_annual).toBeCloseTo(3240);
    });

    it('uses EUR for DE region', () => {
        const t = computeAcceleratorsTotals([make(1, 'A', 100, true)], 'DE', 0);
        expect(t.currency).toBe('EUR');
        expect(t.total_monthly).toBe(100);
    });

    it('treats monthly_price=0 as inactive', () => {
        const t = computeAcceleratorsTotals([make(1, 'A', 0, true)], 'US', 0);
        expect(t.lines).toHaveLength(0);
        expect(t.total_monthly).toBe(0);
    });
});
