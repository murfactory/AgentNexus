import sql from 'mssql';
import { getPool } from './sql-client';

// =============================================
// TYPES
// =============================================

export interface ScopeCatalogGroupRow {
    id: number;
    code: string;
    name: string;
    sort_order: number;
    is_active: boolean;
    created_at: string;
    updated_at: string;
}

export interface ScopeCatalogSectionRow {
    id: number;
    group_id: number;
    code: string;
    name: string;
    sort_order: number;
    default_multiplier: number;
    is_active: boolean;
    created_at: string;
    updated_at: string;
}

export interface ScopeCatalogItemRow {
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
    created_at: string;
    updated_at: string;
}

export interface ScopingProjectRow {
    id: number;          // ScopingProjects.id (INT)
    project_id: string;  // Projects.id (UUID string)
    region: 'US' | 'DE';
    status: 'draft' | 'in_review' | 'won' | 'lost' | 'archived';
    created_by: string;  // user email; on ScopingProjects, NOT on Projects
    created_at: string;
    updated_at: string;
    day_rate: number | null;
    admin_fee_pct: number;
    complexity_companies: number;
    complexity_industry: number;
    complexity_entity_type: number;
    accelerator_discount_pct: number;
}

export interface ScopingProjectListRow extends ScopingProjectRow {
    name: string;               // joined from Projects.name
    description: string | null; // joined from Projects.description
}

export interface ScopingProjectItemRow {
    id: number;
    scoping_project_id: number;
    catalog_item_id: number;
    in_scope: boolean;
    integration: boolean;
    standard_workflow: boolean;
    comments: string | null;
    updated_at: string;
}

export interface ScopingProjectSectionRow {
    id: number;
    scoping_project_id: number;
    catalog_section_id: number;
    adjustment: number;
    updated_at: string;
}

export interface ScopeLicenseCatalogRow {
    id: number;
    code: string;
    name: string;
    unit_price: number;
    billing_cycle: 'monthly' | 'one_time';
    description: string | null;
    sort_order: number;
    is_active: boolean;
    created_at: string;
    updated_at: string;
}

export interface ScopingProjectLicenseRow {
    id: number;
    scoping_project_id: number;
    catalog_license_id: number | null;
    catalog_name: string | null;        // joined from ScopeLicenseCatalog
    catalog_unit_price: number | null;  // joined from ScopeLicenseCatalog
    custom_name: string | null;
    qty: number;
    unit_price_override: number | null;
    billing_cycle: 'monthly' | 'one_time';
    comments: string | null;
    sort_order: number;
    updated_at: string;
}

export interface ScopingProjectModificationRow {
    id: number;
    scoping_project_id: number;
    name: string;
    type: 'modification' | 'integration' | 'customization' | 'configuration';
    days: number;
    description: string | null;
    sort_order: number;
    updated_at: string;
}

// =============================================
// CATALOG — GROUPS
// =============================================

export async function getCatalogTree(
    region: 'US' | 'DE',
    includeInactive: boolean = false,
    includeAllRegions: boolean = false,
): Promise<{
    groups: ScopeCatalogGroupRow[];
    sections: ScopeCatalogSectionRow[];
    items: ScopeCatalogItemRow[];
}> {
    const pool = await getPool();

    const groupsResult = await pool.request()
        .query<ScopeCatalogGroupRow>(`
            SELECT * FROM ScopeCatalogGroups
            WHERE 1=1 ${includeInactive ? '' : 'AND is_active = 1'}
            ORDER BY sort_order ASC, id ASC
        `);

    const sectionsResult = await pool.request()
        .query<ScopeCatalogSectionRow>(`
            SELECT s.*
            FROM ScopeCatalogSections s
            INNER JOIN ScopeCatalogGroups g ON g.id = s.group_id
            WHERE 1=1
              ${includeInactive ? '' : 'AND s.is_active = 1'}
            ORDER BY s.sort_order ASC, s.id ASC
        `);

    const regionClause = includeAllRegions ? '' : `AND i.applicable_regions LIKE '%' + @region + '%'`;
    const itemsResult = await pool.request()
        .input('region', sql.NVarChar(8), region)
        .query<ScopeCatalogItemRow>(`
            SELECT i.id, i.section_id, i.code, i.name, i.description, i.multiplier, i.default_in_scope, i.is_active, i.sort_order, i.applicable_regions, i.monthly_price, i.is_accelerator, i.created_at, i.updated_at
            FROM ScopeCatalogItems i
            INNER JOIN ScopeCatalogSections s ON s.id = i.section_id
            INNER JOIN ScopeCatalogGroups g ON g.id = s.group_id
            WHERE 1=1
              ${includeInactive ? '' : 'AND i.is_active = 1'}
              ${regionClause}
            ORDER BY i.sort_order ASC, i.id ASC
        `);

    return {
        groups: groupsResult.recordset,
        sections: sectionsResult.recordset,
        items: itemsResult.recordset,
    };
}

