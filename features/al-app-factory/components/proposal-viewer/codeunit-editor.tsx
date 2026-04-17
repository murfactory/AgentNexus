"use client";
import { Plus, Trash2 } from "lucide-react";
import type { ProposalObject, ProposalProcedure, CodeunitSubType } from "@/features/al-app-factory/types/blueprint";

const SUB_TYPES: CodeunitSubType[] = ["Normal", "Test", "Install", "Upgrade", "TestRunner"];
const VISIBILITIES: ProposalProcedure["visibility"][] = ["public", "internal", "local"];

interface Props {
    codeunit: ProposalObject;
    onChange: (cu: ProposalObject) => void;
}

export function CodeunitEditor({ codeunit, onChange }: Props) {
    const procs = codeunit.procedures || [];

    function addProc() {
        onChange({ ...codeunit, procedures: [...procs, { name: `Procedure${procs.length + 1}`, parameters: [], visibility: "public" }] });
    }
    function updateProc(i: number, patch: Partial<ProposalProcedure>) {
        onChange({ ...codeunit, procedures: procs.map((p, idx) => idx === i ? { ...p, ...patch } : p) });
    }
    function removeProc(i: number) {
        onChange({ ...codeunit, procedures: procs.filter((_, idx) => idx !== i) });
    }

    return (
        <div className="space-y-3">
            <div>
                <label className="block text-xs font-medium text-white/60 mb-1">SubType</label>
                <select
                    value={codeunit.subType || "Normal"}
                    onChange={e => onChange({ ...codeunit, subType: e.target.value as CodeunitSubType })}
                    className="bg-[#0B1120] border border-[#2d3136] rounded px-3 py-1.5 text-white text-sm"
                >
                    {SUB_TYPES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
            </div>

            <div>
                <div className="text-sm font-medium text-white/80 mb-2">Procedures</div>
                <div className="space-y-2">
                    {procs.map((p, i) => (
                        <div key={i} className="bg-[#0B1120] border border-[#2d3136] rounded-md p-3 space-y-2">
                            <div className="flex items-center gap-2">
                                <input
                                    value={p.name}
                                    onChange={e => updateProc(i, { name: e.target.value })}
                                    className="flex-1 bg-[#1a1d21] border border-[#2d3136] rounded px-2 py-1 text-sm text-white"
                                    placeholder="Name"
                                />
                                <select
                                    value={p.visibility || "public"}
                                    onChange={e => updateProc(i, { visibility: e.target.value as ProposalProcedure["visibility"] })}
                                    className="bg-[#1a1d21] border border-[#2d3136] rounded px-2 py-1 text-sm text-white"
                                >
                                    {VISIBILITIES.map(v => <option key={v} value={v}>{v}</option>)}
                                </select>
                                <button onClick={() => removeProc(i)} className="text-red-400/70 hover:text-red-400">
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            </div>
                            <ParameterEditor
                                params={p.parameters}
                                onChange={params => updateProc(i, { parameters: params })}
                            />
                            <input
                                value={p.returnType || ""}
                                onChange={e => updateProc(i, { returnType: e.target.value || undefined })}
                                placeholder="Return Type (optional, z.B. Integer)"
                                className="w-full bg-[#1a1d21] border border-[#2d3136] rounded px-2 py-1 text-sm text-white"
                            />
                            <input
                                value={p.description || ""}
                                onChange={e => updateProc(i, { description: e.target.value || undefined })}
                                placeholder="Kurzbeschreibung (dient als XML-Doc + AI-Hint)"
                                className="w-full bg-[#1a1d21] border border-[#2d3136] rounded px-2 py-1 text-sm text-white"
                            />
                        </div>
                    ))}
                    <button onClick={addProc} className="flex items-center gap-2 text-sm text-emerald-400 hover:text-emerald-300">
                        <Plus className="w-4 h-4" /> Procedure hinzufügen
                    </button>
                </div>
            </div>
        </div>
    );
}

function ParameterEditor({ params, onChange }: { params: ProposalProcedure["parameters"]; onChange: (p: ProposalProcedure["parameters"]) => void }) {
    function add() { onChange([...params, { name: `param${params.length + 1}`, type: "Text" }]); }
    function update(i: number, patch: Partial<ProposalProcedure["parameters"][number]>) {
        onChange(params.map((p, idx) => idx === i ? { ...p, ...patch } : p));
    }
    function remove(i: number) { onChange(params.filter((_, idx) => idx !== i)); }

    return (
        <div className="space-y-1">
            <div className="text-xs text-white/60">Parameter</div>
            {params.map((p, i) => (
                <div key={i} className="flex items-center gap-2">
                    <label className="flex items-center gap-1 text-xs text-white/60">
                        <input type="checkbox" checked={!!p.byReference} onChange={e => update(i, { byReference: e.target.checked })} className="accent-emerald-500" />
                        var
                    </label>
                    <input value={p.name} onChange={e => update(i, { name: e.target.value })} className="flex-1 bg-[#1a1d21] border border-[#2d3136] rounded px-2 py-1 text-xs text-white" placeholder="name" />
                    <input value={p.type} onChange={e => update(i, { type: e.target.value })} className="w-32 bg-[#1a1d21] border border-[#2d3136] rounded px-2 py-1 text-xs text-white" placeholder="Type" />
                    <button onClick={() => remove(i)} className="text-red-400/70 hover:text-red-400">
                        <Trash2 className="w-3 h-3" />
                    </button>
                </div>
            ))}
            <button onClick={add} className="flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300">
                <Plus className="w-3 h-3" /> Parameter
            </button>
        </div>
    );
}
