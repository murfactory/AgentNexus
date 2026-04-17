"use client";
import { useState } from "react";
import { Plus, Trash2, ChevronDown, ChevronRight } from "lucide-react";
import type { PageLayoutGroup, ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

interface Props {
    sourceTable: string;
    blueprint: ProposalBlueprint;
    groups: PageLayoutGroup[];
    onChange: (groups: PageLayoutGroup[]) => void;
}

export function PageLayoutEditor({ sourceTable, blueprint, groups, onChange }: Props) {
    const [openIdx, setOpenIdx] = useState<number | null>(0);

    const availableFields = (blueprint.tables.find(t => t.name === sourceTable)?.fields || [])
        .map(f => ({ name: f.name, caption: f.caption }));

    const usedFieldNames = new Set(groups.flatMap(g => g.fields.map(f => f.name)));

    function addGroup() {
        onChange([...groups, { caption: `Group ${groups.length + 1}`, fields: [] }]);
        setOpenIdx(groups.length);
    }
    function removeGroup(i: number) {
        onChange(groups.filter((_, idx) => idx !== i));
    }
    function updateGroup(i: number, patch: Partial<PageLayoutGroup>) {
        onChange(groups.map((g, idx) => idx === i ? { ...g, ...patch } : g));
    }
    function addField(groupIdx: number, name: string) {
        const field = availableFields.find(f => f.name === name);
        if (!field) return;
        const g = groups[groupIdx];
        updateGroup(groupIdx, { fields: [...g.fields, { name: field.name, caption: field.caption }] });
    }
    function removeField(groupIdx: number, fieldIdx: number) {
        const g = groups[groupIdx];
        updateGroup(groupIdx, { fields: g.fields.filter((_, i) => i !== fieldIdx) });
    }

    return (
        <div className="space-y-2">
            {groups.map((g, i) => {
                const isOpen = openIdx === i;
                return (
                    <div key={i} className="bg-[#0B1120] border border-[#2d3136] rounded-md">
                        <div className="flex items-center gap-2 p-2">
                            <button onClick={() => setOpenIdx(isOpen ? null : i)} className="text-white/60 hover:text-white">
                                {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                            </button>
                            <input
                                value={g.caption}
                                onChange={e => updateGroup(i, { caption: e.target.value })}
                                className="flex-1 bg-transparent text-white text-sm focus:outline-none"
                            />
                            <button onClick={() => removeGroup(i)} className="text-red-400/70 hover:text-red-400">
                                <Trash2 className="w-4 h-4" />
                            </button>
                        </div>
                        {isOpen && (
                            <div className="px-3 pb-3 space-y-1">
                                {g.fields.map((f, fi) => (
                                    <div key={fi} className="flex items-center gap-2 bg-[#1a1d21] rounded px-2 py-1.5">
                                        <span className="text-sm text-white flex-1">{f.name}</span>
                                        <span className="text-xs text-white/40">{f.caption}</span>
                                        <button onClick={() => removeField(i, fi)} className="text-red-400/70 hover:text-red-400">
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                ))}
                                <select
                                    value=""
                                    onChange={e => { addField(i, e.target.value); e.currentTarget.value = ""; }}
                                    className="w-full bg-[#1a1d21] border border-[#2d3136] rounded px-2 py-1.5 text-sm text-white/80"
                                >
                                    <option value="">+ Feld aus {sourceTable} hinzufügen…</option>
                                    {availableFields.filter(f => !usedFieldNames.has(f.name)).map(f => (
                                        <option key={f.name} value={f.name}>{f.name} ({f.caption})</option>
                                    ))}
                                </select>
                            </div>
                        )}
                    </div>
                );
            })}
            <button
                onClick={addGroup}
                className="flex items-center gap-2 text-sm text-emerald-400 hover:text-emerald-300"
            >
                <Plus className="w-4 h-4" /> Gruppe hinzufügen
            </button>
        </div>
    );
}