export async function createCatalogGroup(input: {
    code: string;
    name: string;
    sort_order: number;
}): Promise<ScopeCatalogGroupRow> {
    const pool = await getPool();
    const result = await pool.request()
        .input('code', sql.NVarChar(64), input.code)
        .input('name', sql.NVarChar(255), input.name)
        .input('sort_order', sql.Int, input.sort_order)
        .query<ScopeCatalogGroupRow>(`
            INSERT INTO ScopeCatalogGroups (code, name, sort_order)
            OUTPUT INSERTED.*
            VALUES (@code, @name, @sort_order)
        `);
    return result.recordset[0];
}

export async function updateCatalogGroup(
    id: number,
    patch: Partial<Pick<ScopeCatalogGroupRow, 'code' | 'name' | 'sort_order' | 'is_active'>>,
): Promise<ScopeCatalogGroupRow | null> {
    const setClauses: string[] = ['updated_at = SYSUTCDATETIME()'];
    const pool = await getPool();
    const req = pool.request().input('id', sql.Int, id);

    if (patch.code !== undefined) {
        req.input('code', sql.NVarChar(64), patch.code);
        setClauses.push('code = @code');
    }
    if (patch.name !== undefined) {
        req.input('name', sql.NVarChar(255), patch.name);
        setClauses.push('name = @name');
    }
    if (patch.sort_order !== undefined) {
        req.input('sort_order', sql.Int, patch.sort_order);
        setClauses.push('sort_order = @sort_order');
    }
    if (patch.is_active !== undefined) {
        req.input('is_active', sql.Bit, patch.is_active ? 1 : 0);
        setClauses.push('is_active = @is_active');
    }

    // Only updated_at clause — no real patch provided
    if (setClauses.length === 1) return null;

    const result = await req.query<ScopeCatalogGroupRow>(`
        UPDATE ScopeCatalogGroups
        SET ${setClauses.join(', ')}
        OUTPUT INSERTED.*
        WHERE id = @id
    `);
    return result.recordset[0] ?? null;
}

export async function softDeleteCatalogGroup(id: number): Promise<void> {
    await updateCatalogGroup(id, { is_active: false });
}

// =============================================
// CATALOG — SECTIONS
// =============================================

export async function createCatalogSection(input: {
    group_id: number;
    code: string;
    name: string;
    sort_order: number;
    default_multiplier: number;
}): Promise<ScopeCatalogSectionRow> {
    const pool = await getPool();
    const result = await pool.request()
        .input('group_id', sql.Int, input.group_id)
        .input('code', sql.NVarChar(64), input.code)
        .input('name', sql.NVarChar(255), input.name)
        .input('sort_order', sql.Int, input.sort_order)
        .input('default_multiplier', sql.Decimal(6, 3), input.default_multiplier)
        .query<ScopeCatalogSectionRow>(`
            INSERT INTO ScopeCatalogSections (group_id, code, name, sort_order, default_multiplier)
            OUTPUT INSERTED.*
            VALUES (@group_id, @code, @name, @sort_order, @default_multiplier)
        `);
    return result.recordset[0];
}

