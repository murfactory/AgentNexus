"use client";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Edit2, Pencil } from "lucide-react";
import { Table as TableIcon } from "lucide-react";
import type { ProposalTable, ProposalField, ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";
import type { ValidationResult } from "@/features/al-app-factory/lib/validate-blueprint";
import { FieldEditor } from "./field-editor";
import { diffStatus } from "./index";

interface TableRendererProps {
    table: ProposalTable;
    onEdit?: () => void;
    /** Optional: called when a field inside the table is edited. If omitted, per-field edit is disabled. */
    onTableChange?: (updated: ProposalTable) => void;
    /** Optional: list of own table names for Record/TableRelation pickers */
    ownTableNames?: string[];
    /** Optional: list of own enum names for Enum dropdown */
    ownEnumNames?: string[];
    /** Optional: aggregated validation result for inline marker dots */
    validation?: ValidationResult;
    /** Optional: original state (for extend-mode diff markers). */
    baseBlueprint?: ProposalBlueprint;
}

export function TableRenderer({ table, onEdit, onTableChange, ownTableNames = [], ownEnumNames = [], validation, baseBlueprint }: TableRendererProps) {
    const [editField, setEditField] = useState<{ fieldIndex: number; value: ProposalField } | null>(null);

    const issues = validation
        ? [...validation.blockers, ...validation.warnings].filter(i => i.objectName === table.name)
        : [];
    const hasBlocker = issues.some(i => i.severity === "blocker");

    return (
        <div className="space-y-4 rounded-xl border border-white/10 bg-slate-950/30 p-6 group">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <TableIcon className="h-6 w-6 text-indigo-400" />
                    <h3 className="font-semibold text-white text-xl">{table.name}</h3>
                    {issues.length > 0 && (
                        <span
                            className={`inline-block w-2 h-2 rounded-full ${hasBlocker ? "bg-red-500" : "bg-yellow-500"}`}
                            title={issues.map(i => i.message).join("\n")}
                        />
                    )}
                    {(() => {
                        if (!baseBlueprint) return null;
                        const status = diffStatus(baseBlueprint.tables, table);
                        if (status === "new") {
                            return <span className="text-xs px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">neu</span>;
                        }
                        if (status === "changed") {
                            return <span className="text-xs px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">geändert</span>;
                        }
                        return null;
                    })()}
                    <Badge variant="outline" className="border-indigo-400 text-indigo-300 font-mono text-sm px-2 py-0.5">{table.id}</Badge>
                </div>
                {onEdit && (
                    <Button size="sm" variant="outline" onClick={onEdit} className="border-white/10 hover:bg-white/5 text-gray-400 hover:text-white gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Edit2 className="h-3 w-3" /> Edit
                    </Button>
                )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card className="bg-black/20 border-white/5">
                    <CardHeader className="py-4">
                        <CardTitle className="text-base font-medium text-gray-300">Schema</CardTitle>
                    </CardHeader>
                    <CardContent className="p-0">
                        <Table>
                            <TableHeader>
                                <TableRow className="border-white/5 hover:bg-transparent">
                                    <TableHead className="text-xs font-semibold text-gray-500 uppercase">Field</TableHead>
                                    <TableHead className="text-xs font-semibold text-gray-500 uppercase">Type</TableHead>
                                    <TableHead className="text-xs font-semibold text-gray-500 uppercase">Desc</TableHead>
                                    {onTableChange && <TableHead className="text-xs font-semibold text-gray-500 uppercase w-10"></TableHead>}
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {table.fields.map((field, fieldIndex) => (
                                    <TableRow key={field.name} className="border-white/5 hover:bg-white/5 group/row">
                                        <TableCell className="font-semibold text-sm text-cyan-100 py-2">{field.name}</TableCell>
                                        <TableCell className="text-xs text-amber-300 font-bold font-mono py-2">{field.type}</TableCell>
                                        <TableCell className="text-xs text-gray-400 py-2">{field.description}</TableCell>
                                        {onTableChange && (
                                            <TableCell className="py-2 w-10">
                                                <button
                                                    onClick={() => setEditField({ fieldIndex, value: field })}
                                                    className="opacity-0 group-hover/row:opacity-100 transition-opacity text-gray-400 hover:text-white p-1"
                                                    title="Feld bearbeiten"
                                                >
                                                    <Pencil className="h-3.5 w-3.5" />
                                                </button>
                                            </TableCell>
                                        )}
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>

                {table.mockData && table.mockData.length > 0 && (
                    <Card className="bg-black/20 border-white/5">
                        <CardHeader className="py-4">
                            <CardTitle className="text-base font-medium text-gray-300">Data Preview</CardTitle>
                        </CardHeader>
                        <CardContent className="p-0 overflow-hidden">
                            <ScrollArea className="h-[250px] w-full" type="always">
                                <div className="min-w-[800px]">
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="border-white/5 hover:bg-transparent">
                                                {Object.keys(table.mockData[0]).map(key => (
                                                    <TableHead key={key} className="text-xs whitespace-nowrap text-gray-500">{key}</TableHead>
                                                ))}
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {table.mockData.map((row, i) => (
                                                <TableRow key={i} className="border-white/5 hover:bg-white/5">
                                                    {Object.values(row).map((val, j) => (
                                                        <TableCell key={j} className="text-xs text-gray-300 whitespace-nowrap py-2">
                                                            {String(val)}
                                                        </TableCell>
                                                    ))}
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                            </ScrollArea>
                        </CardContent>
                    </Card>
                )}
            </div>

            {editField && onTableChange && (
                <FieldEditor
                    field={editField.value}
                    ownTableNames={ownTableNames}
                    ownEnumNames={ownEnumNames}
                    onCancel={() => setEditField(null)}
                    onSave={(f) => {
                        const fields = [...table.fields];
                        fields[editField.fieldIndex] = f;
                        onTableChange({ ...table, fields });
                        setEditField(null);
                    }}
                />
            )}
        </div>
    );
}
