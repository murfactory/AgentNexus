import { z } from 'zod';

export const RegionSchema = z.enum(['US', 'DE']);
export const ApplicableRegionsSchema = z.enum(['US', 'DE', 'US,DE']);
export const StatusSchema = z.enum(['draft', 'in_review', 'won', 'lost', 'archived']);

export const CreateProjectInput = z.object({
    name: z.string().min(1).max(200),
    description: z.string().max(1000).nullable().optional(),
    region: RegionSchema,
});

export const UpdateProjectHeaderInput = z.object({
    name: z.string().min(1).max(200).optional(),
    status: StatusSchema.optional(),
    day_rate: z.number().min(0).max(100000).nullable().optional(),
    admin_fee_pct: z.number().min(0).max(1).optional(),
    accelerator_discount_pct: z.number().min(0).max(0.5).optional(),
    complexity_companies: z.number().min(0.01).max(99).optional(),
    complexity_industry: z.number().min(0.01).max(99).optional(),
    complexity_entity_type: z.number().min(0.01).max(99).optional(),
}).refine(v => Object.values(v).some(x => x !== undefined), { message: 'no fields to update' });

export const UpdateProjectSectionInput = z.object({
    adjustment: z.number().min(-999.99).max(999.99),
});

export const UpdateProjectItemInput = z.object({
    in_scope: z.boolean().optional(),
    integration: z.boolean().optional(),
    standard_workflow: z.boolean().optional(),
    comments: z.string().nullable().optional(),
}).refine(v => Object.values(v).some(x => x !== undefined), { message: 'no fields to update' });

const CodeRegex = /^[a-z0-9-]+$/;

export const CreateCatalogGroupInput = z.object({
    code: z.string().min(1).max(128).regex(CodeRegex),
    name: z.string().min(1).max(255),
    sort_order: z.number().int().min(0).default(0),
});
export const UpdateCatalogGroupInput = z.object({
    code: z.string().min(1).max(128).regex(CodeRegex).optional(),
    name: z.string().min(1).max(255).optional(),
    sort_order: z.number().int().min(0).optional(),
    is_active: z.boolean().optional(),
});

export const CreateCatalogSectionInput = z.object({
    group_id: z.number().int().positive(),
    code: z.string().min(1).max(128).regex(CodeRegex),
    name: z.string().min(1).max(255),
    sort_order: z.number().int().min(0).default(0),
    default_multiplier: z.number().min(0).max(10).default(0),
});
export const UpdateCatalogSectionInput = z.object({
    code: z.string().min(1).max(128).regex(CodeRegex).optional(),
    name: z.string().min(1).max(255).optional(),
    sort_order: z.number().int().min(0).optional(),
    default_multiplier: z.number().min(0).max(10).optional(),
    is_active: z.boolean().optional(),
});

export const CreateCatalogItemInput = z.object({
    section_id: z.number().int().positive(),
    code: z.string().min(1).max(128).regex(CodeRegex),
    name: z.string().min(1).max(255),
    description: z.string().nullable().optional(),
    multiplier: z.number().min(0).max(10),
    default_in_scope: z.boolean().default(false),
    sort_order: z.number().int().min(0).default(0),
    applicable_regions: ApplicableRegionsSchema.default('US,DE'),
});
export const UpdateCatalogItemInput = z.object({
    code: z.string().min(1).max(128).regex(CodeRegex).optional(),
    name: z.string().min(1).max(255).optional(),
    description: z.string().nullable().optional(),
    multiplier: z.number().min(0).max(10).optional(),
    default_in_scope: z.boolean().optional(),
    sort_order: z.number().int().min(0).optional(),
    is_active: z.boolean().optional(),
    section_id: z.number().int().positive().optional(),
    applicable_regions: ApplicableRegionsSchema.optional(),
});

export const BillingCycle = z.enum(['monthly', 'one_time']);

export const CreateLicenseInput = z.discriminatedUnion('kind', [
    z.object({
        kind: z.literal('catalog'),
        catalog_license_id: z.number().int().positive(),
        qty: z.number().int().min(0).max(99999),
        unit_price_override: z.number().min(0).max(999999.99).nullable().optional(),
        comments: z.string().max(500).nullable().optional(),
    }),
    z.object({
        kind: z.literal('custom'),
        custom_name: z.string().min(1).max(200),
        qty: z.number().int().min(0).max(99999),
        unit_price_override: z.number().min(0).max(999999.99),
        billing_cycle: BillingCycle,
        comments: z.string().max(500).nullable().optional(),
    }),
]);

export const UpdateLicenseInput = z.object({
    qty: z.number().int().min(0).max(99999).optional(),
    unit_price_override: z.number().min(0).max(999999.99).nullable().optional(),
    billing_cycle: BillingCycle.optional(),
    custom_name: z.string().min(1).max(200).optional(),
    comments: z.string().max(500).nullable().optional(),
});

export const ModificationType = z.enum(['modification', 'integration', 'customization', 'configuration']);

export const CreateModificationInput = z.object({
    name: z.string().min(1).max(200),
    type: ModificationType,
    days: z.number().min(0).max(9999.99),
    description: z.string().max(1000).nullable().optional(),
});

export const UpdateModificationInput = z.object({
    name: z.string().min(1).max(200).optional(),
    type: ModificationType.optional(),
    days: z.number().min(0).max(9999.99).optional(),
    description: z.string().max(1000).nullable().optional(),
});