export async function updateCatalogSection(
    id: number,
    patch: Partial<Pick<ScopeCatalogSectionRow, 'code' | 'name' | 'sort_order' | 'default_multiplier' | 'is_active'>>,
): Promise<ScopeCatalogSectionRow | null> {
    const setClauses: string[] = ['updated_at = SYSUTCDATETIME()'];
    const pool = await getPool();
    const req = pool.request().input('id', sql.Int, id);

    if (patch.code !== undefined) {
        req.input('code', sql.NVarChar(64), patch.code);
        setClauses.push('code = @code');
    }
    if (patch.name !== undefined) {
        req.input('name', sql.NVarChar(255), patch.name);
        setClauses.push('name = @name');
    }
    if (patch.sort_order !== undefined) {
        req.input('sort_order', sql.Int, patch.sort_order);
        setClauses.push('sort_order = @sort_order');
    }
    if (patch.default_multiplier !== undefined) {
        req.input('default_multiplier', sql.Decimal(6, 3), patch.default_multiplier);
        setClauses.push('default_multiplier = @default_multiplier');
    }
    if (patch.is_active !== undefined) {
        req.input('is_active', sql.Bit, patch.is_active ? 1 : 0);
        setClauses.push('is_active = @is_active');
    }

    if (setClauses.length === 1) return null;

    const result = await req.query<ScopeCatalogSectionRow>(`
        UPDATE ScopeCatalogSections
        SET ${setClauses.join(', ')}
        OUTPUT INSERTED.*
        WHERE id = @id
    `);
    return result.recordset[0] ?? null;
}

export async function softDeleteCatalogSection(id: number): Promise<void> {
    await updateCatalogSection(id, { is_active: false });
}

// =============================================
// CATALOG — ITEMS
// =============================================

export async function createCatalogItem(input: {
    section_id: number;
    code: string;
    name: string;
    description: string | null;
    multiplier: number;
    default_in_scope: boolean;
    sort_order: number;
    applicable_regions: 'US' | 'DE' | 'US,DE';
}): Promise<ScopeCatalogItemRow> {
    const pool = await getPool();
    const result = await pool.request()
        .input('section_id', sql.Int, input.section_id)
        .input('code', sql.NVarChar(64), input.code)
        .input('name', sql.NVarChar(255), input.name)
        .input('description', sql.NVarChar(sql.MAX), input.description)
        .input('multiplier', sql.Decimal(6, 3), input.multiplier)
        .input('default_in_scope', sql.Bit, input.default_in_scope ? 1 : 0)
        .input('sort_order', sql.Int, input.sort_order)
        .input('applicable_regions', sql.NVarChar(16), input.applicable_regions)
        .query<ScopeCatalogItemRow>(`
            INSERT INTO ScopeCatalogItems (section_id, code, name, description, multiplier, default_in_scope, sort_order, applicable_regions)
            OUTPUT INSERTED.*
            VALUES (@section_id, @code, @name, @description, @multiplier, @default_in_scope, @sort_order, @applicable_regions)
        `);
    return result.recordset[0];
}

export async function updateCatalogItem(
    id: number,
    patch: Partial<Pick<ScopeCatalogItemRow, 'code' | 'name' | 'description' | 'multiplier' | 'default_in_scope' | 'sort_order' | 'is_active' | 'section_id' | 'applicable_regions'>>,
): Promise<ScopeCatalogItemRow | null> {
    const setClauses: string[] = ['updated_at = SYSUTCDATETIME()'];
    const pool = await getPool();
    const req = pool.request().input('id', sql.Int, id);

    if (patch.code !== undefined) {
        req.input('code', sql.NVarChar(64), patch.code);
        setClauses.push('code = @code');
    }
    if (patch.name !== undefined) {
        req.input('name', sql.NVarChar(255), patch.name);
        setClauses.push('name = @name');
    }
    if (patch.description !== undefined) {
        req.input('description', sql.NVarChar(sql.MAX), patch.description);
        setClauses.push('description = @description');
    }
    if (patch.multiplier !== undefined) {
        req.input('multiplier', sql.Decimal(6, 3), patch.multiplier);
        setClauses.push('multiplier = @multiplier');
    }
    if (patch.default_in_scope !== undefined) {
        req.input('default_in_scope', sql.Bit, patch.default_in_scope ? 1 : 0);
        setClauses.push('default_in_scope = @default_in_scope');
    }
    if (patch.sort_order !== undefined) {
        req.input('sort_order', sql.Int, patch.sort_order);
        setClauses.push('sort_order = @sort_order');
    }
    if (patch.is_active !== undefined) {
        req.input('is_active', sql.Bit, patch.is_active ? 1 : 0);
        setClauses.push('is_active = @is_active');
    }
    if (patch.section_id !== undefined) {
        req.input('section_id', sql.Int, patch.section_id);
        setClauses.push('section_id = @section_id');
    }
    if (patch.applicable_regions !== undefined) {
        req.input('applicable_regions', sql.NVarChar(16), patch.applicable_regions);
        setClauses.push('applicable_regions = @applicable_regions');
    }

    if (setClauses.length === 1) return null;

    const result = await req.query<ScopeCatalogItemRow>(`
        UPDATE ScopeCatalogItems
        SET ${setClauses.join(', ')}
        OUTPUT INSERTED.*
        WHERE id = @id
    `);
    return result.recordset[0] ?? null;
}

