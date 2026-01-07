"use client";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "./ui/scroll-area";
import { Database, FileText, List, Layers, Table as TableIcon } from "lucide-react";

export interface ProposalField {
    name: string;
    type: string;
    caption: string;
    description: string;
}

export interface ProposalTable {
    id: number;
    name: string;
    fields: ProposalField[];
    keys: string[];
    mockData?: Record<string, any>[];
}

export interface ProposalPage {
    name: string;
    type: string;
    sourceTable: string;
}

export interface ProposalEnum {
    name: string;
    values: string[];
}

export interface ProposalBlueprint {
    title: string;
    description: string;
    tables: ProposalTable[];
    pages: ProposalPage[];
    enums: ProposalEnum[];
}

interface ProposalViewerProps {
    blueprint: ProposalBlueprint;
}

export function ProposalViewer({ blueprint }: ProposalViewerProps) {
    return (
        <div className="space-y-6">
            <Card className="bg-slate-900/50 backdrop-blur-xl border border-white/10">
                <CardHeader>
                    <div className="flex items-center gap-3">
                        <Layers className="h-6 w-6 text-cyan-400" />
                        <CardTitle className="text-xl text-white">{blueprint.title}</CardTitle>
                    </div>
                    <CardDescription className="text-gray-400">{blueprint.description}</CardDescription>
                </CardHeader>
                <CardContent>
                    <Tabs defaultValue="tables" className="w-full">
                        <TabsList className="bg-slate-950/50 border border-white/10 p-1">
                            <TabsTrigger value="tables" className="data-[state=active]:bg-cyan-500 data-[state=active]:text-white transition-all">Tables</TabsTrigger>
                            <TabsTrigger value="pages" className="data-[state=active]:bg-emerald-500 data-[state=active]:text-white transition-all">Pages</TabsTrigger>
                            <TabsTrigger value="enums" className="data-[state=active]:bg-amber-500 data-[state=active]:text-white transition-all">Enums</TabsTrigger>
                        </TabsList>

                        <TabsContent value="tables" className="mt-4 space-y-8">
                            {blueprint.tables.map((table) => (
                                <div key={table.name} className="space-y-4 rounded-xl border border-white/10 bg-slate-950/30 p-4">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <TableIcon className="h-5 w-5 text-indigo-400" />
                                            <h3 className="font-semibold text-white text-lg">{table.name}</h3>
                                            <Badge variant="outline" className="border-indigo-400 text-indigo-300 font-mono">{table.id}</Badge>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                        {/* Schema Definition */}
                                        <Card className="bg-black/20 border-white/5">
                                            <CardHeader className="py-3">
                                                <CardTitle className="text-sm font-medium text-gray-300">Schema</CardTitle>
                                            </CardHeader>
                                            <CardContent className="p-0">
                                                <Table>
                                                    <TableHeader>
                                                        <TableRow className="border-white/5 hover:bg-transparent">
                                                            <TableHead className="text-xs font-semibold text-gray-400">Field</TableHead>
                                                            <TableHead className="text-xs font-semibold text-gray-400">Type</TableHead>
                                                            <TableHead className="text-xs font-semibold text-gray-400">Description</TableHead>
                                                        </TableRow>
                                                    </TableHeader>
                                                    <TableBody>
                                                        {table.fields.map((field) => (
                                                            <TableRow key={field.name} className="border-white/5 hover:bg-white/5">
                                                                <TableCell className="font-semibold text-sm text-cyan-100">{field.name}</TableCell>
                                                                <TableCell className="text-xs text-amber-300 font-bold font-mono">{field.type}</TableCell>
                                                                <TableCell className="text-xs text-gray-400">{field.description}</TableCell>
                                                            </TableRow>
                                                        ))}
                                                    </TableBody>
                                                </Table>
                                            </CardContent>
                                        </Card>

                                        {/* Mock Data Preview */}
                                        {table.mockData && table.mockData.length > 0 && (
                                            <Card className="bg-black/20 border-white/5">
                                                <CardHeader className="py-3">
                                                    <CardTitle className="text-sm font-medium text-gray-300">Data Preview</CardTitle>
                                                </CardHeader>
                                                <CardContent className="p-0 overflow-hidden">
                                                    <ScrollArea className="h-[200px] w-full">
                                                        <Table>
                                                            <TableHeader>
                                                                <TableRow className="border-white/5 hover:bg-transparent">
                                                                    {Object.keys(table.mockData[0]).map(key => (
                                                                        <TableHead key={key} className="text-xs whitespace-nowrap text-gray-400">{key}</TableHead>
                                                                    ))}
                                                                </TableRow>
                                                            </TableHeader>
                                                            <TableBody>
                                                                {table.mockData.map((row, i) => (
                                                                    <TableRow key={i} className="border-white/5 hover:bg-white/5">
                                                                        {Object.values(row).map((val: any, j) => (
                                                                            <TableCell key={j} className="text-xs text-gray-300 whitespace-nowrap">
                                                                                {String(val)}
                                                                            </TableCell>
                                                                        ))}
                                                                    </TableRow>
                                                                ))}
                                                            </TableBody>
                                                        </Table>
                                                    </ScrollArea>
                                                </CardContent>
                                            </Card>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </TabsContent>

                        <TabsContent value="pages" className="mt-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {blueprint.pages.map(page => (
                                    <Card key={page.name} className="bg-slate-950/30 border-white/10 hover:border-emerald-500/30 transition-colors">
                                        <CardContent className="p-4 flex items-center justify-between">
                                            <div className="flex item-center gap-3">
                                                <div className="p-2 rounded-lg bg-emerald-500/10">
                                                    <FileText className="h-5 w-5 text-emerald-400" />
                                                </div>
                                                <div>
                                                    <p className="font-semibold text-white">{page.name}</p>
                                                    <p className="text-xs text-gray-400">Source: <span className="text-indigo-300">{page.sourceTable}</span></p>
                                                </div>
                                            </div>
                                            <Badge variant="secondary" className="bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 font-medium">{page.type}</Badge>
                                        </CardContent>
                                    </Card>
                                ))}
                            </div>
                        </TabsContent>

                        <TabsContent value="enums" className="mt-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {blueprint.enums.map(en => (
                                    <Card key={en.name} className="bg-slate-950/30 border-white/10">
                                        <CardHeader className="py-3">
                                            <div className="flex items-center gap-2">
                                                <List className="h-5 w-5 text-amber-400" />
                                                <CardTitle className="text-base text-white">{en.name}</CardTitle>
                                            </div>
                                        </CardHeader>
                                        <CardContent className="p-4 pt-0">
                                            <div className="flex flex-wrap gap-2">
                                                {en.values.map(val => (
                                                    <Badge key={val} variant="outline" className="border-white/10 text-gray-300">{val}</Badge>
                                                ))}
                                            </div>
                                        </CardContent>
                                    </Card>
                                ))}
                            </div>
                        </TabsContent>
                    </Tabs>
                </CardContent>
            </Card>
        </div>
    );
}
