import type {
    ProjectListItem, ScopeItemState, Region, ProjectStatus,
    CatalogGroup, CatalogSection, CatalogItem,
    ScopeLicenseCatalog, ScopingProjectLicense, LicenseBillingCycle,
    Modification, ModificationType,
} from './types';

export type CreateLicenseBody =
    | {
        kind: 'catalog';
        catalog_license_id: number;
        qty: number;
        unit_price_override?: number | null;
        comments?: string | null;
    }
    | {
        kind: 'custom';
        custom_name: string;
        qty: number;
        unit_price_override: number;
        billing_cycle: LicenseBillingCycle;
        comments?: string | null;
    };

export type UpdateLicenseBody = {
    qty?: number;
    unit_price_override?: number | null;
    billing_cycle?: LicenseBillingCycle;
    custom_name?: string;
    comments?: string | null;
};

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
    const res = await fetch(url, {
        ...init,
        headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    });
    if (!res.ok) {
        throw new Error(`${init?.method ?? 'GET'} ${url} → ${res.status}`);
    }
    return res.json() as Promise<T>;
}

interface ProjectDetailResponse {
    project: ProjectListItem;
    items: Array<{
        catalog_item_id: number;
        in_scope: boolean;
        integration: boolean;
        standard_workflow: boolean;
        comments: string | null;
    }>;
    sections: Array<{
        catalog_section_id: number;
        adjustment: number;
    }>;
    licenses: ScopingProjectLicense[];
    modifications: Modification[];
}

export const projectsApi = {
    list: (filter: 'active' | 'archived' = 'active') =>
        jsonFetch<{ projects: ProjectListItem[] }>(
            `/api/projektscoping/projects?status=${filter}`,
        ),
    create: (input: { name: string; description?: string | null; region: Region }) =>
        jsonFetch<{ project: ProjectListItem }>('/api/projektscoping/projects', {
            method: 'POST',
            body: JSON.stringify(input),
        }),
    detail: (id: number) =>
        jsonFetch<ProjectDetailResponse>(`/api/projektscoping/projects/${id}`),
    patchHeader: (
        id: number,
        patch: {
            name?: string;
            status?: ProjectStatus;
            day_rate?: number | null;
            admin_fee_pct?: number;
            accelerator_discount_pct?: number;
            complexity_companies?: number;
            complexity_industry?: number;
            complexity_entity_type?: number;
        },
    ) =>
        jsonFetch<{ ok: true }>(`/api/projektscoping/projects/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(patch),
        }),
    archive: (id: number) =>
        jsonFetch<{ ok: true }>(`/api/projektscoping/projects/${id}`, { method: 'DELETE' }),
    patchSection: (projectId: number, catalogSectionId: number, patch: { adjustment: number }) =>
        jsonFetch<{ ok: true }>(
            `/api/projektscoping/projects/${projectId}/sections/${catalogSectionId}`,
            { method: 'PATCH', body: JSON.stringify(patch) },
        ),
    patchItem: (
        projectId: number,
        catalogItemId: number,
        patch: Partial<Omit<ScopeItemState, 'deprecated'>>,
    ) =>
        jsonFetch<{ item: unknown }>(
            `/api/projektscoping/projects/${projectId}/items/${catalogItemId}`,
            { method: 'PATCH', body: JSON.stringify(patch) },
        ),
};

export const catalogApi = {
    tree: (region: Region, includeInactive = false, includeAllRegions = false) =>
        jsonFetch<{
            groups: Array<Omit<CatalogGroup, 'sections'>>;
            sections: Array<Omit<CatalogSection, 'items'>>;
            items: CatalogItem[];
        }>(
            `/api/projektscoping/catalog?region=${region}` +
            (includeInactive ? '&includeInactive=true' : '') +
            (includeAllRegions ? '&includeAllRegions=true' : ''),
        ),
    createGroup: (b: { region: Region; code: string; name: string; sort_order: number }) =>
        jsonFetch<{ group: CatalogGroup }>('/api/projektscoping/catalog/groups', {
            method: 'POST',
            body: JSON.stringify(b),
        }),
    patchGroup: (
        id: number,
        b: Partial<{ code: string; name: string; sort_order: number; is_active: boolean }>,
    ) =>
        jsonFetch<{ group: CatalogGroup }>(`/api/projektscoping/catalog/groups/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(b),
        }),
    softDeleteGroup: (id: number) =>
        jsonFetch<{ ok: true }>(`/api/projektscoping/catalog/groups/${id}`, { method: 'DELETE' }),
    createSection: (b: {
        group_id: number; code: string; name: string; sort_order: number; default_multiplier: number;
    }) =>
        jsonFetch<{ section: CatalogSection }>('/api/projektscoping/catalog/sections', {
            method: 'POST',
            body: JSON.stringify(b),
        }),
    patchSection: (
        id: number,
        b: Partial<{
            code: string; name: string; sort_order: number; default_multiplier: number; is_active: boolean;
        }>,
    ) =>
        jsonFetch<{ section: CatalogSection }>(`/api/projektscoping/catalog/sections/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(b),
        }),
    softDeleteSection: (id: number) =>
        jsonFetch<{ ok: true }>(`/api/projektscoping/catalog/sections/${id}`, { method: 'DELETE' }),
    createItem: (b: {
        section_id: number; code: string; name: string; description: string | null;
        multiplier: number; default_in_scope: boolean; sort_order: number;
    }) =>
        jsonFetch<{ item: CatalogItem }>('/api/projektscoping/catalog/items', {
            method: 'POST',
            body: JSON.stringify(b),
        }),
    patchItem: (
        id: number,
        b: Partial<{
            code: string; name: string; description: string | null; multiplier: number;
            default_in_scope: boolean; sort_order: number; is_active: boolean; section_id: number;
            applicable_regions: 'US' | 'DE' | 'US,DE';
        }>,
    ) =>
        jsonFetch<{ item: CatalogItem }>(`/api/projektscoping/catalog/items/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(b),
        }),
    softDeleteItem: (id: number) =>
        jsonFetch<{ ok: true }>(`/api/projektscoping/catalog/items/${id}`, { method: 'DELETE' }),
};