export async function softDeleteCatalogItem(id: number): Promise<void> {
    await updateCatalogItem(id, { is_active: false });
}

// =============================================
// SCOPING PROJECTS
// =============================================

export async function listScopingProjects(
    filter: 'active' | 'archived' = 'active',
): Promise<ScopingProjectListRow[]> {
    const pool = await getPool();
    const whereClause = filter === 'archived'
        ? "sp.status = 'archived'"
        : "sp.status <> 'archived'";
    const result = await pool.request()
        .query<ScopingProjectListRow>(`
            SELECT sp.*, p.name, p.description
            FROM ScopingProjects sp
            INNER JOIN Projects p ON p.id = sp.project_id
            WHERE ${whereClause}
            ORDER BY sp.updated_at DESC
        `);
    return result.recordset;
}

export async function createScopingProject(input: {
    name: string;
    description: string | null;
    region: 'US' | 'DE';
    created_by: string;
}): Promise<ScopingProjectListRow> {
    const pool = await getPool();
    const tx = pool.transaction();
    await tx.begin();
    try {
        // Step 1: INSERT into Projects; id is generated by DEFAULT NEWID()
        const pResult = await tx.request()
            .input('name', sql.NVarChar(200), input.name)
            .input('description', sql.NVarChar(1000), input.description)
            .query<{ id: string; name: string; description: string | null }>(`
                INSERT INTO Projects (name, description, status)
                OUTPUT INSERTED.id, INSERTED.name, INSERTED.description
                VALUES (@name, @description, 'planned')
            `);
        const pRow = pResult.recordset[0];

        // Step 2: INSERT into ScopingProjects using the captured UUID
        const spResult = await tx.request()
            .input('project_id', sql.UniqueIdentifier, pRow.id)
            .input('region', sql.NVarChar(8), input.region)
            .input('created_by', sql.NVarChar(255), input.created_by)
            .query<ScopingProjectRow>(`
                INSERT INTO ScopingProjects (project_id, region, created_by)
                OUTPUT INSERTED.*
                VALUES (@project_id, @region, @created_by)
            `);
        const spRow = spResult.recordset[0];

        await tx.commit();

        return {
            ...spRow,
            name: pRow.name,
            description: pRow.description,
        };
    } catch (err) {
        await tx.rollback();
        throw err;
    }
}

export async function getScopingProject(id: number): Promise<{
    project: ScopingProjectListRow;
    items: ScopingProjectItemRow[];
    sections: ScopingProjectSectionRow[];
    licenses: ScopingProjectLicenseRow[];
    modifications: ScopingProjectModificationRow[];
} | null> {
    const pool = await getPool();

    const headerResult = await pool.request()
        .input('id', sql.Int, id)
        .query<ScopingProjectListRow>(`
            SELECT sp.*, p.name, p.description
            FROM ScopingProjects sp
            INNER JOIN Projects p ON p.id = sp.project_id
            WHERE sp.id = @id
        `);

    if (!headerResult.recordset[0]) return null;

    const [itemsResult, sectionsResult, licensesResult, modificationsResult] = await Promise.all([
        pool.request()
            .input('id', sql.Int, id)
            .query<ScopingProjectItemRow>(`
                SELECT * FROM ScopingProjectItems
                WHERE scoping_project_id = @id
            `),
        pool.request()
            .input('id', sql.Int, id)
            .query<ScopingProjectSectionRow>(`
                SELECT * FROM ScopingProjectSections
                WHERE scoping_project_id = @id
            `),
        pool.request()
            .input('id', sql.Int, id)
            .query<ScopingProjectLicenseRow>(`
                SELECT
                    spl.id, spl.scoping_project_id, spl.catalog_license_id,
                    lc.name AS catalog_name, lc.unit_price AS catalog_unit_price,
                    spl.custom_name, spl.qty, spl.unit_price_override,
                    spl.billing_cycle, spl.comments, spl.sort_order, spl.updated_at
                FROM ScopingProjectLicenses spl
                LEFT JOIN ScopeLicenseCatalog lc ON lc.id = spl.catalog_license_id
                WHERE spl.scoping_project_id = @id
                ORDER BY spl.sort_order, spl.id
            `),
        pool.request()
            .input('id', sql.Int, id)
            .query<ScopingProjectModificationRow>(`
                SELECT id, scoping_project_id, name, type, days, description, sort_order, updated_at
                FROM ScopingProjectModifications
                WHERE scoping_project_id = @id
                ORDER BY sort_order, id
            `),
    ]);

    return {
        project: headerResult.recordset[0],
        items: itemsResult.recordset,
        sections: sectionsResult.recordset,
        licenses: licensesResult.recordset,
        modifications: modificationsResult.recordset,
    };
}

