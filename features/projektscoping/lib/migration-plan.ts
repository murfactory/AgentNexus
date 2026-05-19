import type { ScopeTreeNode, ScopeItemState, CatalogItem } from './types';

type ScopedItem = CatalogItem & { state: ScopeItemState };

export type MigrationCategory = 'setup' | 'master' | 'transactional' | 'historical';

export type MigrationTrigger =
    | { kind: 'always_in' }
    | { kind: 'always_out' }
    | { kind: 'section_has_items'; section_code: string };

export type MigrationEntry = {
    name: string;
    category: MigrationCategory;
    trigger: MigrationTrigger;
    approach: string;
    migration_process: string;
};

export type ResolvedMigrationEntry = MigrationEntry & {
    in_scope: boolean;
};

export type MigrationPlanByCategory = Record<MigrationCategory, ResolvedMigrationEntry[]>;

export const MIGRATION_CATALOG: MigrationEntry[] = [
    // Set-Up
    { name: 'RVM Package', category: 'setup', trigger: { kind: 'always_in' }, approach: 'Import', migration_process: 'Configuration Package' },

    // Master Data
    { name: 'Chart of Accounts',          category: 'master', trigger: { kind: 'section_has_items', section_code: 'general-ledger' },     approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Customers, Customer Addresses', category: 'master', trigger: { kind: 'section_has_items', section_code: 'sales-ar' },          approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Vendors, Vendor Addresses',  category: 'master', trigger: { kind: 'section_has_items', section_code: 'purchasing-ap' },       approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Contacts',                   category: 'master', trigger: { kind: 'section_has_items', section_code: 'crm' },                 approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Sales Prices',               category: 'master', trigger: { kind: 'section_has_items', section_code: 'sales-ar' },            approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Purchase Prices',            category: 'master', trigger: { kind: 'section_has_items', section_code: 'purchasing-ap' },       approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Warehouse Locations',        category: 'master', trigger: { kind: 'section_has_items', section_code: 'warehouse-management' },approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Items',                      category: 'master', trigger: { kind: 'section_has_items', section_code: 'inventory' },           approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Variants',                   category: 'master', trigger: { kind: 'section_has_items', section_code: 'inventory' },           approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Bills of Material',          category: 'master', trigger: { kind: 'section_has_items', section_code: 'production' },         approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Routes',                     category: 'master', trigger: { kind: 'section_has_items', section_code: 'production' },         approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Resources (Work Centers)',   category: 'master', trigger: { kind: 'section_has_items', section_code: 'production' },         approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Employees',                  category: 'master', trigger: { kind: 'section_has_items', section_code: 'human-resources' },     approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Fixed Assets',               category: 'master', trigger: { kind: 'section_has_items', section_code: 'fixed-assets' },        approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Jobs',                       category: 'master', trigger: { kind: 'section_has_items', section_code: 'jobs' },                approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Job Tasks',                  category: 'master', trigger: { kind: 'section_has_items', section_code: 'jobs' },                approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Job Planning Lines',         category: 'master', trigger: { kind: 'section_has_items', section_code: 'jobs' },                approach: 'Import', migration_process: 'Configuration Package' },

    // Transactional Data
    { name: 'Open Sales Orders',          category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'sales-ar' },           approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Open Purchase Orders',       category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'purchasing-ap' },      approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Open Production Orders',     category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'production' },        approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'On Hand Inventory Balances', category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'inventory' },          approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Open AR Invoices',           category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'sales-ar' },           approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Open AP Invoices',           category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'purchasing-ap' },      approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Warehouse Transfer Orders',  category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'warehouse-management' },approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Open Bank Transactions',     category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'cash-mgmt' },          approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Fixed Asset Book Value',     category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'fixed-assets' },       approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Fixed Asset Net Depreciation', category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'fixed-assets' },     approach: 'Import', migration_process: 'Configuration Package' },

    // Historical Data
    { name: 'Month-End G/L Balances (2 Years)', category: 'historical', trigger: { kind: 'section_has_items', section_code: 'general-ledger' }, approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Detailed AR History',              category: 'historical', trigger: { kind: 'always_out' }, approach: '—', migration_process: '—' },
    { name: 'Detailed AP History',              category: 'historical', trigger: { kind: 'always_out' }, approach: '—', migration_process: '—' },
    { name: 'Detailed Inventory Transactional History', category: 'historical', trigger: { kind: 'always_out' }, approach: '—', migration_process: '—' },
];

export function computeMigrationPlan(
    tree: ScopeTreeNode[],
): MigrationPlanByCategory {
    const sectionsWithItems = new Set<string>();
    for (const group of tree) {
        for (const section of group.sections) {
            if ((section.items as ScopedItem[]).some(it => it.state?.in_scope)) {
                sectionsWithItems.add(section.code);
            }
        }
    }

    const resolved: ResolvedMigrationEntry[] = MIGRATION_CATALOG.map(entry => {
        let in_scope = false;
        if (entry.trigger.kind === 'always_in') in_scope = true;
        else if (entry.trigger.kind === 'section_has_items') {
            in_scope = sectionsWithItems.has(entry.trigger.section_code);
        }
        return { ...entry, in_scope };
    });

    return {
        setup: resolved.filter(e => e.category === 'setup'),
        master: resolved.filter(e => e.category === 'master'),
        transactional: resolved.filter(e => e.category === 'transactional'),
        historical: resolved.filter(e => e.category === 'historical'),
    };
}
