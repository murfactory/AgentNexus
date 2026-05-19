import { describe, it, expect } from 'vitest';
import { computeTimeline } from '../timeline';

describe('computeTimeline', () => {
    it('returns null for null cost', () => {
        expect(computeTimeline(null)).toBeNull();
    });

    it('returns null for $0 cost', () => {
        expect(computeTimeline(0)).toBeNull();
    });

    it('small project ($100k) → bracket 3, staffing+5 phases+MAS', () => {
        const r = computeTimeline(100_000, 2)!;
        expect(r.bracket).toBe(3);
        const staff = r.segments.find(s => s.key === 'staffing');
        expect(staff?.start_month).toBe(1);
        expect(staff?.end_month).toBe(2);
        const mob = r.segments.find(s => s.key === 'mobilize');
        expect(mob?.start_month).toBe(3);
        // 2 staffing + 1 mob + 2 impl + 1 dep + 1 go = 7, +3 MAS = 10
        expect(r.total_months).toBe(10);
    });

    it('large project ($800k) → bracket 6, longer implementation', () => {
        const r = computeTimeline(800_000, 2)!;
        expect(r.bracket).toBe(6);
        const impl = r.segments.find(s => s.key === 'implementation')!;
        expect(impl.end_month - impl.start_month + 1).toBe(4); // 4 months impl
    });

    it('staffing_delay=0 → no staffing segment', () => {
        const r = computeTimeline(100_000, 0)!;
        expect(r.segments.find(s => s.key === 'staffing')).toBeUndefined();
        const mob = r.segments.find(s => s.key === 'mobilize')!;
        expect(mob.start_month).toBe(1);
    });

    it('phases are sequential', () => {
        const r = computeTimeline(300_000, 2)!;
        const mob = r.segments.find(s => s.key === 'mobilize')!;
        const impl = r.segments.find(s => s.key === 'implementation')!;
        const dep = r.segments.find(s => s.key === 'deployment')!;
        const go = r.segments.find(s => s.key === 'go_live')!;
        expect(impl.start_month).toBe(mob.end_month + 1);
        expect(dep.start_month).toBe(impl.end_month + 1);
        expect(go.start_month).toBe(dep.end_month + 1);
    });
});