export async function updateScopingProjectHeader(
    id: number,
    patch: {
        name?: string;
        status?: 'draft' | 'in_review' | 'won' | 'lost' | 'archived';
        day_rate?: number | null;
        admin_fee_pct?: number;
        complexity_companies?: number;
        complexity_industry?: number;
        complexity_entity_type?: number;
        accelerator_discount_pct?: number;
    },
): Promise<void> {
    const pool = await getPool();
    const tx = pool.transaction();
    await tx.begin();
    try {
        if (patch.name !== undefined) {
            await tx.request()
                .input('id', sql.Int, id)
                .input('name', sql.NVarChar(200), patch.name)
                .query(`
                    UPDATE Projects
                    SET name = @name, updated_at = SYSUTCDATETIME()
                    WHERE id = (SELECT project_id FROM ScopingProjects WHERE id = @id)
                `);
        }

        const setClauses: string[] = ['updated_at = SYSUTCDATETIME()'];
        const req = tx.request().input('id', sql.Int, id);

        if (patch.status !== undefined) {
            req.input('status', sql.NVarChar(32), patch.status);
            setClauses.push('status = @status');
        }
        if (patch.day_rate !== undefined) {
            if (patch.day_rate === null) {
                setClauses.push('day_rate = NULL');
            } else {
                req.input('day_rate', sql.Decimal(10, 2), patch.day_rate);
                setClauses.push('day_rate = @day_rate');
            }
        }
        if (patch.admin_fee_pct !== undefined) {
            req.input('admin_fee_pct', sql.Decimal(5, 4), patch.admin_fee_pct);
            setClauses.push('admin_fee_pct = @admin_fee_pct');
        }
        if (patch.accelerator_discount_pct !== undefined) {
            req.input('accelerator_discount_pct', sql.Decimal(5, 4), patch.accelerator_discount_pct);
            setClauses.push('accelerator_discount_pct = @accelerator_discount_pct');
        }
        if (patch.complexity_companies !== undefined) {
            req.input('complexity_companies', sql.Decimal(6, 3), patch.complexity_companies);
            setClauses.push('complexity_companies = @complexity_companies');
        }
        if (patch.complexity_industry !== undefined) {
            req.input('complexity_industry', sql.Decimal(6, 3), patch.complexity_industry);
            setClauses.push('complexity_industry = @complexity_industry');
        }
        if (patch.complexity_entity_type !== undefined) {
            req.input('complexity_entity_type', sql.Decimal(6, 3), patch.complexity_entity_type);
            setClauses.push('complexity_entity_type = @complexity_entity_type');
        }

        // Only run the ScopingProjects UPDATE if at least one column besides updated_at was provided
        if (setClauses.length > 1) {
            await req.query(`
                UPDATE ScopingProjects
                SET ${setClauses.join(', ')}
                WHERE id = @id
            `);
        }

        await tx.commit();
    } catch (err) {
        await tx.rollback();
        throw err;
    }
}

export async function archiveScopingProject(id: number): Promise<void> {
    await updateScopingProjectHeader(id, { status: 'archived' });
}

// =============================================
// SCOPING PROJECT SECTIONS
// =============================================

