import type {
    CatalogGroup, CatalogSection, CatalogItem, ScopeItemState, ScopeTreeNode,
} from './types';

interface FlatCatalog {
    groups: Array<Omit<CatalogGroup, 'sections'>>;
    sections: Array<Omit<CatalogSection, 'items'>>;
    items: CatalogItem[];
}

export function mergeCatalogWithState(
    flat: FlatCatalog,
    projectItems: Array<{
        catalog_item_id: number;
        in_scope: boolean;
        integration: boolean;
        standard_workflow: boolean;
        comments: string | null;
    }>,
): ScopeTreeNode[] {
    const stateByItem = new Map(projectItems.map(p => [p.catalog_item_id, p]));
    const itemsBySection = new Map<number, CatalogItem[]>();
    for (const it of flat.items) {
        const arr = itemsBySection.get(it.section_id) ?? [];
        arr.push(it);
        itemsBySection.set(it.section_id, arr);
    }
    const sectionsByGroup = new Map<number, Array<Omit<CatalogSection, 'items'>>>();
    for (const s of flat.sections) {
        const arr = sectionsByGroup.get(s.group_id) ?? [];
        arr.push(s);
        sectionsByGroup.set(s.group_id, arr);
    }
    return flat.groups
        .slice()
        .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
        .map((g): ScopeTreeNode => ({
            ...g,
            sections: (sectionsByGroup.get(g.id) ?? [])
                .slice()
                .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
                .map(s => ({
                    ...s,
                    items: (itemsBySection.get(s.id) ?? [])
                        .slice()
                        .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
                        .map(it => {
                            const st = stateByItem.get(it.id);
                            const state: ScopeItemState = st
                                ? {
                                      in_scope: st.in_scope,
                                      integration: st.integration,
                                      standard_workflow: st.standard_workflow,
                                      comments: st.comments,
                                      deprecated: !it.is_active,
                                  }
                                : {
                                      in_scope: it.default_in_scope,
                                      integration: false,
                                      standard_workflow: false,
                                      comments: null,
                                  };
                            return { ...it, state };
                        }),
                })),
        }));
}
