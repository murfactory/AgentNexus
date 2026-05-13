// Pure math for licensing totals. Re-usable client + server.

export type LicenseBillingCycle = 'monthly' | 'one_time';

export type LicenseLineInput = {
    id: number;
    catalog_unit_price: number | null;   // from joined catalog, null for custom lines
    catalog_name: string | null;          // from joined catalog, null for custom lines
    custom_name: string | null;
    unit_price_override: number | null;
    qty: number;
    billing_cycle: LicenseBillingCycle;
};

export type LicenseLineResolved = {
    id: number;
    name: string;
    effective_price: number;
    qty: number;
    billing_cycle: LicenseBillingCycle;
    is_custom: boolean;
    is_override: boolean;
    line_total: number;
};

export type LicensingTotals = {
    lines: LicenseLineResolved[];
    total_monthly: number;
    total_annual: number;
    total_one_time: number;
    year_1_total: number;
    currency: 'USD' | 'EUR';
};

export function computeLicensingTotals(
    lines: LicenseLineInput[],
    region: 'US' | 'DE'
): LicensingTotals {
    const resolved: LicenseLineResolved[] = lines.map(l => {
        const is_custom = l.catalog_unit_price === null;
        const catalog_price = l.catalog_unit_price ?? 0;
        const effective_price = l.unit_price_override ?? catalog_price;
        const name = l.custom_name ?? l.catalog_name ?? '';
        const is_override = !is_custom && l.unit_price_override !== null && l.unit_price_override !== catalog_price;
        const line_total = l.qty * effective_price;
        return {
            id: l.id,
            name,
            effective_price,
            qty: l.qty,
            billing_cycle: l.billing_cycle,
            is_custom,
            is_override,
            line_total,
        };
    });

    const total_monthly = resolved
        .filter(r => r.billing_cycle === 'monthly')
        .reduce((s, r) => s + r.line_total, 0);
    const total_one_time = resolved
        .filter(r => r.billing_cycle === 'one_time')
        .reduce((s, r) => s + r.line_total, 0);
    const total_annual = total_monthly * 12;
    const year_1_total = total_annual + total_one_time;

    return {
        lines: resolved,
        total_monthly,
        total_annual,
        total_one_time,
        year_1_total,
        currency: region === 'US' ? 'USD' : 'EUR',
    };
}
