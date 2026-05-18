export type AcceleratorInput = {
    catalog_item_id: number;
    name: string;
    monthly_price: number | null;
    in_scope: boolean;
};

export type AcceleratorLine = {
    catalog_item_id: number;
    name: string;
    monthly_price: number;
    effective_price: number;
    monthly_line: number;
};

export type AcceleratorsTotals = {
    lines: AcceleratorLine[];
    total_monthly: number;
    total_annual: number;
    discount_pct: number;
    currency: 'USD' | 'EUR';
};

export function computeAcceleratorsTotals(
    items: AcceleratorInput[],
    region: 'US' | 'DE',
    discountPct: number,
): AcceleratorsTotals {
    const lines: AcceleratorLine[] = items
        .filter(i => i.in_scope && i.monthly_price !== null && i.monthly_price > 0)
        .map(i => {
            const base = i.monthly_price ?? 0;
            const effective_price = base * (1 - discountPct);
            return {
                catalog_item_id: i.catalog_item_id,
                name: i.name,
                monthly_price: base,
                effective_price,
                monthly_line: effective_price,
            };
        });
    const total_monthly = lines.reduce((s, l) => s + l.monthly_line, 0);
    return {
        lines,
        total_monthly,
        total_annual: total_monthly * 12,
        discount_pct: discountPct,
        currency: region === 'US' ? 'USD' : 'EUR',
    };
}
