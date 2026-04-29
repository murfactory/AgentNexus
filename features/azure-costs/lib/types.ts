export interface CostRow {
    name: string;
    cost: number;
    services?: CostRow[];
}

export interface MonthlyCostRow {
    month: string;   // ISO 'YYYY-MM-01'
    cost: number;
}

export interface CostBreakdown {
    currency: string;
    rows: CostRow[];
    total: number;
}

export interface CostOverview {
    subscriptionId: string;
    fetchedAt: string;          // ISO datetime
    stale: boolean;             // true if served from cache older than TTL
    currency: string;
    mtd: {                       // current month-to-date
        total: number;
        byService: CostRow[];
        byResourceGroup: CostRow[];
    };
    previousMonth: {             // previous full month
        total: number;
        byService: CostRow[];
    };
    monthlyTrend: MonthlyCostRow[]; // last 12 months incl. current MTD
    deltaPct: number | null;        // (mtd.total - previousMonth.total) / previousMonth.total * 100
}