export async function upsertScopingProjectSection(input: {
    scoping_project_id: number;
    catalog_section_id: number;
    adjustment: number;
}): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('sp_id', sql.Int, input.scoping_project_id)
        .input('cs_id', sql.Int, input.catalog_section_id)
        .input('adjustment', sql.Decimal(6, 2), input.adjustment)
        .query(`
            MERGE INTO ScopingProjectSections AS tgt
            USING (VALUES (@sp_id, @cs_id, @adjustment)) AS src(sp_id, cs_id, adj)
              ON tgt.scoping_project_id = src.sp_id
             AND tgt.catalog_section_id = src.cs_id
            WHEN MATCHED THEN
              UPDATE SET adjustment = src.adj, updated_at = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
              INSERT (scoping_project_id, catalog_section_id, adjustment)
              VALUES (src.sp_id, src.cs_id, src.adj);
        `);
}

// =============================================
// SCOPING PROJECT ITEMS
// =============================================

// =============================================
// LICENSE CATALOG
// =============================================

export async function listLicenseCatalog(): Promise<ScopeLicenseCatalogRow[]> {
    const pool = await getPool();
    const r = await pool.request().query<ScopeLicenseCatalogRow>(`
        SELECT id, code, name, unit_price, billing_cycle, description, sort_order, is_active, created_at, updated_at
        FROM ScopeLicenseCatalog
        WHERE is_active = 1
        ORDER BY sort_order, id
    `);
    return r.recordset;
}

// =============================================
// SCOPING PROJECT LICENSES
// =============================================

export async function listScopingProjectLicenses(projectId: number): Promise<ScopingProjectLicenseRow[]> {
    const pool = await getPool();
    const r = await pool.request()
        .input('pid', sql.Int, projectId)
        .query<ScopingProjectLicenseRow>(`
            SELECT
                spl.id, spl.scoping_project_id, spl.catalog_license_id,
                lc.name AS catalog_name, lc.unit_price AS catalog_unit_price,
                spl.custom_name, spl.qty, spl.unit_price_override,
                spl.billing_cycle, spl.comments, spl.sort_order, spl.updated_at
            FROM ScopingProjectLicenses spl
            LEFT JOIN ScopeLicenseCatalog lc ON lc.id = spl.catalog_license_id
            WHERE spl.scoping_project_id = @pid
            ORDER BY spl.sort_order, spl.id
        `);
    return r.recordset;
}

export async function insertScopingProjectLicense(
    projectId: number,
    input: {
        catalog_license_id: number | null;
        custom_name: string | null;
        qty: number;
        unit_price_override: number | null;
        billing_cycle: 'monthly' | 'one_time';
        comments: string | null;
    },
): Promise<number> {
    const pool = await getPool();
    const r = await pool.request()
        .input('pid', sql.Int, projectId)
        .input('catalogId', sql.Int, input.catalog_license_id)
        .input('customName', sql.NVarChar(200), input.custom_name)
        .input('qty', sql.Int, input.qty)
        .input('override', sql.Decimal(10, 2), input.unit_price_override)
        .input('cycle', sql.NVarChar(16), input.billing_cycle)
        .input('comments', sql.NVarChar(500), input.comments)
        .query<{ id: number }>(`
            INSERT INTO ScopingProjectLicenses
                (scoping_project_id, catalog_license_id, custom_name, qty, unit_price_override, billing_cycle, comments, sort_order)
            OUTPUT INSERTED.id AS id
            VALUES
                (@pid, @catalogId, @customName, @qty, @override, @cycle, @comments,
                 COALESCE((SELECT MAX(sort_order) + 10 FROM ScopingProjectLicenses WHERE scoping_project_id = @pid), 0));
        `);
    return Number(r.recordset[0].id);
}

