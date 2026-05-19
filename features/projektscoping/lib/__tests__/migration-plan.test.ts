import { describe, it, expect } from 'vitest';
import { computeMigrationPlan } from '../migration-plan';
import type { ScopeTreeNode } from '../types';

// Helper: single group with a 'sales-ar' section that has one in-scope item
function treeWithSalesArInScope(): ScopeTreeNode[] {
    return [
        {
            id: 1,
            code: 'financials',
            name: 'Financials',
            sort_order: 1,
            is_active: true,
            sections: [
                {
                    id: 10,
                    group_id: 1,
                    code: 'sales-ar',
                    name: 'Sales / AR',
                    sort_order: 1,
                    default_multiplier: 1,
                    is_active: true,
                    items: [
                        {
                            id: 100,
                            section_id: 10,
                            code: 'sales-basic',
                            name: 'Sales Basic',
                            description: null,
                            multiplier: 1,
                            default_in_scope: true,
                            is_active: true,
                            sort_order: 1,
                            applicable_regions: 'US,DE',
                            monthly_price: null,
                            is_accelerator: false,
                            state: { in_scope: true, integration: false, standard_workflow: true, comments: null },
                        },
                    ],
                },
            ],
        },
    ];
}

describe('computeMigrationPlan', () => {
    it('empty tree — only always_in entries are in_scope, rest false', () => {
        const plan = computeMigrationPlan([]);
        // RVM Package is always_in → must be in scope
        const rvm = plan.setup.find(e => e.name === 'RVM Package');
        expect(rvm).toBeDefined();
        expect(rvm!.in_scope).toBe(true);

        // All section-triggered entries must be out of scope
        const allEntries = [
            ...plan.master,
            ...plan.transactional,
            ...plan.historical,
        ];
        for (const entry of allEntries) {
            if (entry.trigger.kind !== 'always_in') {
                expect(entry.in_scope).toBe(false);
            }
        }
    });

    it('tree with 1 in-scope item in sales-ar activates the correct entries', () => {
        const plan = computeMigrationPlan(treeWithSalesArInScope());

        // These four entries are triggered by 'sales-ar'
        const customers = plan.master.find(e => e.name === 'Customers, Customer Addresses');
        const salesPrices = plan.master.find(e => e.name === 'Sales Prices');
        const openSalesOrders = plan.transactional.find(e => e.name === 'Open Sales Orders');
        const openARInvoices = plan.transactional.find(e => e.name === 'Open AR Invoices');

        expect(customers!.in_scope).toBe(true);
        expect(salesPrices!.in_scope).toBe(true);
        expect(openSalesOrders!.in_scope).toBe(true);
        expect(openARInvoices!.in_scope).toBe(true);
    });

    it('always_out entries stay false regardless of any in-scope sections', () => {
        const plan = computeMigrationPlan(treeWithSalesArInScope());

        const detailedAR = plan.historical.find(e => e.name === 'Detailed AR History');
        const detailedAP = plan.historical.find(e => e.name === 'Detailed AP History');
        const detailedInv = plan.historical.find(e => e.name === 'Detailed Inventory Transactional History');

        expect(detailedAR!.in_scope).toBe(false);
        expect(detailedAP!.in_scope).toBe(false);
        expect(detailedInv!.in_scope).toBe(false);
    });

    it('section with all items out-of-scope does not trigger section entries', () => {
        const treeAllOut: ScopeTreeNode[] = [
            {
                id: 1,
                code: 'financials',
                name: 'Financials',
                sort_order: 1,
                is_active: true,
                sections: [
                    {
                        id: 10,
                        group_id: 1,
                        code: 'sales-ar',
                        name: 'Sales / AR',
                        sort_order: 1,
                        default_multiplier: 1,
                        is_active: true,
                        items: [
                            {
                                id: 100,
                                section_id: 10,
                                code: 'sales-basic',
                                name: 'Sales Basic',
                                description: null,
                                multiplier: 1,
                                default_in_scope: false,
                                is_active: true,
                                sort_order: 1,
                                applicable_regions: 'US,DE',
                                monthly_price: null,
                                is_accelerator: false,
                                state: { in_scope: false, integration: false, standard_workflow: false, comments: null },
                            },
                        ],
                    },
                ],
            },
        ];

        const plan = computeMigrationPlan(treeAllOut);

        const customers = plan.master.find(e => e.name === 'Customers, Customer Addresses');
        const openSalesOrders = plan.transactional.find(e => e.name === 'Open Sales Orders');

        expect(customers!.in_scope).toBe(false);
        expect(openSalesOrders!.in_scope).toBe(false);
    });
});
