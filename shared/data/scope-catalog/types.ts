// shared/data/scope-catalog/types.ts
// Source-of-truth types for the scope catalog seeds.

export interface CatalogItemSeed {
    code: string;
    name: string;
    description?: string;
    multiplier: number;
    default_in_scope?: boolean;
    sort_order?: number;
}

export interface CatalogSectionSeed {
    code: string;
    name: string;
    default_multiplier?: number;
    sort_order?: number;
    items: CatalogItemSeed[];
}

export interface CatalogGroupSeed {
    code: string;
    name: string;
    sort_order?: number;
    sections: CatalogSectionSeed[];
}

export interface CatalogRegionSeed {
    region: 'US' | 'DE';
    groups: CatalogGroupSeed[];
}
