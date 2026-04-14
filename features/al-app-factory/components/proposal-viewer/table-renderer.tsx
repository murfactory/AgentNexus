import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Edit2 } from "lucide-react";
import { Table as TableIcon } from "lucide-react";
import type { ProposalTable } from "@/features/al-app-factory/types/blueprint";

interface TableRendererProps {
    table: ProposalTable;
    onEdit?: () => void;
}

export function TableRenderer({ table, onEdit }: TableRendererProps) {
    return (
        <div className="space-y-4 rounded-xl border border-white/10 bg-slate-950/30 p-6 group">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <TableIcon className="h-6 w-6 text-indigo-400" />
                    <h3 className="font-semibold text-white text-xl">{table.name}</h3>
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
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {table.fields.map((field) => (
                                    <TableRow key={field.name} className="border-white/5 hover:bg-white/5">
                                        <TableCell className="font-semibold text-sm text-cyan-100 py-2">{field.name}</TableCell>
                                        <TableCell className="text-xs text-amber-300 font-bold font-mono py-2">{field.type}</TableCell>
                                        <TableCell className="text-xs text-gray-400 py-2">{field.description}</TableCell>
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
        </div>
    );
}
