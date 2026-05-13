import { describe, it, expect } from 'vitest';
import { computeLicensingTotals } from '../licensing';

describe('computeLicensingTotals', () => {
    it('returns zero totals for empty input', () => {
        const t = computeLicensingTotals([], 'US');
        expect(t.total_monthly).toBe(0);
        expect(t.year_1_total).toBe(0);
        expect(t.currency).toBe('USD');
    });

    it('computes monthly only (catalog row)', () => {
        const t = computeLicensingTotals([
            { id: 1, catalog_unit_price: 70, catalog_name: 'Essential', custom_name: null, unit_price_override: null, qty: 10, billing_cycle: 'monthly' },
        ], 'US');
        expect(t.total_monthly).toBe(700);
        expect(t.total_annual).toBe(8400);
        expect(t.total_one_time).toBe(0);
        expect(t.year_1_total).toBe(8400);
        expect(t.lines[0].is_custom).toBe(false);
        expect(t.lines[0].is_override).toBe(false);
    });

    it('applies override and marks is_override', () => {
        const t = computeLicensingTotals([
            { id: 2, catalog_unit_price: 70, catalog_name: 'Essential', custom_name: null, unit_price_override: 95, qty: 2, billing_cycle: 'monthly' },
        ], 'US');
        expect(t.lines[0].effective_price).toBe(95);
        expect(t.lines[0].is_override).toBe(true);
        expect(t.total_monthly).toBe(190);
    });

    it('handles one_time custom line', () => {
        const t = computeLicensingTotals([
            { id: 3, catalog_unit_price: null, catalog_name: null, custom_name: 'SmartList', unit_price_override: 2000, qty: 1, billing_cycle: 'one_time' },
        ], 'US');
        expect(t.lines[0].is_custom).toBe(true);
        expect(t.lines[0].name).toBe('SmartList');
        expect(t.total_one_time).toBe(2000);
        expect(t.total_monthly).toBe(0);
        expect(t.year_1_total).toBe(2000);
    });

    it('mixes monthly + one_time correctly', () => {
        const t = computeLicensingTotals([
            { id: 1, catalog_unit_price: 70, catalog_name: 'E', custom_name: null, unit_price_override: null, qty: 10, billing_cycle: 'monthly' },
            { id: 2, catalog_unit_price: null, catalog_name: null, custom_name: 'SmartList', unit_price_override: 2000, qty: 1, billing_cycle: 'one_time' },
        ], 'US');
        expect(t.year_1_total).toBe(8400 + 2000);
    });

    it('treats qty=0 as zero total but keeps the line', () => {
        const t = computeLicensingTotals([
            { id: 1, catalog_unit_price: 70, catalog_name: 'E', custom_name: null, unit_price_override: null, qty: 0, billing_cycle: 'monthly' },
        ], 'US');
        expect(t.lines).toHaveLength(1);
        expect(t.total_monthly).toBe(0);
    });

    it('uses EUR symbol for DE region (numbers unchanged)', () => {
        const t = computeLicensingTotals([
            { id: 1, catalog_unit_price: 70, catalog_name: 'E', custom_name: null, unit_price_override: null, qty: 10, billing_cycle: 'monthly' },
        ], 'DE');
        expect(t.currency).toBe('EUR');
        expect(t.total_monthly).toBe(700);
    });
});
