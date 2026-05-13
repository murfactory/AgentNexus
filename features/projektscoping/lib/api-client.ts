import type {
    ProjectListItem, ScopeItemState, Region, ProjectStatus,
    CatalogGroup, CatalogSection, CatalogItem,
} from './types';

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
