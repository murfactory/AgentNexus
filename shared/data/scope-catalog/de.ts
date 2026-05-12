// shared/data/scope-catalog/de.ts
// Initialer DE-Katalog für Phase 1 — bewusst minimal.
//
// Anpassungen gegenüber US-Seed (siehe spec §11):
//  - US-Tax-Items (1099 Mgmt, US Sales Tax) entfernt
//  - DATEV/UStVA-spezifische Items ergänzt
//  - US-ISVs ohne DE-Relevanz entfernt (Nodus, Insight Works, Xtivia GovCon365, Primo Payroll, BarTender)
//  - Continia, Solver, Power BI bleiben
//
// Bewusst kleiner Initial-Stand: Phase-1-Acceptance läuft auch hiermit; die DE-Liste wird
// nach dem ersten Deploy direkt über die Admin-UI (`/settings/scope-catalog`) gepflegt.
import type { CatalogRegionSeed } from './types';

export const DE_SEED: CatalogRegionSeed = {
    region: 'DE',
    groups: [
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
                        { code: 'general-journals', name: 'General Journals', multiplier: 0.1, default_in_scope: true, sort_order: 30 },
                        { code: 'allocations', name: 'Allocations', multiplier: 0.2, default_in_scope: true, sort_order: 40 },
                        { code: 'financial-reporting', name: 'Financial Reporting', description: 'Account Schedules; Analysis Views', multiplier: 0.1, default_in_scope: true, sort_order: 50 },
                        { code: 'multiple-currencies', name: 'Multiple Currencies', multiplier: 0.2, sort_order: 60 },
                        { code: 'consolidation', name: 'Consolidation', multiplier: 0.2, sort_order: 70 },
                    ],
                },
                {
                    code: 'germany-tax',
                    name: 'Steuern & Meldungen DE',
                    default_multiplier: 1,
                    sort_order: 20,
                    items: [
                        { code: 'datev-export', name: 'DATEV-Export', description: 'Buchhaltungs-Export für DATEV-Schnittstelle', multiplier: 0.3, default_in_scope: true, sort_order: 10 },
                        { code: 'ustva-meldung', name: 'UStVA-Meldung', description: 'Umsatzsteuer-Voranmeldung an ELSTER', multiplier: 0.2, default_in_scope: true, sort_order: 20 },
                        { code: 'gobd-archiv', name: 'GoBD-konformes Archiv', description: 'Revisionssichere Aufbewahrung gem. GoBD', multiplier: 0.3, sort_order: 30 },
                        { code: 'eu-vat-zm', name: 'EU-Zusammenfassende Meldung', description: 'ZM-Meldung für innergemeinschaftliche Umsätze', multiplier: 0.2, sort_order: 40 },
                    ],
                },
                {
                    code: 'budgeting',
                    name: 'Budgeting',
                    default_multiplier: 1,
                    sort_order: 30,
                    items: [
                        { code: 'gl-budgets', name: 'G/L Budgets', description: 'Basic budgeting (upload and approvals)', multiplier: 0.1, default_in_scope: true, sort_order: 10 },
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
                    code: 'cash-management',
                    name: 'Cash Management',
                    default_multiplier: 1,
                    sort_order: 10,
                    items: [
                        { code: 'bank-reconciliation', name: 'Bank Reconciliation', description: 'Manual, Automatic', multiplier: 0.1, default_in_scope: true, sort_order: 10 },
                        { code: 'sepa-zahlungen', name: 'SEPA-Zahlungen', description: 'SEPA-Überweisung und SEPA-Lastschrift', multiplier: 0.2, default_in_scope: true, sort_order: 20 },
                        { code: 'electronic-banking', name: 'Electronic Banking', description: 'EBICS / FinTS / HBCI', multiplier: 0.2, default_in_scope: true, sort_order: 30 },
                    ],
                },
            ],
        },
    ],
};