export async function updateScopingProjectLicense(
    projectId: number,
    lineId: number,
    patch: {
        qty?: number;
        unit_price_override?: number | null;
        billing_cycle?: 'monthly' | 'one_time';
        custom_name?: string;
        comments?: string | null;
    },
): Promise<void> {
    const pool = await getPool();
    const setClauses: string[] = [];
    const req = pool.request()
        .input('pid', sql.Int, projectId)
        .input('lid', sql.Int, lineId);

    if (patch.qty !== undefined) { setClauses.push('qty = @qty'); req.input('qty', sql.Int, patch.qty); }
    if (patch.unit_price_override !== undefined) {
        if (patch.unit_price_override === null) {
            setClauses.push('unit_price_override = NULL');
        } else {
            setClauses.push('unit_price_override = @override');
            req.input('override', sql.Decimal(10, 2), patch.unit_price_override);
        }
    }
    if (patch.billing_cycle !== undefined) { setClauses.push('billing_cycle = @cycle'); req.input('cycle', sql.NVarChar(16), patch.billing_cycle); }
    if (patch.custom_name !== undefined) { setClauses.push('custom_name = @customName'); req.input('customName', sql.NVarChar(200), patch.custom_name); }
    if (patch.comments !== undefined) {
        if (patch.comments === null) {
            setClauses.push('comments = NULL');
        } else {
            setClauses.push('comments = @comments');
            req.input('comments', sql.NVarChar(500), patch.comments);
        }
    }
    if (setClauses.length === 0) return;
    setClauses.push('updated_at = SYSUTCDATETIME()');

    await req.query(`
        UPDATE ScopingProjectLicenses
        SET ${setClauses.join(', ')}
        WHERE id = @lid AND scoping_project_id = @pid
    `);
}

export async function deleteScopingProjectLicense(projectId: number, lineId: number): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('pid', sql.Int, projectId)
        .input('lid', sql.Int, lineId)
        .query(`DELETE FROM ScopingProjectLicenses WHERE id = @lid AND scoping_project_id = @pid`);
}

// =============================================
// SCOPING PROJECT MODIFICATIONS
// =============================================

export async function listScopingProjectModifications(projectId: number): Promise<ScopingProjectModificationRow[]> {
    const pool = await getPool();
    const r = await pool.request()
        .input('pid', sql.Int, projectId)
        .query<ScopingProjectModificationRow>(`
            SELECT id, scoping_project_id, name, type, days, description, sort_order, updated_at
            FROM ScopingProjectModifications
            WHERE scoping_project_id = @pid
            ORDER BY sort_order, id
        `);
    return r.recordset;
}

export async function insertScopingProjectModification(
    projectId: number,
    input: {
        name: string;
        type: 'modification' | 'integration' | 'customization' | 'configuration';
        days: number;
        description: string | null;
    },
): Promise<number> {
    const pool = await getPool();
    const r = await pool.request()
        .input('pid', sql.Int, projectId)
        .input('name', sql.NVarChar(200), input.name)
        .input('type', sql.NVarChar(32), input.type)
        .input('days', sql.Decimal(8, 2), input.days)
        .input('description', sql.NVarChar(1000), input.description)
        .query<{ id: number }>(`
            INSERT INTO ScopingProjectModifications
                (scoping_project_id, name, type, days, description, sort_order)
            OUTPUT INSERTED.id AS id
            VALUES (@pid, @name, @type, @days, @description,
                COALESCE((SELECT MAX(sort_order) + 10 FROM ScopingProjectModifications WHERE scoping_project_id = @pid), 0));
        `);
    return Number(r.recordset[0].id);
}

export async function updateScopingProjectModification(
    projectId: number,
    modId: number,
    patch: {
        name?: string;
        type?: 'modification' | 'integration' | 'customization' | 'configuration';
        days?: number;
        description?: string | null;
    },
): Promise<void> {
    const pool = await getPool();
    const setClauses: string[] = [];
    const req = pool.request()
        .input('pid', sql.Int, projectId)
        .input('mid', sql.Int, modId);

    if (patch.name !== undefined) { setClauses.push('name = @name'); req.input('name', sql.NVarChar(200), patch.name); }
    if (patch.type !== undefined) { setClauses.push('type = @type'); req.input('type', sql.NVarChar(32), patch.type); }
    if (patch.days !== undefined) { setClauses.push('days = @days'); req.input('days', sql.Decimal(8, 2), patch.days); }
    if (patch.description !== undefined) {
        if (patch.description === null) {
            setClauses.push('description = NULL');
        } else {
            setClauses.push('description = @description');
            req.input('description', sql.NVarChar(1000), patch.description);
        }
    }
    if (setClauses.length === 0) return;
    setClauses.push('updated_at = SYSUTCDATETIME()');

    await req.query(`
        UPDATE ScopingProjectModifications
        SET ${setClauses.join(', ')}
        WHERE id = @mid AND scoping_project_id = @pid
    `);
}