export const licensesApi = {
    listCatalog: async (): Promise<{ licenses: ScopeLicenseCatalog[] }> => {
        const r = await fetch('/api/projektscoping/license-catalog');
        if (!r.ok) throw new Error('catalog_fetch_failed');
        return r.json();
    },
    create: async (projectId: number, input: CreateLicenseBody): Promise<{ license: ScopingProjectLicense }> => {
        const r = await fetch(`/api/projektscoping/projects/${projectId}/licenses`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(input),
        });
        if (!r.ok) throw new Error('create_failed');
        return r.json();
    },
    patch: async (projectId: number, lineId: number, patch: UpdateLicenseBody): Promise<{ license: ScopingProjectLicense }> => {
        const r = await fetch(`/api/projektscoping/projects/${projectId}/licenses/${lineId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patch),
        });
        if (!r.ok) throw new Error('patch_failed');
        return r.json();
    },
    delete: async (projectId: number, lineId: number): Promise<void> => {
        const r = await fetch(`/api/projektscoping/projects/${projectId}/licenses/${lineId}`, {
            method: 'DELETE',
        });
        if (!r.ok) throw new Error('delete_failed');
    },
};

export type CreateModificationBody = {
    name: string;
    type: ModificationType;
    days: number;
    description?: string | null;
};

export type UpdateModificationBody = {
    name?: string;
    type?: ModificationType;
    days?: number;
    description?: string | null;
};

export const modificationsApi = {
    list: async (projectId: number): Promise<{ modifications: Modification[] }> => {
        const r = await fetch(`/api/projektscoping/projects/${projectId}/modifications`);
        if (!r.ok) throw new Error('list_failed');
        return r.json();
    },
    create: async (projectId: number, input: CreateModificationBody): Promise<{ modification: Modification }> => {
        const r = await fetch(`/api/projektscoping/projects/${projectId}/modifications`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(input),
        });
        if (!r.ok) throw new Error('create_failed');
        return r.json();
    },
    patch: async (projectId: number, modId: number, patch: UpdateModificationBody): Promise<{ modification: Modification }> => {
        const r = await fetch(`/api/projektscoping/projects/${projectId}/modifications/${modId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patch),
        });
        if (!r.ok) throw new Error('patch_failed');
        return r.json();
    },
    delete: async (projectId: number, modId: number): Promise<void> => {
        const r = await fetch(`/api/projektscoping/projects/${projectId}/modifications/${modId}`, { method: 'DELETE' });
        if (!r.ok) throw new Error('delete_failed');
    },
};
