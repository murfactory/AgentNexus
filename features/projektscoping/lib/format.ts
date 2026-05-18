export function fmtCurrency(value: number | null, region: 'US' | 'DE'): string {
    if (value === null) return '—';
    const symbol = region === 'US' ? '$' : '€';
    const abs = Math.abs(value);
    if (value === 0) return `${symbol}0`;
    if (abs >= 1_000_000) return `${symbol}${(value / 1_000_000).toFixed(1)}M`;
    if (abs >= 1_000)     return `${symbol}${(value / 1_000).toFixed(1)}k`;
    return `${symbol}${value.toFixed(0)}`;
}
