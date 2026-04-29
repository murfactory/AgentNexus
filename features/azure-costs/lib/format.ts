export function formatMoney(value: number, currency: string): string {
    const locale = currency === "EUR" ? "de-DE" : "en-US";
    return new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
        maximumFractionDigits: 2,
    }).format(value);
}

export function formatMonth(isoMonth: string, locale = "de-DE"): string {
    const d = new Date(isoMonth);
    return d.toLocaleDateString(locale, { month: "short", year: "2-digit" });
}

export function formatDateTime(iso: string, locale = "de-DE"): string {
    return new Date(iso).toLocaleString(locale, {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

/** Returns top-N items + a synthetic "Sonstige" bucket for the rest. */
export function topNWithRest<T extends { name: string; cost: number }>(
    items: T[],
    n: number,
    restLabel = "Sonstige"
): Array<{ name: string; cost: number }> {
    if (items.length <= n) return items;
    const top = items.slice(0, n);
    const rest = items.slice(n).reduce((sum, r) => sum + r.cost, 0);
    if (rest <= 0) return top;
    return [...top, { name: restLabel, cost: rest }];
}

/** Stable color palette for service/RG slices. */
export const CHART_COLORS = [
    "#009cde", // RSM blue
    "#22d3ee", // cyan
    "#a78bfa", // purple
    "#f59e0b", // amber
    "#ec4899", // pink
    "#10b981", // emerald
    "#f97316", // orange
    "#6366f1", // indigo
    "#84cc16", // lime
    "#fb7185", // rose
    "#475569", // slate (rest bucket)
];

export function colorFor(index: number): string {
    return CHART_COLORS[index % CHART_COLORS.length];
}
