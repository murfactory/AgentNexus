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

export interface ProposalObject {
    id: number;
    name: string;
    type: string;
    description: string;
    extends?: string; // For extensions
}

export interface ProposalBlueprint {
    title: string;
    description: string;
    tables: ProposalTable[];
    pages: ProposalPage[];
    enums: ProposalEnum[];
    tableExtensions?: ProposalObject[];
    pageExtensions?: ProposalObject[];
    codeunits?: ProposalObject[];
    reports?: ProposalObject[];
    xmlPorts?: ProposalObject[];
    permissions?: ProposalObject[];
}

interface ProposalViewerProps {
    blueprint: ProposalBlueprint;
}

export function ProposalViewer({ blueprint }: ProposalViewerProps) {
    const hasTableExts = blueprint.tableExtensions && blueprint.tableExtensions.length > 0;
    const hasPageExts = blueprint.pageExtensions && blueprint.pageExtensions.length > 0;
    const hasCodeunits = blueprint.codeunits && blueprint.codeunits.length > 0;
    const hasReports = blueprint.reports && blueprint.reports.length > 0;
    const hasXmlPorts = blueprint.xmlPorts && blueprint.xmlPorts.length > 0;
    const hasPermissions = blueprint.permissions && blueprint.permissions.length > 0;

    return (
        <div className="space-y-6">
            <Card className="bg-slate-900/50 backdrop-blur-xl border border-white/10">
                <CardHeader>
                    <div className="flex items-center gap-3">
                        <Layers className="h-8 w-8 text-cyan-400" />
                        <CardTitle className="text-2xl text-white">{blueprint.title}</CardTitle>
                    </div>
                    <CardDescription className="text-lg text-gray-400">{blueprint.description}</CardDescription>
                </CardHeader>
                <CardContent>
                    <Tabs defaultValue="tables" className="w-full">
                        <TabsList className="bg-slate-950/50 border border-white/10 p-1 flex flex-wrap h-auto gap-1">
                            <TabsTrigger value="tables" className="data-[state=active]:bg-cyan-500 data-[state=active]:text-white transition-all text-base px-4 py-2">Tables</TabsTrigger>
                            <TabsTrigger value="pages" className="data-[state=active]:bg-emerald-500 data-[state=active]:text-white transition-all text-base px-4 py-2">Pages</TabsTrigger>
                            <TabsTrigger value="enums" className="data-[state=active]:bg-amber-500 data-[state=active]:text-white transition-all text-base px-4 py-2">Enums</TabsTrigger>
                            {hasTableExts && <TabsTrigger value="tableExts" className="data-[state=active]:bg-blue-500 data-[state=active]:text-white transition-all text-base px-4 py-2">Table Ext.</TabsTrigger>}
                            {hasPageExts && <TabsTrigger value="pageExts" className="data-[state=active]:bg-teal-500 data-[state=active]:text-white transition-all text-base px-4 py-2">Page Ext.</TabsTrigger>}
                            {hasCodeunits && <TabsTrigger value="codeunits" className="data-[state=active]:bg-violet-500 data-[state=active]:text-white transition-all text-base px-4 py-2">Codeunits</TabsTrigger>}
                            {hasReports && <TabsTrigger value="reports" className="data-[state=active]:bg-pink-500 data-[state=active]:text-white transition-all text-base px-4 py-2">Reports</TabsTrigger>}
                            {hasXmlPorts && <TabsTrigger value="xmlports" className="data-[state=active]:bg-orange-500 data-[state=active]:text-white transition-all text-base px-4 py-2">XMLports</TabsTrigger>}
                            {hasPermissions && <TabsTrigger value="permissions" className="data-[state=active]:bg-red-500 data-[state=active]:text-white transition-all text-base px-4 py-2">Permissions</TabsTrigger>}
                        </TabsList>

                        <TabsContent value="tables" className="mt-6 space-y-8">
                            {blueprint.tables.map((table) => (
                                <div key={table.name} className="space-y-4 rounded-xl border border-white/10 bg-slate-950/30 p-6">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-3">
                                            <TableIcon className="h-6 w-6 text-indigo-400" />
                                            <h3 className="font-semibold text-white text-xl">{table.name}</h3>
                                            <Badge variant="outline" className="border-indigo-400 text-indigo-300 font-mono text-sm px-2 py-0.5">{table.id}</Badge>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                        {/* Schema Definition */}
                                        <Card className="bg-black/20 border-white/5">
                                            <CardHeader className="py-4">
                                                <CardTitle className="text-base font-medium text-gray-300">Schema</CardTitle>
                                            </CardHeader>
                                            <CardContent className="p-0">
                                                <Table>
                                                    <TableHeader>
                                                        <TableRow className="border-white/5 hover:bg-transparent">
                                                            <TableHead className="text-sm font-semibold text-gray-400">Field</TableHead>
                                                            <TableHead className="text-sm font-semibold text-gray-400">Type</TableHead>
                                                            <TableHead className="text-sm font-semibold text-gray-400">Description</TableHead>
                                                        </TableRow>
                                                    </TableHeader>
                                                    <TableBody>
                                                        {table.fields.map((field) => (
                                                            <TableRow key={field.name} className="border-white/5 hover:bg-white/5">
                                                                <TableCell className="font-semibold text-base text-cyan-100">{field.name}</TableCell>
                                                                <TableCell className="text-sm text-amber-300 font-bold font-mono">{field.type}</TableCell>
                                                                <TableCell className="text-sm text-gray-400">{field.description}</TableCell>
                                                            </TableRow>
                                                        ))}
                                                    </TableBody>
                                                </Table>
                                            </CardContent>
                                        </Card>

                                        {/* Mock Data Preview */}
                                        {table.mockData && table.mockData.length > 0 && (
                                            <Card className="bg-black/20 border-white/5">
                                                <CardHeader className="py-4">
                                                    <CardTitle className="text-base font-medium text-gray-300">Data Preview</CardTitle>
                                                </CardHeader>
                                                <CardContent className="p-0 overflow-hidden">
                                                    <ScrollArea className="h-[250px] w-full">
                                                        <Table>
                                                            <TableHeader>
                                                                <TableRow className="border-white/5 hover:bg-transparent">
                                                                    {Object.keys(table.mockData[0]).map(key => (
                                                                        <TableHead key={key} className="text-sm whitespace-nowrap text-gray-400">{key}</TableHead>
                                                                    ))}
                                                                </TableRow>
                                                            </TableHeader>
                                                            <TableBody>
                                                                {table.mockData.map((row, i) => (
                                                                    <TableRow key={i} className="border-white/5 hover:bg-white/5">
                                                                        {Object.values(row).map((val: any, j) => (
                                                                            <TableCell key={j} className="text-sm text-gray-300 whitespace-nowrap">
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

                        <TabsContent value="pages" className="mt-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                {blueprint.pages.map(page => (
                                    <Card key={page.name} className="bg-slate-950/30 border-white/10 hover:border-emerald-500/30 transition-colors">
                                        <CardContent className="p-6 flex items-center justify-between">
                                            <div className="flex item-center gap-4">
                                                <div className="p-3 rounded-xl bg-emerald-500/10">
                                                    <FileText className="h-6 w-6 text-emerald-400" />
                                                </div>
                                                <div>
                                                    <p className="font-semibold text-white text-lg">{page.name}</p>
                                                    <p className="text-sm text-gray-400">Source: <span className="text-indigo-300">{page.sourceTable}</span></p>
                                                </div>
                                            </div>
                                            <Badge variant="secondary" className="bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 font-medium text-sm px-3 py-1">{page.type}</Badge>
                                        </CardContent>
                                    </Card>
                                ))}
                            </div>
                        </TabsContent>

                        <TabsContent value="enums" className="mt-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                {blueprint.enums.map(en => (
                                    <Card key={en.name} className="bg-slate-950/30 border-white/10">
                                        <CardHeader className="py-4">
                                            <div className="flex items-center gap-3">
                                                <List className="h-6 w-6 text-amber-400" />
                                                <CardTitle className="text-lg text-white">{en.name}</CardTitle>
                                            </div>
                                        </CardHeader>
                                        <CardContent className="p-6 pt-0">
                                            <div className="flex flex-wrap gap-2">
                                                {en.values.map(val => (
                                                    <Badge key={val} variant="outline" className="border-white/10 text-gray-300 text-sm px-3 py-1">{val}</Badge>
                                                ))}
                                            </div>
                                        </CardContent>
                                    </Card>
                                ))}
                            </div>
                        </TabsContent>

                        {/* Generic renderers for new types */}
                        {hasTableExts && (
                            <TabsContent value="tableExts" className="mt-6">
                                <GenericObjectList objects={blueprint.tableExtensions!} icon={<Database className="h-6 w-6 text-blue-400" />} colorClass="text-blue-400" bgClass="bg-blue-500/10" badgeClass="bg-blue-500/20 text-blue-300" />
                            </TabsContent>
                        )}
                        {hasPageExts && (
                            <TabsContent value="pageExts" className="mt-6">
                                <GenericObjectList objects={blueprint.pageExtensions!} icon={<FileText className="h-6 w-6 text-teal-400" />} colorClass="text-teal-400" bgClass="bg-teal-500/10" badgeClass="bg-teal-500/20 text-teal-300" />
                            </TabsContent>
                        )}
                        {hasCodeunits && (
                            <TabsContent value="codeunits" className="mt-6">
                                <GenericObjectList objects={blueprint.codeunits!} icon={<Settings className="h-6 w-6 text-violet-400" />} colorClass="text-violet-400" bgClass="bg-violet-500/10" badgeClass="bg-violet-500/20 text-violet-300" />
                            </TabsContent>
                        )}
                        {hasReports && (
                            <TabsContent value="reports" className="mt-6">
                                <GenericObjectList objects={blueprint.reports!} icon={<FileText className="h-6 w-6 text-pink-400" />} colorClass="text-pink-400" bgClass="bg-pink-500/10" badgeClass="bg-pink-500/20 text-pink-300" />
                            </TabsContent>
                        )}
                        {hasXmlPorts && (
                            <TabsContent value="xmlports" className="mt-6">
                                <GenericObjectList objects={blueprint.xmlPorts!} icon={<Database className="h-6 w-6 text-orange-400" />} colorClass="text-orange-400" bgClass="bg-orange-500/10" badgeClass="bg-orange-500/20 text-orange-300" />
                            </TabsContent>
                        )}
                        {hasPermissions && (
                            <TabsContent value="permissions" className="mt-6">
                                <GenericObjectList objects={blueprint.permissions!} icon={<Settings className="h-6 w-6 text-red-400" />} colorClass="text-red-400" bgClass="bg-red-500/10" badgeClass="bg-red-500/20 text-red-300" />
                            </TabsContent>
                        )}
                    </Tabs>
                </CardContent>
            </Card>
        </div>
    );
}


function GenericObjectList({ objects, icon, colorClass, bgClass, badgeClass }: { objects: ProposalObject[], icon: React.ReactNode, colorClass: string, bgClass: string, badgeClass: string }) {
    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {objects.map(obj => (
                <Card key={obj.name} className="bg-slate-950/30 border-white/10 hover:border-white/20 transition-colors">
                    <CardContent className="p-6 flex items-center justify-between">
                        <div className="flex item-center gap-4">
                            <div className={`p-3 rounded-xl ${bgClass}`}>
                                {icon}
                            </div>
                            <div>
                                <p className="font-semibold text-white text-xl">{obj.name}</p>
                                <div className="flex flex-col">
                                    <p className="text-base text-gray-400">{obj.description}</p>
                                    {obj.extends && <p className="text-base text-gray-500 mt-1">Extends: <span className={colorClass}>{obj.extends}</span></p>}
                                </div>
                            </div>
                        </div>
                        <Badge variant="secondary" className={`${badgeClass} font-medium text-base px-3 py-1`}>{obj.id}</Badge>
                    </CardContent>
                </Card>
            ))}
        </div>
    );
}

import { Settings } from "lucide-react"; // Import missing icon
