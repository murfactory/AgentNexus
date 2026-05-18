export type ModificationType = 'modification' | 'integration' | 'customization' | 'configuration';

export type Modification = {
    id: number;
    name: string;
    type: ModificationType;
    days: number;
    description: string | null;
    sort_order: number;
};

export type ModificationsTotals = {
    total_days: number;
    by_type: Record<ModificationType, number>;
    total_cost: number | null;
};

export function computeModificationsTotals(
    mods: Modification[],
    dayRate: number | null,
): ModificationsTotals {
    const by_type: Record<ModificationType, number> = {
        modification: 0, integration: 0, customization: 0, configuration: 0,
    };
    let total_days = 0;
    for (const m of mods) {
        by_type[m.type] += m.days;
        total_days += m.days;
    }
    const total_cost = dayRate === null ? null : total_days * dayRate;
    return { total_days, by_type, total_cost };
}
