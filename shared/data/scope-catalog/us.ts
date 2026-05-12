// shared/data/scope-catalog/us.ts
// Generated from the RSM Excel scope sheet via scripts/extract-scope-catalog.py
// + scripts/json-to-ts-seed.py. Edit by hand from here on; this file is the
// source-of-truth for the seed migration.
import type { CatalogRegionSeed } from './types';

export const US_SEED: CatalogRegionSeed = {
    region: 'US',
    groups: [
        {
            code: 'order-to-cash',
            name: 'Order to Cash',
            sort_order: 10,
            sections: [
                {
                    code: 'sales-ar',
                    name: 'Sales / AR',
                    default_multiplier: 1,
                    sort_order: 10,
                    items: [
                        { code: 'customer-management', name: 'Customer Management', multiplier: 0.2, default_in_scope: true, sort_order: 10 },
                        { code: 'sales-quotations', name: 'Sales Quotations', multiplier: 0.1, sort_order: 20 },
                        { code: 'sales-order-management', name: 'Sales Order Management', multiplier: 0.2, sort_order: 30 },
                        { code: 'sales-pricing-discounting', name: 'Sales Pricing/Discounting', multiplier: 0.1, sort_order: 40 },
                        { code: 'drop-shipments', name: 'Drop Shipments', multiplier: 0.1, sort_order: 50 },
                        { code: 'campaign-pricing', name: 'Campaign Pricing', multiplier: 0.1, sort_order: 60 },
                        { code: 'intercompany-sales-orders', name: 'Intercompany Sales Orders', multiplier: 0.2, sort_order: 70 },
                        { code: 'returns-order-management', name: 'Returns Order Management', multiplier: 0.1, sort_order: 80 },
                        { code: 'sales-tax', name: 'Sales Tax', multiplier: 0.2, sort_order: 90 },
                        { code: 'receivables-management', name: 'Receivables Management', multiplier: 0.1, default_in_scope: true, sort_order: 100 },
                        { code: 'credit-and-collections-reminders', name: 'Credit and Collections (Reminders)', multiplier: 0.1, sort_order: 110 },
                        { code: 'sales-budget', name: 'Sales Budget', multiplier: 0.1, sort_order: 120 },
                        { code: 'sales-commissions', name: 'Sales Commissions', multiplier: 0.2, sort_order: 130 },
                        { code: 'customer-payment-management', name: 'Customer Payment Management', multiplier: 0.1, default_in_scope: true, sort_order: 140 },
                    ],
                },
                {
                    code: 'nodus-setup-fee',
                    name: 'Nodus - Setup Fee',
                    default_multiplier: 1,
                    sort_order: 20,
                    items: [
                        { code: 'credit-card-processing', name: 'Credit Card Processing', multiplier: 0.1, sort_order: 10 },
                    ],
                },
                {
                    code: 'crm',
                    name: 'CRM',
                    default_multiplier: 1,
                    sort_order: 30,
                    items: [
                        { code: 'contact-management', name: 'Contact Management', multiplier: 0.1, sort_order: 10 },
                        { code: 'profile-management', name: 'Profile Management', multiplier: 0.1, sort_order: 20 },
                        { code: 'interaction-management', name: 'Interaction Management', multiplier: 0.3, sort_order: 30 },
                        { code: 'campaigns-and-segments', name: 'Campaigns and Segments', multiplier: 0.2, sort_order: 40 },
                        { code: 'opportunities-and-tasks', name: 'Opportunities And Tasks', multiplier: 0.2, sort_order: 50 },
                        { code: 'email-logging', name: 'Email Logging', multiplier: 0.1, sort_order: 60 },
                        { code: 'social-listening', name: 'Social Listening', multiplier: 0.2, sort_order: 70 },
                    ],
                },
            ],
        },
        {
            code: 'procure-to-pay',
            name: 'Procure To Pay',
            sort_order: 20,
            sections: [
                {
                    code: 'purchasing-ap',
                    name: 'Purchasing / AP',
                    default_multiplier: 1,
                    sort_order: 10,
                    items: [
                        { code: 'vendor-management', name: 'Vendor Management', multiplier: 0.1, default_in_scope: true, sort_order: 10 },
                        { code: 'purchase-quotes', name: 'Purchase Quotes', multiplier: 0.1, sort_order: 20 },
                        { code: 'purchase-order-management', name: 'Purchase order management', multiplier: 0.2, sort_order: 30 },
                        { code: 'purchase-returns-management', name: 'Purchase returns management', multiplier: 0.1, sort_order: 40 },
                        { code: 'intercompany-purchase-orders', name: 'Intercompany purchase orders', multiplier: 0.1, sort_order: 50 },
                        { code: 'purchase-pricing-discounting', name: 'Purchase Pricing/Discounting', multiplier: 0.1, sort_order: 60 },
                        { code: 'requisition-management', name: 'Requisition Management', multiplier: 0.2, sort_order: 70 },
                        { code: 'payables-management', name: 'Payables Management', multiplier: 0.1, default_in_scope: true, sort_order: 80 },
                        { code: 'purchase-budget', name: 'Purchase Budget', multiplier: 0.2, sort_order: 90 },
                        { code: 'payment-methods', name: 'Payment Methods', description: 'ACH, Wire, Check, EFT', multiplier: 0.1, default_in_scope: true, sort_order: 100 },
                        { code: 'invoice-matching', name: 'Invoice Matching', multiplier: 0.1, sort_order: 110 },
                        { code: 'invoice-approval', name: 'Invoice Approval', multiplier: 0.2, sort_order: 120 },
                        { code: '1099-management', name: '1099 Management', multiplier: 0.1, default_in_scope: true, sort_order: 130 },
                    ],
                },
                {
                    code: 'continia-expense-mgmt',
                    name: 'Continia - Expense Mgmt',
                    default_multiplier: 1,
                    sort_order: 20,
                    items: [
                        { code: 'expense-management', name: 'Expense Management', multiplier: 0.1, sort_order: 10 },
                    ],
                },
            ],
        },
        {
            code: 'receive-to-ship',
            name: 'Receive To Ship',
            sort_order: 30,
            sections: [
                {
                    code: 'inventory',
                    name: 'Inventory',
                    default_multiplier: 1,
                    sort_order: 10,
                    items: [
                        { code: 'inventory-variants', name: 'Inventory Variants', multiplier: 0.1, sort_order: 10 },
                        { code: 'item-attributes', name: 'Item Attributes', multiplier: 0.1, sort_order: 20 },
                        { code: 'alternative-vendors', name: 'Alternative Vendors', multiplier: 0.1, sort_order: 30 },
                        { code: 'item-cross-reference', name: 'Item Cross Reference', multiplier: 0.1, sort_order: 40 },
                        { code: 'item-substitutions', name: 'Item Substitutions', multiplier: 0.1, sort_order: 50 },
                        { code: 'item-charges', name: 'Item Charges', multiplier: 0.1, sort_order: 60 },
                        { code: 'item-tracking', name: 'Item Tracking', multiplier: 0.1, sort_order: 70 },
                        { code: 'inventory-costing', name: 'Inventory Costing', multiplier: 0.1, sort_order: 80 },
                        { code: 'assembly-management', name: 'Assembly Management', description: 'BOM without labor', multiplier: 0.2, sort_order: 90 },
                        { code: 'order-promising', name: 'Order Promising', multiplier: 0.1, sort_order: 100 },
                        { code: 'cycle-counting', name: 'Cycle Counting', multiplier: 0.1, sort_order: 110 },
                        { code: 'stock-keeping-units', name: 'Stock Keeping Units', description: 'Item management by location', multiplier: 0.2, sort_order: 120 },
                    ],
                },
                {
                    code: 'warehouse-management',
                    name: 'Warehouse Management',
                    default_multiplier: 1,
                    sort_order: 20,
                    items: [
                        { code: 'locations-management', name: 'Locations Management', multiplier: 0.1, sort_order: 10 },
                        { code: 'bin-management', name: 'Bin Management', description: 'Bins, Zone/Class Management, Slotting', multiplier: 0.1, sort_order: 20 },
                        { code: 'order-managed-shipping-receiving', name: 'Order Managed Shipping/Receiving', description: 'Functions performed from Sales or Purchase order', multiplier: 0.1, sort_order: 30 },
                        { code: 'basic-warehouse', name: 'Basic Warehouse', description: 'Warehouse Receipt/Ship/Movement', multiplier: 0.1, sort_order: 40 },
                        { code: 'advanced-warehousing', name: 'Advanced Warehousing', description: 'Inventory Pick/Put/Movement', multiplier: 0.2, sort_order: 50 },
                        { code: 'full-warehouse-management', name: 'Full Warehouse Management', description: 'Directed Pick/Put', multiplier: 0.2, sort_order: 60 },
                    ],
                },
            ],
        },
        {
            code: 'plan-to-produce',
            name: 'Plan To Produce',
            sort_order: 40,
            sections: [
                {
                    code: 'production',
                    name: 'Production',
                    default_multiplier: 1,
                    sort_order: 10,
                    items: [
                        { code: 'material-planning', name: 'Material Planning', multiplier: 0.1, sort_order: 10 },
                        { code: 'production-forecasting-and-scheduling', name: 'Production Forecasting And Scheduling', multiplier: 0.1, sort_order: 20 },
                        { code: 'bill-of-material-bom', name: 'Bill Of Material (BOM)', multiplier: 0.1, sort_order: 30 },
                        { code: 'bom-versioning', name: 'BOM Versioning', multiplier: 0.1, sort_order: 40 },
                        { code: 'basic-capacity-planning', name: 'Basic Capacity Planning', description: 'Simple routes and flushing', multiplier: 0.1, sort_order: 50 },
                        { code: 'adv-capacity-planning', name: 'Adv. Capacity Planning', description: 'Advanced routes, work/machine centers, Finite Loading', multiplier: 0.2, sort_order: 60 },
                        { code: 'production-order-management', name: 'Production Order Management', description: 'BOM', multiplier: 0.1, sort_order: 70 },
                        { code: 'outside-processing-subcontractors', name: 'Outside Processing (Subcontractors)', multiplier: 0.1, sort_order: 80 },
                        { code: 'production-cost-accounting', name: 'Production Cost Accounting', description: 'Inventory, Labor, Indirect', multiplier: 0.1, sort_order: 90 },
                    ],
                },
            ],
        },
        {
            code: 'record-to-report',
            name: 'Record To Report',
            sort_order: 50,
            sections: [
                {
                    code: 'general-ledger',
                    name: 'General Ledger',
                    default_multiplier: 1,
                    sort_order: 10,
                    items: [
                        { code: 'general-ledger', name: 'General Ledger', multiplier: 0.1, default_in_scope: true, sort_order: 10 },
                        { code: 'financial-dimensions', name: 'Financial Dimensions', multiplier: 0.1, default_in_scope: true, sort_order: 20 },
                        { code: 'dimension-combinations', name: 'Dimension Combinations', multiplier: 0.2, sort_order: 30 },
                        { code: 'allocations', name: 'Allocations', multiplier: 0.2, default_in_scope: true, sort_order: 40 },
                        { code: 'general-journals', name: 'General Journals', multiplier: 0.1, default_in_scope: true, sort_order: 50 },
                        { code: 'multiple-currencies', name: 'Multiple Currencies', multiplier: 0.2, sort_order: 60 },
                        { code: 'consolidation', name: 'Consolidation', multiplier: 0.2, sort_order: 70 },
                        { code: 'intercompany-journals', name: 'Intercompany Journals', multiplier: 0.2, sort_order: 80 },
                        { code: 'financial-reporting', name: 'Financial Reporting', description: 'Account Schedules; Analysis Views', multiplier: 0.1, default_in_scope: true, sort_order: 90 },
                        { code: 'cash-flow-forecasting', name: 'Cash Flow Forecasting', multiplier: 0.2, sort_order: 100 },
                        { code: 'responsibility-centers', name: 'Responsibility Centers', multiplier: 0.2, sort_order: 110 },
                        { code: 'cost-accounting', name: 'Cost Accounting', description: 'Separate Ledger - does not refer to inventory costing', multiplier: 0.4, sort_order: 120 },
                    ],
                },
                {
                    code: 'budgeting',
                    name: 'Budgeting',
                    default_multiplier: 1,
                    sort_order: 20,
                    items: [
                        { code: 'g-l-budgets', name: 'G/L Budgets', description: 'Basic budgeting (upload and approvals)', multiplier: 0.1, default_in_scope: true, sort_order: 10 },
                    ],
                },
            ],
        },
        {
            code: 'cash-and-bank',
            name: 'Cash And Bank',
            sort_order: 60,
            sections: [
                {
                    code: 'cash-mgmt',
                    name: 'Cash Mgmt',
                    default_multiplier: 1,
                    sort_order: 10,
                    items: [
                        { code: 'bank-reconciliation', name: 'Bank Reconciliation', description: 'Manual, Automatic', multiplier: 0.1, default_in_scope: true, sort_order: 10 },
                        { code: 'data-exchange-definitions', name: 'Data Exchange Definitions', description: 'Positive pay, electronic banking', multiplier: 0.1, default_in_scope: true, sort_order: 20 },
                        { code: 'electronic-banking', name: 'Electronic Banking', description: 'Data exchange definitions (Positive pay, Lockbox, Bank rec)', multiplier: 0.1, default_in_scope: true, sort_order: 30 },
                    ],
                },
            ],
        },
        {
            code: 'fixed-assets',
            name: 'Fixed Assets',
            sort_order: 70,
            sections: [
                {
                    code: 'fixed-assets',
                    name: 'Fixed Assets',
                    default_multiplier: 1,
                    sort_order: 10,
                    items: [
                        { code: 'basic-fixed-assets', name: 'Basic Fixed Assets', description: 'Acquisition, Depreciation, Disposal', multiplier: 0.1, default_in_scope: true, sort_order: 10 },
                        { code: 'fixed-asset-allocations', name: 'Fixed Asset Allocations', multiplier: 0.1, default_in_scope: true, sort_order: 20 },
                        { code: 'maintenance-journal', name: 'Maintenance Journal', multiplier: 0.1, sort_order: 30 },
                        { code: 'asset-component-management', name: 'Asset Component Management', multiplier: 0.2, sort_order: 40 },
                    ],
                },
            ],
        },
        {
            code: 'project-accounting',
            name: 'Project Accounting (Jobs)',
            sort_order: 80,
            sections: [
                {
                    code: 'jobs',
                    name: 'Jobs',
                    default_multiplier: 1,
                    sort_order: 10,
                    items: [
                        { code: 'project-management-and-accounting', name: 'Project Management and Accounting', description: 'Project types, Project work breakdown structure', multiplier: 0.2, sort_order: 10 },
                        { code: 'project-budgets', name: 'Project Budgets', multiplier: 0.1, sort_order: 20 },
                        { code: 'project-invoicing', name: 'Project Invoicing', multiplier: 0.1, sort_order: 30 },
                        { code: 'resource-and-capacity-management', name: 'Resource and Capacity Management', multiplier: 0.2, sort_order: 40 },
                        { code: 'time-management', name: 'Time Management', multiplier: 0.2, sort_order: 50 },
                    ],
                },
            ],
        },
        {
            code: 'human-resources',
            name: 'Human Resources',
            sort_order: 90,
            sections: [
                {
                    code: 'human-resources',
                    name: 'Human Resources',
                    default_multiplier: 1,
                    sort_order: 10,
                    items: [
                        { code: 'employees', name: 'Employees', multiplier: 0.1, sort_order: 10 },
                        { code: 'attendance-tracking', name: 'Attendance Tracking', multiplier: 0.1, sort_order: 20 },
                    ],
                },
                {
                    code: 'primo-payroll',
                    name: 'Primo Payroll',
                    default_multiplier: 1,
                    sort_order: 20,
                    items: [
                        { code: 'payroll', name: 'Payroll', multiplier: 0.1, sort_order: 10 },
                    ],
                },
            ],
        },
        {
            code: 'service-management',
            name: 'Service Management',
            sort_order: 100,
            sections: [
                {
                    code: 'service',
                    name: 'Service',
                    default_multiplier: 1,
                    sort_order: 10,
                    items: [
                        { code: 'service-items', name: 'Service Items', multiplier: 0.1, sort_order: 10 },
                        { code: 'service-orders', name: 'Service Orders', multiplier: 0.1, sort_order: 20 },
                        { code: 'service-pricing', name: 'Service Pricing', multiplier: 0.2, sort_order: 30 },
                        { code: 'service-contract-management', name: 'Service Contract Management', multiplier: 0.2, sort_order: 40 },
                        { code: 'planning-and-dispatching', name: 'Planning And Dispatching', multiplier: 0.2, sort_order: 50 },
                    ],
                },
            ],
        },
        {
            code: 'administration',
            name: 'Administration',
            sort_order: 110,
            sections: [
                {
                    code: 'administration',
                    name: 'Administration',
                    default_multiplier: 1,
                    sort_order: 10,
                    items: [
                        { code: 'security', name: 'Security', multiplier: 0.2, default_in_scope: true, sort_order: 10 },
                        { code: 'job-queue', name: 'Job Queue', description: 'Identify known automations', multiplier: 0.1, default_in_scope: true, sort_order: 20 },
                        { code: 'change-log', name: 'Change Log', multiplier: 0.1, default_in_scope: true, sort_order: 30 },
                    ],
                },
            ],
        },
        {
            code: 'rsm-accelerators',
            name: 'Enhanced Functionality (RSM Accelerators)',
            sort_order: 120,
            sections: [
                {
                    code: 'bc-essentials-for-industry',
                    name: 'BC Essentials for Industry',
                    default_multiplier: 1,
                    sort_order: 10,
                    items: [
                        { code: 'industry-essentials-for-bc', name: 'Industry Essentials  for BC', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'advanced-trade-management',
                    name: 'Advanced Trade Management',
                    default_multiplier: 1,
                    sort_order: 20,
                    items: [
                        { code: 'trade-management-and-advanced-pricing-also-requires-industry-essentials', name: 'Trade Management and Advanced Pricing (also requires Industry Essentials)', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'quality-management',
                    name: 'Quality Management',
                    default_multiplier: 1,
                    sort_order: 30,
                    items: [
                        { code: 'quality-management', name: 'Quality Management', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'sales-proration',
                    name: 'Sales Proration',
                    default_multiplier: 1,
                    sort_order: 40,
                    items: [
                        { code: 'sales-proration', name: 'Sales Proration', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'vendor-certifications',
                    name: 'Vendor Certifications',
                    default_multiplier: 1,
                    sort_order: 50,
                    items: [
                        { code: 'vendor-certifications', name: 'Vendor Certifications', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'freshness-rules',
                    name: 'Freshness Rules',
                    default_multiplier: 1,
                    sort_order: 60,
                    items: [
                        { code: 'freshness-rules', name: 'Freshness Rules', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'rapid-manufacturing',
                    name: 'Rapid Manufacturing',
                    default_multiplier: 1,
                    sort_order: 70,
                    items: [
                        { code: 'rapid-manufacturing', name: 'Rapid Manufacturing', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'commodity-contract-management',
                    name: 'Commodity contract management',
                    default_multiplier: 1,
                    sort_order: 80,
                    items: [
                        { code: 'commodity-contract-management-for-growers-ccm-requires-quality-management', name: 'Commodity Contract Management for Growers (CCM) (requires Quality Management)', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'lot-trace-and-safety',
                    name: 'Lot trace and Safety',
                    default_multiplier: 1,
                    sort_order: 90,
                    items: [
                        { code: 'inventory-trace-and-hold', name: 'Inventory Trace and Hold', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'catch-weight',
                    name: 'Catch Weight',
                    default_multiplier: 1,
                    sort_order: 100,
                    items: [
                        { code: 'catch-weights', name: 'Catch Weights', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'complaint-tracking',
                    name: 'Complaint Tracking',
                    default_multiplier: 1,
                    sort_order: 110,
                    items: [
                        { code: 'complaint-tracking', name: 'Complaint Tracking', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'dock-door-management',
                    name: 'Dock Door Management',
                    default_multiplier: 1,
                    sort_order: 120,
                    items: [
                        { code: 'dock-door-management', name: 'Dock Door Management', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'safety-data-sheets-sds',
                    name: 'Safety Data Sheets (SDS)',
                    default_multiplier: 1,
                    sort_order: 130,
                    items: [
                        { code: 'safety-data-sheets', name: 'Safety Data Sheets', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'co-by-products',
                    name: 'Co/By Products',
                    default_multiplier: 1,
                    sort_order: 140,
                    items: [
                        { code: 'co-by-products', name: 'Co/By Products', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'freightflow-integration',
                    name: 'Freightflow Integration',
                    default_multiplier: 1,
                    sort_order: 150,
                    items: [
                        { code: 'freightflow-integration', name: 'Freightflow Integration', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'direct-store-delivery-includes-mobile-app-and-requires-industry-essentials',
                    name: 'Direct Store Delivery (includes mobile app and requires Industry Essentials)',
                    default_multiplier: 1,
                    sort_order: 160,
                    items: [
                        { code: 'direct-store-delivery-includes-mobile-app-and-requires-industry-essentials', name: 'Direct Store Delivery (includes mobile app and requires Industry Essentials)', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'container-management',
                    name: 'Container Management',
                    default_multiplier: 1,
                    sort_order: 170,
                    items: [
                        { code: 'container-management', name: 'Container Management', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'bartender-integration',
                    name: 'BarTender Integration',
                    default_multiplier: 1,
                    sort_order: 180,
                    items: [
                        { code: 'bartender-integration', name: 'BarTender Integration', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'sales-and-purchase-contracts',
                    name: 'Sales and Purchase Contracts',
                    default_multiplier: 1,
                    sort_order: 190,
                    items: [
                        { code: 'sales-and-purchase-contracts', name: 'Sales and Purchase Contracts', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'dispatch-and-receiving-boards',
                    name: 'Dispatch and Receiving Boards',
                    default_multiplier: 1,
                    sort_order: 200,
                    items: [
                        { code: 'dispatch-receiving-boards', name: 'Dispatch & Receiving Boards', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'xtracta',
                    name: 'Xtracta',
                    default_multiplier: 1,
                    sort_order: 210,
                    items: [
                        { code: 'xtracta-optical-character-recognition', name: 'Xtracta Optical Character Recognition', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'advanced-interfund-management',
                    name: 'Advanced Interfund Management',
                    default_multiplier: 1,
                    sort_order: 220,
                    items: [
                        { code: 'advanced-interfund-management', name: 'Advanced Interfund Management', multiplier: 1.0, sort_order: 10 },
                    ],
                },
            ],
        },
        {
            code: 'd365-ce',
            name: 'D365 – Customer Engagement',
            sort_order: 130,
            sections: [
                {
                    code: 'd365-crm',
                    name: 'D365 CRM',
                    default_multiplier: 1,
                    sort_order: 10,
                    items: [
                        { code: 'sales-management', name: 'Sales Management', multiplier: 0.1, sort_order: 10 },
                        { code: 'marketing', name: 'Marketing', multiplier: 0.1, sort_order: 20 },
                        { code: 'customer-service', name: 'Customer Service', multiplier: 0.1, sort_order: 30 },
                        { code: 'field-service', name: 'Field Service', multiplier: 0.1, sort_order: 40 },
                    ],
                },
            ],
        },
        {
            code: 'd365-hr',
            name: 'D365 – Human Resources',
            sort_order: 140,
            sections: [
                {
                    code: 'd365-hr',
                    name: 'D365 HR',
                    default_multiplier: 1,
                    sort_order: 10,
                    items: [
                        { code: 'personnel-management', name: 'Personnel Management', multiplier: 0.1, sort_order: 10 },
                        { code: 'employee-self-service', name: 'Employee Self-Service', multiplier: 0.1, sort_order: 20 },
                        { code: 'compliance', name: 'Compliance', multiplier: 0.1, sort_order: 30 },
                        { code: 'employee-development', name: 'Employee Development', multiplier: 0.1, sort_order: 40 },
                        { code: 'learning', name: 'Learning', multiplier: 0.1, sort_order: 50 },
                        { code: 'benefits-administration', name: 'Benefits Administration', multiplier: 0.1, sort_order: 60 },
                        { code: 'leave-and-absence-management', name: 'Leave and Absence Management', multiplier: 0.1, sort_order: 70 },
                        { code: 'compensation-management', name: 'Compensation Management', multiplier: 0.1, sort_order: 80 },
                        { code: 'attract-talent', name: 'Attract Talent', multiplier: 0.1, sort_order: 90 },
                        { code: 'offer-management', name: 'Offer Management', multiplier: 0.1, sort_order: 100 },
                        { code: 'onboarding', name: 'Onboarding', multiplier: 0.1, sort_order: 110 },
                    ],
                },
            ],
        },
        {
            code: 'third-party',
            name: 'Third Party Solutions',
            sort_order: 150,
            sections: [
                {
                    code: 'binary-stream-multi-entity-management',
                    name: 'Binary Stream - Multi Entity Management',
                    default_multiplier: 1,
                    sort_order: 10,
                    items: [
                        { code: 'binary-stream-multi-entity-management', name: 'Binary Stream - Multi Entity Management', multiplier: 0.1, sort_order: 10 },
                    ],
                },
                {
                    code: 'binary-stream-sbs',
                    name: 'Binary Stream - SBS',
                    default_multiplier: 1,
                    sort_order: 20,
                    items: [
                        { code: 'binary-stream-sbs', name: 'Binary Stream - SBS', multiplier: 0.1, sort_order: 10 },
                    ],
                },
                {
                    code: 'continia-document-capture',
                    name: 'Continia - Document Capture',
                    default_multiplier: 1,
                    sort_order: 30,
                    items: [
                        { code: 'continia-document-capture', name: 'Continia Document Capture', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'electronic-data-interchange-edi',
                    name: 'Electronic Data Interchange (EDI)',
                    default_multiplier: 1,
                    sort_order: 40,
                    items: [
                        { code: 'electronic-data-interchange-edi', name: 'Electronic Data Interchange (EDI)', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'insight-works',
                    name: 'Insight Works',
                    default_multiplier: 1,
                    sort_order: 50,
                    items: [
                        { code: 'insight-works-warehouse-insights', name: 'Insight Works (Warehouse Insights)', multiplier: 0.5, sort_order: 10 },
                        { code: 'insight-works-shipping-integration', name: 'Insight Works (Shipping integration)', multiplier: 0.1, sort_order: 20 },
                        { code: 'insight-works-shop-floor', name: 'Insight Works (Shop Floor)', multiplier: 0.5, sort_order: 30 },
                    ],
                },
                {
                    code: 'project-pro',
                    name: 'Project Pro',
                    default_multiplier: 1,
                    sort_order: 60,
                    items: [
                        { code: 'project-pro', name: 'Project Pro', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'power-bi-training',
                    name: 'Power BI - Training',
                    default_multiplier: 1,
                    sort_order: 70,
                    items: [
                        { code: 'power-bi-training', name: 'Power BI - Training', multiplier: 0.1, sort_order: 10 },
                    ],
                },
                {
                    code: 'solver',
                    name: 'Solver',
                    default_multiplier: 1,
                    sort_order: 80,
                    items: [
                        { code: 'solver-reports', name: 'Solver - Reports', multiplier: 0.1, sort_order: 10 },
                        { code: 'solver-budgeting-forecasting', name: 'Solver - Budgeting & Forecasting', multiplier: 3.0, sort_order: 20 },
                    ],
                },
                {
                    code: 'xtivia-govcon365',
                    name: 'Xtivia GovCon365',
                    default_multiplier: 1,
                    sort_order: 90,
                    items: [
                        { code: 'xtivia-govcon365', name: 'Xtivia GovCon365', multiplier: 1.0, sort_order: 10 },
                    ],
                },
                {
                    code: 'zetadocs',
                    name: 'ZetaDocs',
                    default_multiplier: 1,
                    sort_order: 100,
                    items: [
                        { code: 'zetadocs-document-management', name: 'ZetaDocs (Document Management)', multiplier: 1.0, sort_order: 10 },
                    ],
                },
            ],
        },
    ],
};