export async function deleteScopingProjectModification(projectId: number, modId: number): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('pid', sql.Int, projectId)
        .input('mid', sql.Int, modId)
        .query(`DELETE FROM ScopingProjectModifications WHERE id = @mid AND scoping_project_id = @pid`);
}

// =============================================
// SCOPING PROJECT ITEMS
// =============================================

export async function upsertScopingProjectItem(input: {
    scoping_project_id: number;
    catalog_item_id: number;
    in_scope?: boolean;
    integration?: boolean;
    standard_workflow?: boolean;
    comments?: string | null;
}): Promise<ScopingProjectItemRow> {
    const pool = await getPool();
    const commentsProvided = input.comments !== undefined;

    // Build two separate MERGE strings: one that updates comments, one that preserves existing.
    // This avoids over-writing existing comments when the caller did not provide the field.
    if (commentsProvided) {
        const result = await pool.request()
            .input('scoping_project_id', sql.Int, input.scoping_project_id)
            .input('catalog_item_id', sql.Int, input.catalog_item_id)
            .input('in_scope', sql.Bit, input.in_scope !== undefined ? (input.in_scope ? 1 : 0) : null)
            .input('integration', sql.Bit, input.integration !== undefined ? (input.integration ? 1 : 0) : null)
            .input('standard_workflow', sql.Bit, input.standard_workflow !== undefined ? (input.standard_workflow ? 1 : 0) : null)
            .input('comments', sql.NVarChar(sql.MAX), input.comments ?? null)
            .query<ScopingProjectItemRow>(`
                MERGE ScopingProjectItems AS target
                USING (SELECT @scoping_project_id AS scoping_project_id, @catalog_item_id AS catalog_item_id) AS source
                ON target.scoping_project_id = source.scoping_project_id
                   AND target.catalog_item_id = source.catalog_item_id
                WHEN MATCHED THEN
                    UPDATE SET
                        in_scope          = COALESCE(@in_scope, target.in_scope),
                        integration       = COALESCE(@integration, target.integration),
                        standard_workflow = COALESCE(@standard_workflow, target.standard_workflow),
                        comments          = @comments,
                        updated_at        = SYSUTCDATETIME()
                WHEN NOT MATCHED THEN
                    INSERT (scoping_project_id, catalog_item_id, in_scope, integration, standard_workflow, comments)
                    VALUES (
                        @scoping_project_id,
                        @catalog_item_id,
                        COALESCE(@in_scope, 0),
                        COALESCE(@integration, 0),
                        COALESCE(@standard_workflow, 0),
                        @comments
                    )
                OUTPUT INSERTED.*;
            `);
        return result.recordset[0];
    } else {
        // comments NOT provided — preserve the existing value in the MATCHED branch
        const result = await pool.request()
            .input('scoping_project_id', sql.Int, input.scoping_project_id)
            .input('catalog_item_id', sql.Int, input.catalog_item_id)
            .input('in_scope', sql.Bit, input.in_scope !== undefined ? (input.in_scope ? 1 : 0) : null)
            .input('integration', sql.Bit, input.integration !== undefined ? (input.integration ? 1 : 0) : null)
            .input('standard_workflow', sql.Bit, input.standard_workflow !== undefined ? (input.standard_workflow ? 1 : 0) : null)
            .query<ScopingProjectItemRow>(`
                MERGE ScopingProjectItems AS target
                USING (SELECT @scoping_project_id AS scoping_project_id, @catalog_item_id AS catalog_item_id) AS source
                ON target.scoping_project_id = source.scoping_project_id
                   AND target.catalog_item_id = source.catalog_item_id
                WHEN MATCHED THEN
                    UPDATE SET
                        in_scope          = COALESCE(@in_scope, target.in_scope),
                        integration       = COALESCE(@integration, target.integration),
                        standard_workflow = COALESCE(@standard_workflow, target.standard_workflow),
                        updated_at        = SYSUTCDATETIME()
                WHEN NOT MATCHED THEN
                    INSERT (scoping_project_id, catalog_item_id, in_scope, integration, standard_workflow, comments)
                    VALUES (
                        @scoping_project_id,
                        @catalog_item_id,
                        COALESCE(@in_scope, 0),
                        COALESCE(@integration, 0),
                        COALESCE(@standard_workflow, 0),
                        NULL
                    )
                OUTPUT INSERTED.*;
            `);
        return result.recordset[0];
    }
}
