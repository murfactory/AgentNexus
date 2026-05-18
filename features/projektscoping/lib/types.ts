export type Region = 'US' | 'DE';
export type ProjectStatus = 'draft' | 'in_review' | 'won' | 'lost' | 'archived';

export interface ProjectListItem {
    id: number;                  // ScopingProjects.id (INT)
    name: string;                // Projects.name
    description: string | null;
    region: Region;
    status: ProjectStatus;
    created_by: string;          // ScopingProjects.created_by
    created_at: string;
    updated_at: string;
    project_id: string;          // Projects.id (UUID)
    day_rate: number | null;
    admin_fee_pct: number;
    complexity_companies: number;
    complexity_industry: number;
    complexity_entity_type: number;
    accelerator_discount_pct: number;
}

export interface CatalogGroup {
    id: number;
    code: string;
    name: string;
    sort_order: number;
    is_active: boolean;
    sections: CatalogSection[];
}

export interface CatalogSection {
    id: number;
    group_id: number;
    code: string;
    name: string;
    sort_order: number;
    default_multiplier: number;
    is_active: boolean;
    items: CatalogItem[];
}

export interface CatalogItem {
    id: number;
    section_id: number;
    code: string;
    name: string;
    description: string | null;
    multiplier: number;
    default_in_scope: boolean;
    is_active: boolean;
    sort_order: number;
    applicable_regions: 'US' | 'DE' | 'US,DE';
    monthly_price: number | null;
    is_accelerator: boolean;
}

export type LicenseBillingCycle = 'monthly' | 'one_time';

export type ScopeLicenseCatalog = {
    id: number;
    code: string;
    name: string;
    unit_price: number;
    billing_cycle: LicenseBillingCycle;
    description: string | null;
    sort_order: number;
    is_active: boolean;
};

export type ScopingProjectLicense = {
    id: number;
    catalog_license_id: number | null;
    catalog_name: string | null;
    catalog_unit_price: number | null;
    custom_name: string | null;
    qty: number;
    unit_price_override: number | null;
    billing_cycle: LicenseBillingCycle;
    comments: string | null;
    sort_order: number;
};

export type { Modification, ModificationType } from './modifications';

export interface ScopeItemState {
    in_scope: boolean;
    integration: boolean;
    standard_workflow: boolean;
    comments: string | null;
    deprecated?: boolean;
}

export interface ScopeTreeNode extends CatalogGroup {
    sections: (CatalogSection & {
        items: (CatalogItem & { state: ScopeItemState })[];
    })[];
}
