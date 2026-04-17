"use client";
import { Plus, Trash2 } from "lucide-react";
import type { PageAction } from "@/features/al-app-factory/types/blueprint";

const PROMOTED_CATEGORIES: PageAction["promotedCategory"][] = ["New", "Process", "Report", "Category4", "Category5", "Category6"];
const COMMON_IMAGES = ["New", "Edit", "Delete", "Print", "Export", "Import", "Approve", "Reject", "Post", "Refresh"];

interface Props {
    actions: PageAction[];
    onChange: (actions: PageAction[]) => void;
}

export function PageActionEditor({ actions, onChange }: Props) {
    function add() {
        onChange([...actions, { name: `Action${actions.length + 1}`, caption: `Action ${actions.length + 1}`, trigger: "OnAction" }]);
    }
    function update(i: number, patch: Partial<PageAction>) {
        onChange(actions.map((a, idx) => idx === i ? { ...a, ...patch } : a));
    }
    function remove(i: number) {
        onChange(actions.filter((_, idx) => idx !== i));
    }

    return (
        <div className="space-y-2">
            {actions.map((a, i) => (
                <div key={i} className="bg-[#0B1120] border border-[#2d3136] rounded-md p-3 space-y-2">
                    <div className="flex items-center gap-2">
                        <input
                            value={a.name}
                            onChange={e => update(i, { name: e.target.value })}
                            className="flex-1 bg-[#1a1d21] border border-[#2d3136] rounded px-2 py-1 text-sm text-white"
                            placeholder="Name"
                        />
                        <button onClick={() => remove(i)} className="text-red-400/70 hover:text-red-400">
                            <Trash2 className="w-4 h-4" />
                        </button>
                    </div>
                    <input
                        value={a.caption}
                        onChange={e => update(i, { caption: e.target.value })}
                        className="w-full bg-[#1a1d21] border border-[#2d3136] rounded px-2 py-1 text-sm text-white"
                        placeholder="Caption"
                    />
                    <div className="grid grid-cols-2 gap-2">
                        <select
                            value={a.image || ""}
                            onChange={e => update(i, { image: e.target.value || undefined })}
                            className="bg-[#1a1d21] border border-[#2d3136] rounded px-2 py-1 text-sm text-white"
                        >
                            <option value="">— Icon —</option>
                            {COMMON_IMAGES.map(img => <option key={img} value={img}>{img}</option>)}
                        </select>
                        <label className="flex items-center gap-2 text-sm text-white/80">
                            <input type="checkbox" checked={!!a.promoted} onChange={e => update(i, { promoted: e.target.checked })} className="accent-emerald-500" />
                            Angeheftet
                        </label>
                    </div>
                    {a.promoted && (
                        <select
                            value={a.promotedCategory || "Process"}
                            onChange={e => update(i, { promotedCategory: e.target.value as PageAction["promotedCategory"] })}
                            className="w-full bg-[#1a1d21] border border-[#2d3136] rounded px-2 py-1 text-sm text-white"
                        >
                            {PROMOTED_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                    )}
                </div>
            ))}
            <button onClick={add} className="flex items-center gap-2 text-sm text-emerald-400 hover:text-emerald-300">
                <Plus className="w-4 h-4" /> Action hinzufügen
            </button>
        </div>
    );
}
