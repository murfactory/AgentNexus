import { describe, it, expect } from 'vitest';
import { computeModificationsTotals } from '../modifications';

const make = (id: number, type: 'modification'|'integration'|'customization'|'configuration', days: number) => ({
    id, name: `m${id}`, type, days, description: null, sort_order: id,
});

describe('computeModificationsTotals', () => {
    it('returns zero totals for empty input', () => {
        const t = computeModificationsTotals([], 800);
        expect(t.total_days).toBe(0);
        expect(t.total_cost).toBe(0);
        expect(t.by_type).toEqual({ modification: 0, integration: 0, customization: 0, configuration: 0 });
    });

    it('null day_rate gives null total_cost', () => {
        const t = computeModificationsTotals([make(1, 'modification', 5)], null);
        expect(t.total_days).toBe(5);
        expect(t.total_cost).toBeNull();
    });

    it('aggregates by_type and totals correctly', () => {
        const t = computeModificationsTotals([
            make(1, 'modification', 2),
            make(2, 'integration', 3),
            make(3, 'integration', 1),
            make(4, 'customization', 4),
        ], 800);
        expect(t.total_days).toBe(10);
        expect(t.total_cost).toBe(8000);
        expect(t.by_type.modification).toBe(2);
        expect(t.by_type.integration).toBe(4);
        expect(t.by_type.customization).toBe(4);
        expect(t.by_type.configuration).toBe(0);
    });

    it('handles days=0 row included without effect on totals', () => {
        const t = computeModificationsTotals([
            make(1, 'modification', 0),
            make(2, 'modification', 3),
        ], 800);
        expect(t.total_days).toBe(3);
    });

    it('handles fractional days (decimals)', () => {
        const t = computeModificationsTotals([
            make(1, 'integration', 2.5),
            make(2, 'modification', 0.25),
        ], 1000);
        expect(t.total_days).toBe(2.75);
        expect(t.total_cost).toBe(2750);
    });

    it('handles large days into millions territory', () => {
        const t = computeModificationsTotals([make(1, 'modification', 2000)], 1000);
        expect(t.total_cost).toBe(2_000_000);
    });
});
