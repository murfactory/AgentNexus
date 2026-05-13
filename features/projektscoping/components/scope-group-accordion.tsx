'use client';
import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { ScopeTreeNode, ScopeItemState, CatalogItem } from '../lib/types';
import { ScopeItemRow } from './scope-item-row';
import { SectionAdjustmentInput } from './section-adjustment-input';

type ScopedItem = CatalogItem & { state: ScopeItemState };

export function ScopeGroupAccordion({
    group,
    onItemPatch,
    projectRegion,
    sectionAdjustments,
    onSectionAdjustmentChange,
    disabled,
}: {
    group: ScopeTreeNode;
    onItemPatch: (id: number, patch: Partial<Omit<ScopeItemState, 'deprecated'>>) => Promise<void>;
    projectRegion: 'US' | 'DE';
    sectionAdjustments: Map<number, number>;
    onSectionAdjustmentChange: (sectionId: number, value: number) => void;
    disabled?: boolean;
}) {
    const [open, setOpen] = useState(false);
    const itemsAll = group.sections.flatMap(s => s.items);
    const inScope = itemsAll.filter(i => i.state.in_scope).length;

    return (
        <div className="rounded border border-[#2d3136] bg-[#1a1d21]">
            <button
                onClick={() => setOpen(o => !o)}
                className="flex w-full items-center gap-2 px-4 py-3 text-left text-white hover:bg-[#22262b]"
            >
                {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                <span className="font-medium">{group.name}</span>
                <span className="ml-auto text-xs text-zinc-400">
                    [{inScope}/{itemsAll.length} in Scope]
                </span>
            </button>
            {open && (
                <div className="border-t border-[#2d3136] px-4 py-3 space-y-4">
                    {group.sections.map(s => {
                        // Flatten 1-item sections: render the item directly with the
                        // section's name. Avoids the "header / nearly-identical-row" doubling
                        // (e.g. "Quality Management" / "Quality Management") in groups where
                        // every section is a single feature.
                        const singleItem = s.items.length === 1
                            ? (s.items[0] as ScopedItem)
                            : null;
                        if (singleItem) {
                            return (
                                <div key={s.id}>
                                    <div className="mb-1 flex justify-end">
                                        <SectionAdjustmentInput
                                            sectionId={s.id}
                                            initialValue={sectionAdjustments.get(s.id) ?? 0}
                                            disabled={disabled}
                                            onCommit={onSectionAdjustmentChange}
                                        />
                                    </div>
                                    <div className="divide-y divide-[#22262b]">
                                        <ScopeItemRow
                                            item={{ ...singleItem, name: s.name }}
                                            onPatch={p => onItemPatch(singleItem.id, p)}
                                            projectRegion={projectRegion}
                                        />
                                    </div>
                                </div>
                            );
                        }
                        return (
                            <div key={s.id}>
                                <div className="mb-2 flex items-center justify-between">
                                    <h3 className="text-sm font-medium text-zinc-300">{s.name}</h3>
                                    <SectionAdjustmentInput
                                        sectionId={s.id}
                                        initialValue={sectionAdjustments.get(s.id) ?? 0}
                                        disabled={disabled}
                                        onCommit={onSectionAdjustmentChange}
                                    />
                                </div>
                                <div className="divide-y divide-[#22262b]">
                                    {(s.items as ScopedItem[]).map(it => (
                                        <ScopeItemRow
                                            key={it.id}
                                            item={it}
                                            onPatch={p => onItemPatch(it.id, p)}
                                            projectRegion={projectRegion}
                                        />
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
