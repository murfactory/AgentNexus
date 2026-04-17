"use client";
import { useState } from "react";
import type { ProposalField, FieldProperties, ALFieldType } from "@/features/al-app-factory/types/blueprint";
import { BC_STANDARD_TABLES } from "@/features/al-app-factory/lib/validate-blueprint";

interface FieldEditorProps {
    field: ProposalField;
    ownTableNames: string[];
    ownEnumNames: string[];
    onSave: (f: ProposalField) => void;
    onCancel: () => void;
}

const AL_TYPES: ALFieldType[] = [
    "Code", "Text", "Integer", "BigInteger", "Decimal", "Boolean",
    "Date", "Time", "DateTime", "Duration", "GUID",
    "Blob", "Media", "MediaSet", "Option", "Enum", "Record",
];

export function FieldEditor({ field, ownTableNames, ownEnumNames, onSave, onCancel }: FieldEditorProps) {
    const initialType = parseTypeHead(field.type);
    const initialLength = parseTypeLength(field.type);

    const [name, setName] = useState(field.name);
    const [caption, setCaption] = useState(field.caption);
    const [description, setDescription] = useState(field.description || "");
    const [baseType, setBaseType] = useState<ALFieldType>(initialType);
    const [length, setLength] = useState<number>(initialLength);
    const [props, setProps] = useState<FieldProperties>(field.properties || {});

    const needsLength = baseType === "Code" || baseType === "Text";
    const needsEnumRef = baseType === "Enum";
    const needsRecordRef = baseType === "Record";
    const needsOptionMembers = baseType === "Option";

    const tableRelCandidates = Array.from(new Set([...ownTableNames, ...BC_STANDARD_TABLES])).sort();

    function buildType(): string {
        if (needsLength) return `${baseType}[${length}]`;
        if (needsEnumRef) return `Enum "${props.enumName || ""}"`;
        if (needsRecordRef) return `Record "${props.recordName || ""}"`;
        return baseType;
    }

    return (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <div className="bg-[#1a1d21] border border-[#2d3136] rounded-xl w-full max-w-lg p-6 space-y-4">
                <h3 className="text-lg font-semibold text-white">Feld bearbeiten</h3>

                <div className="space-y-3">
                    <LabelInput label="Name" value={name} onChange={setName} />
                    <LabelInput label="Caption" value={caption} onChange={setCaption} />

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <Label>Typ</Label>
                            <select
                                value={baseType}
                                onChange={e => setBaseType(e.target.value as ALFieldType)}
                                className="w-full bg-[#0B1120] border border-[#2d3136] rounded-md px-3 py-2 text-white text-sm"
                            >
                                {AL_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                            </select>
                        </div>
                        {needsLength && (
                            <div>
                                <Label>Länge</Label>
                                <input
                                    type="number" min={1} max={2048}
                                    value={length}
                                    onChange={e => setLength(Number(e.target.value) || 1)}
                                    className="w-full bg-[#0B1120] border border-[#2d3136] rounded-md px-3 py-2 text-white text-sm"
                                />
                            </div>
                        )}
                    </div>

                    {needsEnumRef && (
                        <div>
                            <Label>Enum</Label>
                            <select
                                value={props.enumName || ""}
                                onChange={e => setProps(p => ({ ...p, enumName: e.target.value }))}
                                className="w-full bg-[#0B1120] border border-[#2d3136] rounded-md px-3 py-2 text-white text-sm"
                            >
                                <option value="">— wählen —</option>
                                {ownEnumNames.map(n => <option key={n} value={n}>{n}</option>)}
                            </select>
                        </div>
                    )}

                    {needsRecordRef && (
                        <div>
                            <Label>Tabelle</Label>
                            <select
                                value={props.recordName || ""}
                                onChange={e => setProps(p => ({ ...p, recordName: e.target.value }))}
                                className="w-full bg-[#0B1120] border border-[#2d3136] rounded-md px-3 py-2 text-white text-sm"
                            >
                                <option value="">— wählen —</option>
                                {tableRelCandidates.map(n => <option key={n} value={n}>{n}</option>)}
                            </select>
                        </div>
                    )}

                    {needsOptionMembers && (
                        <div>
                            <Label>Option-Werte (kommasepariert)</Label>
                            <input
                                value={props.optionMembers || ""}
                                onChange={e => setProps(p => ({ ...p, optionMembers: e.target.value }))}
                                placeholder="Open,Processing,Closed"
                                className="w-full bg-[#0B1120] border border-[#2d3136] rounded-md px-3 py-2 text-white text-sm"
                            />
                        </div>
                    )}

                    {(baseType === "Code" || baseType === "Integer") && (
                        <div>
                            <Label>TableRelation (optional)</Label>
                            <input
                                list="table-rel-candidates"
                                value={props.tableRelation || ""}
                                onChange={e => setProps(p => ({ ...p, tableRelation: e.target.value || undefined }))}
                                className="w-full bg-[#0B1120] border border-[#2d3136] rounded-md px-3 py-2 text-white text-sm"
                            />
                            <datalist id="table-rel-candidates">
                                {tableRelCandidates.map(n => <option key={n} value={n} />)}
                            </datalist>
                        </div>
                    )}

                    <div className="flex items-center gap-4 pt-2">
                        <Checkbox label="Pflichtfeld" checked={!!props.mandatory} onChange={v => setProps(p => ({ ...p, mandatory: v }))} />
                        <Checkbox label="Editierbar" checked={props.editable !== false} onChange={v => setProps(p => ({ ...p, editable: v }))} />
                    </div>

                    <LabelInput label="Beschreibung" value={description} onChange={setDescription} />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                    <button onClick={onCancel} className="px-4 py-2 text-sm text-white/70 hover:text-white">Abbrechen</button>
                    <button
                        onClick={() => onSave({ name, type: buildType(), caption, description, properties: props })}
                        disabled={!name.trim() || !caption.trim()}
                        className="px-4 py-2 text-sm bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-md"
                    >Übernehmen</button>
                </div>
            </div>
        </div>
    );
}

function Label({ children }: { children: React.ReactNode }) {
    return <label className="block text-xs font-medium text-white/60 mb-1">{children}</label>;
}
function LabelInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
    return (
        <div>
            <Label>{label}</Label>
            <input value={value} onChange={e => onChange(e.target.value)} className="w-full bg-[#0B1120] border border-[#2d3136] rounded-md px-3 py-2 text-white text-sm" />
        </div>
    );
}
function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
    return (
        <label className="flex items-center gap-2 text-sm text-white/80 cursor-pointer">
            <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="accent-emerald-500" />
            {label}
        </label>
    );
}

function parseTypeHead(raw: string): ALFieldType {
    const head = raw.replace(/\[.*$/, "").split(" ")[0] as ALFieldType;
    return (AL_TYPES as readonly string[]).includes(head) ? head : "Text";
}
function parseTypeLength(raw: string): number {
    const m = raw.match(/\[(\d+)\]/);
    return m ? Number(m[1]) : 50;
}
