"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import type { Placeholder, PlaceholderType, PlaceholderColumn } from "../../lib/types";

interface Props {
    value: Placeholder[];
    onChange: (next: Placeholder[]) => void;
}

/**
 * Editor for the placeholder definitions of a template.
 */
export function PlaceholderEditor({ value, onChange }: Props) {
    const updateAt = (i: number, patch: Partial<Placeholder>) => {
        const next = value.slice();
        next[i] = { ...next[i], ...patch };
        onChange(next);
    };

    const updateColumns = (i: number, cols: PlaceholderColumn[]) => {
        updateAt(i, { columns: cols });
    };

    return (
        <div className="space-y-3">
            {value.length === 0 && (
                <p className="text-sm text-slate-500 italic">
                    Keine Platzhalter erkannt. Lade eine .docx-Datei mit {"{platzhalter}"}-Syntax hoch.
                </p>
            )}

            {value.map((p, i) => (
                <div key={p.key + i} className="border border-slate-800 rounded-lg p-3 space-y-2 bg-slate-900/40">
                    <div className="flex items-center justify-between gap-2">
                        <code className="text-xs text-rose-300 bg-slate-800 px-2 py-0.5 rounded">
                            {"{" + p.key + "}"}
                        </code>
                        <Select
                            value={p.type}
                            onValueChange={(v) => updateAt(i, {
                                type: v as PlaceholderType,
                                columns: v === "table" ? (p.columns ?? [{ key: "col1", label: "Spalte 1" }]) : undefined,
                            })}
                        >
                            <SelectTrigger className="w-32 h-8 text-xs">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="text">Text</SelectItem>
                                <SelectItem value="markdown">Markdown</SelectItem>
                                <SelectItem value="table">Tabelle (Loop)</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    <Input
                        placeholder="Label (z.B. Executive Summary)"
                        value={p.label}
                        onChange={(e) => updateAt(i, { label: e.target.value })}
                        className="h-8 text-sm"
                    />

                    <Textarea
                        placeholder="Beschreibung für die KI (was soll hier stehen?)"
                        value={p.description}
                        onChange={(e) => updateAt(i, { description: e.target.value })}
                        className="min-h-[60px] text-sm"
                    />

                    {p.type === "table" && (
                        <ColumnsEditor
                            value={p.columns ?? []}
                            onChange={(cols) => updateColumns(i, cols)}
                        />
                    )}
                </div>
            ))}
        </div>
    );
}

function ColumnsEditor({ value, onChange }: { value: PlaceholderColumn[]; onChange: (next: PlaceholderColumn[]) => void }) {
    const add = () => onChange([...value, { key: `col${value.length + 1}`, label: `Spalte ${value.length + 1}` }]);
    const remove = (i: number) => onChange(value.filter((_, idx) => idx !== i));
    const update = (i: number, patch: Partial<PlaceholderColumn>) => {
        const next = value.slice();
        next[i] = { ...next[i], ...patch };
        onChange(next);
    };

    return (
        <div className="space-y-1 border-l-2 border-slate-800 pl-3">
            <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">Spalten</span>
                <Button type="button" variant="ghost" size="sm" onClick={add} className="h-6 text-xs">
                    <Plus className="w-3 h-3 mr-1" />
                    Spalte
                </Button>
            </div>
            {value.map((col, i) => (
                <div key={i} className="flex gap-1 items-center">
                    <Input
                        placeholder="key"
                        value={col.key}
                        onChange={(e) => update(i, { key: e.target.value })}
                        className="h-7 text-xs w-24"
                    />
                    <Input
                        placeholder="Label"
                        value={col.label}
                        onChange={(e) => update(i, { label: e.target.value })}
                        className="h-7 text-xs flex-1"
                    />
                    <Button type="button" variant="ghost" size="icon" onClick={() => remove(i)} className="h-7 w-7">
                        <Trash2 className="w-3 h-3" />
                    </Button>
                </div>
            ))}
        </div>
    );
}
