// features/projektscoping/lib/timeline.ts

export type TimelineSegmentKey =
    | 'staffing'
    | 'mobilize'
    | 'implementation'
    | 'deployment'
    | 'go_live'
    | 'project_management'
    | 'managed_app_services';

export type TimelineSegment = {
    key: TimelineSegmentKey;
    start_month: number;        // 1-indexed
    end_month: number;          // inclusive
};

export type TimelineResult = {
    bracket: 3 | 4 | 5 | 6;     // duration bracket
    total_months: number;
    segments: TimelineSegment[];
    staffing_delay_months: number;
};

const COST_BRACKETS: Array<{ threshold: number; bracket: 3 | 4 | 5 | 6 }> = [
    { threshold: 250_000, bracket: 3 },
    { threshold: 350_000, bracket: 4 },
    { threshold: 500_000, bracket: 5 },
    { threshold: Infinity, bracket: 6 },
];
const DURATIONS: Record<3 | 4 | 5 | 6, { mobilize: number; implementation: number; deployment: number; go_live: number }> = {
    3: { mobilize: 1, implementation: 2, deployment: 1, go_live: 1 },     // ceiled 0.5/1.5 → 1/2
    4: { mobilize: 1, implementation: 2, deployment: 1, go_live: 1 },
    5: { mobilize: 1, implementation: 3, deployment: 1, go_live: 1 },
    6: { mobilize: 1, implementation: 4, deployment: 1, go_live: 1 },
};

export function computeTimeline(
    totalOneTime: number | null,
    staffingDelayMonths: number = 2,
): TimelineResult | null {
    if (totalOneTime === null || totalOneTime <= 0) return null;

    const bracket = COST_BRACKETS.find(b => totalOneTime <= b.threshold)!.bracket;
    const dur = DURATIONS[bracket];

    // Sequential layout from month = staffingDelayMonths + 1.
    let cursor = staffingDelayMonths + 1;
    const segments: TimelineSegment[] = [];

    if (staffingDelayMonths > 0) {
        segments.push({ key: 'staffing', start_month: 1, end_month: staffingDelayMonths });
    }
    segments.push({ key: 'mobilize', start_month: cursor, end_month: cursor + dur.mobilize - 1 });
    cursor += dur.mobilize;
    segments.push({ key: 'implementation', start_month: cursor, end_month: cursor + dur.implementation - 1 });
    cursor += dur.implementation;
    segments.push({ key: 'deployment', start_month: cursor, end_month: cursor + dur.deployment - 1 });
    cursor += dur.deployment;
    segments.push({ key: 'go_live', start_month: cursor, end_month: cursor + dur.go_live - 1 });
    cursor += dur.go_live;

    const go_live_end = cursor - 1;
    const project_mgmt_start = segments.find(s => s.key === 'mobilize')!.start_month;

    segments.push({ key: 'project_management', start_month: project_mgmt_start, end_month: go_live_end });
    segments.push({ key: 'managed_app_services', start_month: go_live_end + 1, end_month: go_live_end + 3 });

    return {
        bracket,
        total_months: go_live_end + 3,
        segments,
        staffing_delay_months: staffingDelayMonths,
    };
}
