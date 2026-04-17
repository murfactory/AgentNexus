import { useState, useMemo, useCallback, useEffect } from "react";
import { Card, CardHeader, CardTitle, CardDescription } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import {
    Database, FileText, List, Layers, Table as TableIcon,
    Box, Shield, Settings, Code, Workflow, Globe, Image as ImageIcon,
    Layout, FileBox, Server, Terminal, Edit2, ChevronDown, ChevronRight,
    Undo2, Redo2,
} from "lucide-react";
import { useAgentConfig } from "@/shared/lib/context/agent-config-context";

import type { ProposalBlueprint, ProposalTable, ProposalObject } from "@/features/al-app-factory/types/blueprint";
// Re-export for backwards compatibility
export type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

import { SectionHeader } from "./section-header";
import { GenericSection } from "./generic-section";
import { TableRenderer } from "./table-renderer";
import { PageRenderer } from "./page-renderer";
import { EnumRenderer } from "./enum-renderer";
import { ManifestRenderer } from "./manifest-renderer";
import { MermaidRenderer } from "./mermaid-renderer";
import { RelationDiagram } from "./relation-diagram";
import { ObjectEditDialog } from "./object-edit-dialog";
import { TranslationRenderer } from "./translation-renderer";
import { DevConfigPanel } from "./dev-config-panel";
import { CodeunitEditor } from "./codeunit-editor";
import { ValidationBanner } from "./validation-banner";
import { validateBlueprint } from "@/features/al-app-factory/lib/validate-blueprint";

interface ProposalViewerProps {
    blueprint: ProposalBlueprint;
    /** Original state (for extend-mode diff markers). Falsy → no markers. */
    baseBlueprint?: ProposalBlueprint;
    onUpdate?: (blueprint: ProposalBlueprint) => void;
    onDevelop?: () => void;
    onGenerateSpec?: () => void;
    onReject?: () => void;
    developLabel?: string;
}

export function diffStatus(baseList: any[] | undefined, currentItem: any, keyField: string = "name"): "new" | "changed" | "unchanged" {
    if (!baseList) return "unchanged";
    const baseItem = baseList.find(x => x[keyField] === currentItem[keyField]);
    if (!baseItem) return "new";
    return JSON.stringify(baseItem) === JSON.stringify(currentItem) ? "unchanged" : "changed";
}

export function ProposalViewer({ blueprint, baseBlueprint, onUpdate, onDevelop, onGenerateSpec, onReject, developLabel = "Develop App" }: ProposalViewerProps) {
    const { config } = useAgentConfig();
    const [activeSection, setActiveSection] = useState(blueprint.diagrams?.length ? "overview" : "tables");
    const [editingObject, setEditingObject] = useState<{ type: keyof ProposalBlueprint | 'field', data: Record<string, any>, index?: number, parentIndex?: number } | null>(null);
    const [showDevConfig, setShowDevConfig] = useState(false);
    const [history, setHistory] = useState<ProposalBlueprint[]>([]);
    const [future, setFuture] = useState<ProposalBlueprint[]>([]);
    const validation = useMemo(() => validateBlueprint(blueprint), [blueprint]);
    const hasBlockers = validation.blockers.length > 0;

    const wrappedUpdate = useCallback((next: ProposalBlueprint) => {
        setHistory(h => [...h, blueprint]);
        setFuture([]);
        onUpdate?.(next);
    }, [blueprint, onUpdate]);

    const undo = useCallback(() => {
        if (history.length === 0) return;
        const prev = history[history.length - 1];
        setHistory(h => h.slice(0, -1));
        setFuture(f => [blueprint, ...f]);
        onUpdate?.(prev);
    }, [history, blueprint, onUpdate]);

    const redo = useCallback(() => {
        if (future.length === 0) return;
        const next = future[0];
        setFuture(f => f.slice(1));
        setHistory(h => [...h, blueprint]);
        onUpdate?.(next);
    }, [future, blueprint, onUpdate]);

    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
            if ((e.ctrlKey || e.metaKey) && (e.key === "y" || (e.key === "z" && e.shiftKey))) { e.preventDefault(); redo(); }
        };
        window.addEventListener("keydown", handler);
        return () => window.removeEventListener("keydown", handler);
    }, [undo, redo]);

    const handleEdit = (type: keyof ProposalBlueprint, data: Record<string, any>, index: number) => {
        setEditingObject({ type, data: JSON.parse(JSON.stringify(data)), index });
    };

    const handleSave = (updatedData: Record<string, any>) => {
        if (!onUpdate || !editingObject) return;

        const type = editingObject.type as keyof ProposalBlueprint;
        if (Array.isArray(blueprint[type])) {
            const list = [...(blueprint[type] as Record<string, any>[])];
            if (editingObject.index !== undefined && editingObject.index >= 0) {
                list[editingObject.index] = updatedData;
            }
            wrappedUpdate({ ...blueprint, [type]: list });
        }
        setEditingObject(null);
    };

    // Helper to add objects safely
    const addObject = (key: keyof ProposalBlueprint, newItem: ProposalObject | ProposalTable | Record<string, any>) => {
        if (!onUpdate) return;
        const currentList = (blueprint[key] as Record<string, any>[]) || [];
        wrappedUpdate({ ...blueprint, [key]: [...currentList, newItem] });
    };

    const handlers = {
        addTable: () => {
            if (!onUpdate) return;
            const newTable: ProposalTable = {
                id: 50100 + blueprint.tables.length,
                name: "NewTable",
                fields: [
                    { name: "No.", type: "Code[20]", caption: "No.", description: "Primary Key" },
                    { name: "Description", type: "Text[100]", caption: "Description", description: "Description" }
                ],
                keys: ["No."]
            };
            wrappedUpdate({ ...blueprint, tables: [...blueprint.tables, newTable] });
        },
        addPage: () => addObject('pages', { name: "NewPage", type: "Card", sourceTable: "NewTable" }),
        addEnum: () => addObject('enums', { name: "NewEnum", values: ["Value1"] }),
        addCodeunit: () => addObject('codeunits', { id: 0, name: "NewCodeunit", type: "Codeunit", description: "Business Logic" }),
        addReport: () => addObject('reports', { id: 0, name: "NewReport", type: "Report", description: "Report" }),
        addXmlPort: () => addObject('xmlPorts', { id: 0, name: "NewXmlPort", type: "XmlPort", description: "XML Import/Export" }),
        addQuery: () => addObject('queries', { id: 0, name: "NewQuery", type: "Query", description: "Query" }),
        addInterface: () => addObject('interfaces', { id: 0, name: "NewInterface", type: "Interface", description: "Interface" }),
        addControlAddin: () => addObject('controlAddins', { id: 0, name: "NewControlAddin", type: "ControlAddin", description: "JavaScript Control" }),

        addTableExt: () => addObject('tableExtensions', { id: 0, name: "NewTableExt", type: "TableExtension", description: "Extends existing table", extends: "Customer" }),
        addPageExt: () => addObject('pageExtensions', { id: 0, name: "NewPageExt", type: "PageExtension", description: "Extends existing page", extends: "Customer Card" }),
        addReportExt: () => addObject('reportExtensions', { id: 0, name: "NewReportExt", type: "ReportExtension", description: "Extends report", extends: "Standard Sales - Invoice" }),
        addEnumExt: () => addObject('enumExtensions', { id: 0, name: "NewEnumExt", type: "EnumExtension", description: "Extends enum", extends: "Sales Line Type" }),
        addPermSetExt: () => addObject('permissionSetExtensions', { id: 0, name: "NewPermSetExt", type: "PermissionSetExtension", description: "Extends permission set", extends: "D365 BASIC" }),

        addPermSet: () => addObject('permissions', { id: 0, name: "NewPermSet", type: "PermissionSet", description: "Custom Permissions" }),
        addDependency: () => addObject('dependencies', { id: "", name: "NewDependency", publisher: "Publisher", version: "1.0.0.0" }),
    };

    const categories = [
        {
            title: "Overview",
            items: [
                { id: "overview", label: "Architecture", icon: Workflow, count: blueprint.diagrams?.length || 0 },
            ]
        },
        {
            title: "Core Data",
            items: [
                { id: "tables", label: "Tables", icon: TableIcon, count: blueprint.tables?.length || 0 },
                { id: "enums", label: "Enums", icon: List, count: blueprint.enums?.length || 0 },
                { id: "queries", label: "Queries", icon: Database, count: blueprint.queries?.length || 0 },
            ]
        },
        {
            title: "User Interface",
            items: [
                { id: "pages", label: "Pages", icon: Layers, count: blueprint.pages?.length || 0 },
                { id: "reportLayouts", label: "Report Layouts", icon: Layout, count: blueprint.reportLayouts?.length || 0 },
                { id: "controlAddins", label: "Control Add-ins", icon: Code, count: blueprint.controlAddins?.length || 0 },
            ]
        },
        {
            title: "Logic & Process",
            items: [
                { id: "codeunits", label: "Codeunits", icon: Settings, count: blueprint.codeunits?.length || 0 },
                { id: "reports", label: "Reports", icon: FileText, count: blueprint.reports?.length || 0 },
                { id: "xmlports", label: "XMLports", icon: Server, count: blueprint.xmlPorts?.length || 0 },
                { id: "interfaces", label: "Interfaces", icon: Workflow, count: blueprint.interfaces?.length || 0 },
            ]
        },
        {
            title: "Extensions",
            items: [
                { id: "tableExts", label: "Table Ext.", icon: TableIcon, count: blueprint.tableExtensions?.length || 0 },
                { id: "pageExts", label: "Page Ext.", icon: Layers, count: blueprint.pageExtensions?.length || 0 },
                { id: "reportExts", label: "Report Ext.", icon: FileText, count: blueprint.reportExtensions?.length || 0 },
                { id: "enumExts", label: "Enum Ext.", icon: List, count: blueprint.enumExtensions?.length || 0 },
                { id: "permSetExts", label: "PermSet Ext.", icon: Shield, count: blueprint.permissionSetExtensions?.length || 0 },
            ]
        },
        {
            title: "App Configuration",
            items: [
                { id: "manifest", label: "App Manifest", icon: FileBox, count: 1 },
                { id: "permissions", label: "Permissions", icon: Shield, count: blueprint.permissions?.length || 0 },
                { id: "dependencies", label: "Dependencies", icon: Box, count: blueprint.dependencies?.length || 0 },
                { id: "resources", label: "Resources", icon: ImageIcon, count: blueprint.resources?.length || 0 },
                { id: "translations", label: "Translations", icon: Globe, count: blueprint.translations?.length || 0 },
            ]
        }
    ];

    return (
        <Card className="bg-slate-900/50 backdrop-blur-xl border border-white/10 h-[calc(100vh-140px)] min-h-[600px] flex flex-col overflow-hidden">
            <CardHeader className="border-b border-white/10 shrink-0 bg-slate-900/80">
                <div className="flex flex-col gap-4">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-cyan-500/10 rounded-lg">
                            <Layers className="h-6 w-6 text-cyan-400" />
                        </div>
                        <div>
                            <CardTitle className="text-xl text-white">{blueprint.title}</CardTitle>
                            <CardDescription className="text-gray-400 truncate max-w-md">{blueprint.description}</CardDescription>
                        </div>
                        <div className="flex-1" />
                        {/* Development Controls */}
                        <div className="flex items-center gap-2">
                            <div className="flex items-center gap-1 mr-1">
                                <button onClick={undo} disabled={history.length === 0} className="p-1.5 text-white/70 hover:text-white disabled:opacity-30" title="Rückgängig (Strg+Z)">
                                    <Undo2 className="w-4 h-4" />
                                </button>
                                <button onClick={redo} disabled={future.length === 0} className="p-1.5 text-white/70 hover:text-white disabled:opacity-30" title="Wiederholen (Strg+Y)">
                                    <Redo2 className="w-4 h-4" />
                                </button>
                            </div>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                    const json = JSON.stringify(blueprint, null, 2);
                                    const blob = new Blob([json], { type: 'application/json' });
                                    const url = URL.createObjectURL(blob);
                                    const a = document.createElement('a');
                                    a.href = url;
                                    a.download = `${blueprint.title.replace(/\s+/g, '-').toLowerCase()}-blueprint.json`;
                                    a.click();
                                    URL.revokeObjectURL(url);
                                }}
                                className="border-white/10 text-gray-400 hover:text-white"
                            >
                                Export
                            </Button>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                    const input = document.createElement('input');
                                    input.type = 'file';
                                    input.accept = '.json';
                                    input.onchange = async (e) => {
                                        const file = (e.target as HTMLInputElement).files?.[0];
                                        if (!file || !onUpdate) return;
                                        const text = await file.text();
                                        try {
                                            const imported = JSON.parse(text) as ProposalBlueprint;
                                            if (!imported.title) throw new Error('Invalid blueprint');
                                            wrappedUpdate(imported);
                                        } catch {
                                            alert('Invalid blueprint file');
                                        }
                                    };
                                    input.click();
                                }}
                                className="border-white/10 text-gray-400 hover:text-white"
                            >
                                Import
                            </Button>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setShowDevConfig(!showDevConfig)}
                                className={`border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/10 ${showDevConfig ? 'bg-cyan-500/10' : ''}`}
                            >
                                <Settings className="w-4 h-4 mr-2" />
                                Config
                            </Button>
                            <Button
                                size="sm"
                                disabled={hasBlockers}
                                onClick={() => onDevelop && onDevelop()}
                                title={hasBlockers ? "Blocker in der Validierung verhindern den Build" : undefined}
                                className="bg-green-600 hover:bg-green-700 text-white shadow-lg shadow-green-900/20 disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                                <Terminal className="w-4 h-4 mr-2" />
                                {developLabel}
                            </Button>
                        </div>
                    </div>

                    {/* Development Configuration Panel (Global View) */}
                    {showDevConfig && <DevConfigPanel config={config} />}
                </div>
            </CardHeader>
            <div className="flex flex-1 overflow-hidden">
                {/* Sidebar */}
                <div className="w-64 bg-slate-950/50 border-r border-white/10 flex flex-col overflow-y-auto p-4 space-y-6 shrink-0 scrollbar-thin">
                    {categories.map((cat) => (
                        <div key={cat.title}>
                            <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2 px-2">{cat.title}</h4>
                            <div className="space-y-0.5">
                                {cat.items.map((item) => (
                                    <button
                                        key={item.id}
                                        onClick={() => setActiveSection(item.id)}
                                        className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-all duration-200 group ${activeSection === item.id ? 'bg-cyan-500/10 text-cyan-300 shadow-sm shadow-cyan-900/20' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}
                                    >
                                        <div className="flex items-center gap-3">
                                            <item.icon className={`h-4 w-4 ${activeSection === item.id ? 'text-cyan-400' : 'text-gray-500 group-hover:text-gray-300'}`} />
                                            <span>{item.label}</span>
                                        </div>
                                        {item.count > 0 && item.id !== 'manifest' && (
                                            <Badge variant="secondary" className={`text-[10px] h-5 px-1.5 ${activeSection === item.id ? 'bg-cyan-500/20 text-cyan-200' : 'bg-white/5 text-gray-500 group-hover:bg-white/10 group-hover:text-gray-300'}`}>{item.count}</Badge>
                                        )}
                                    </button>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>

                {/* Content Area */}
                <div className="flex-1 overflow-hidden flex flex-col bg-slate-900/20">
                    <ScrollArea className="flex-1 p-6">
                        <div className="max-w-5xl mx-auto space-y-6 pb-12">
                            {onUpdate && <ValidationBanner result={validation} blueprint={blueprint} onApplyFix={wrappedUpdate} />}
                            {/* Overview */}
                            {activeSection === 'overview' && (
                                <div className="space-y-6">
                                    <SectionHeader title="Solution Architecture" />
                                    {blueprint.diagrams?.map((diagram, idx) => (
                                        <Card key={idx} className="bg-white/5 border-white/10 p-6 overflow-hidden">
                                            <MermaidRenderer chart={diagram} />
                                        </Card>
                                    ))}
                                    {(blueprint.tables && blueprint.tables.length > 0) && (
                                        <Card className="bg-white/5 border-white/10 p-6 overflow-hidden">
                                            <h3 className="text-sm font-semibold text-gray-300 mb-3">Relations</h3>
                                            <RelationDiagram blueprint={blueprint} />
                                        </Card>
                                    )}
                                    {(!blueprint.diagrams || blueprint.diagrams.length === 0) && (!blueprint.tables || blueprint.tables.length === 0) && (
                                        <div className="p-8 text-center text-gray-500 border border-dashed border-white/10 rounded-xl">
                                            No diagrams available.
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Tables */}
                            {activeSection === 'tables' && (
                                <div className="space-y-6">
                                    <SectionHeader title="Tables" onAdd={handlers.addTable} />
                                    {blueprint.tables.map((table, idx) => (
                                        <TableRenderer
                                            key={idx}
                                            table={table}
                                            validation={validation}
                                            baseBlueprint={baseBlueprint}
                                            onEdit={() => handleEdit('tables', table, idx)}
                                            ownTableNames={blueprint.tables.map(t => t.name)}
                                            ownEnumNames={(blueprint.enums || []).map(e => e.name)}
                                            onTableChange={onUpdate ? (updated) => {
                                                const tables = [...blueprint.tables];
                                                tables[idx] = updated;
                                                wrappedUpdate({ ...blueprint, tables });
                                            } : undefined}
                                        />
                                    ))}
                                    {(!blueprint.tables || blueprint.tables.length === 0) && (
                                        <div className="p-8 text-center text-gray-500 border border-dashed border-white/10 rounded-xl">
                                            No tables defined.
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Enums */}
                            {activeSection === 'enums' && (
                                <div className="space-y-6">
                                    <SectionHeader title="Enums" onAdd={handlers.addEnum} />
                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                        {blueprint.enums.map((en, idx) => (
                                            <EnumRenderer key={idx} en={en} validation={validation} baseBlueprint={baseBlueprint} />
                                        ))}
                                    </div>
                                    {(!blueprint.enums || blueprint.enums.length === 0) && (
                                        <div className="p-8 text-center text-gray-500 border border-dashed border-white/10 rounded-xl">
                                            No enums defined.
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Queries */}
                            {activeSection === 'queries' && (
                                <GenericSection title="Queries" objects={blueprint.queries} onAdd={handlers.addQuery} onEdit={(obj: ProposalObject, idx: number) => handleEdit('queries', obj, idx)} icon={Database} />
                            )}

                            {/* Pages */}
                            {activeSection === 'pages' && (
                                <div className="space-y-6">
                                    <SectionHeader title="Pages" onAdd={handlers.addPage} />
                                    <div className="grid grid-cols-1 gap-6">
                                        {blueprint.pages.map((page, idx) => (
                                            <PageRenderer
                                                key={idx}
                                                page={page}
                                                validation={validation}
                                                baseBlueprint={baseBlueprint}
                                                onEdit={() => handleEdit('pages', page, idx)}
                                                blueprint={blueprint}
                                                onPageChange={onUpdate ? (updated) => {
                                                    const pages = [...blueprint.pages];
                                                    pages[idx] = updated;
                                                    wrappedUpdate({ ...blueprint, pages });
                                                } : undefined}
                                            />
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Report Layouts */}
                            {activeSection === 'reportLayouts' && (
                                <GenericSection title="Report Layouts" objects={blueprint.reportLayouts} onAdd={() => addObject('reportLayouts', { name: "NewLayout", type: "RDLC", description: "Layout" })} onEdit={(obj: ProposalObject, idx: number) => handleEdit('reportLayouts', obj, idx)} icon={Layout} />
                            )}

                            {/* Control Add-ins */}
                            {activeSection === 'controlAddins' && (
                                <GenericSection title="Control Add-ins" objects={blueprint.controlAddins} onAdd={handlers.addControlAddin} onEdit={(obj: ProposalObject, idx: number) => handleEdit('controlAddins', obj, idx)} icon={Code} />
                            )}

                            {/* Codeunits */}
                            {activeSection === 'codeunits' && (
                                <div className="space-y-6">
                                    <SectionHeader title="Codeunits" onAdd={handlers.addCodeunit} />
                                    <div className="space-y-4">
                                        {(blueprint.codeunits || []).map((cu, idx) => (
                                            <CodeunitCard
                                                key={idx}
                                                codeunit={cu}
                                                onEdit={() => handleEdit('codeunits', cu, idx)}
                                                onChange={onUpdate ? (updated) => {
                                                    const codeunits = [...(blueprint.codeunits || [])];
                                                    codeunits[idx] = updated;
                                                    wrappedUpdate({ ...blueprint, codeunits });
                                                } : undefined}
                                            />
                                        ))}
                                        {(!blueprint.codeunits || blueprint.codeunits.length === 0) && (
                                            <div className="p-8 text-center text-gray-600 border-2 border-dashed border-white/5 rounded-xl flex flex-col items-center justify-center gap-2">
                                                <div className="p-3 bg-white/5 rounded-full mb-2">
                                                    <Settings className="h-6 w-6 text-gray-500" />
                                                </div>
                                                <p>No codeunits defined.</p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* Reports */}
                            {activeSection === 'reports' && (
                                <GenericSection title="Reports" objects={blueprint.reports} onAdd={handlers.addReport} onEdit={(obj: ProposalObject, idx: number) => handleEdit('reports', obj, idx)} icon={FileText} />
                            )}

                            {/* XMLPorts */}
                            {activeSection === 'xmlports' && (
                                <GenericSection title="XMLPorts" objects={blueprint.xmlPorts} onAdd={handlers.addXmlPort} onEdit={(obj: ProposalObject, idx: number) => handleEdit('xmlPorts', obj, idx)} icon={Server} />
                            )}

                            {/* Interfaces */}
                            {activeSection === 'interfaces' && (
                                <GenericSection title="Interfaces" objects={blueprint.interfaces} onAdd={handlers.addInterface} onEdit={(obj: ProposalObject, idx: number) => handleEdit('interfaces', obj, idx)} icon={Workflow} />
                            )}

                            {/* Extensions */}
                            {activeSection === 'tableExts' && (
                                <GenericSection title="Table Extensions" objects={blueprint.tableExtensions} onAdd={handlers.addTableExt} onEdit={(obj: ProposalObject, idx: number) => handleEdit('tableExtensions', obj, idx)} icon={TableIcon} />
                            )}
                            {activeSection === 'pageExts' && (
                                <GenericSection title="Page Extensions" objects={blueprint.pageExtensions} onAdd={handlers.addPageExt} onEdit={(obj: ProposalObject, idx: number) => handleEdit('pageExtensions', obj, idx)} icon={Layers} />
                            )}
                            {activeSection === 'reportExts' && (
                                <GenericSection title="Report Extensions" objects={blueprint.reportExtensions} onAdd={handlers.addReportExt} onEdit={(obj: ProposalObject, idx: number) => handleEdit('reportExtensions', obj, idx)} icon={FileText} />
                            )}
                            {activeSection === 'enumExts' && (
                                <GenericSection title="Enum Extensions" objects={blueprint.enumExtensions} onAdd={handlers.addEnumExt} onEdit={(obj: ProposalObject, idx: number) => handleEdit('enumExtensions', obj, idx)} icon={List} />
                            )}
                            {activeSection === 'permSetExts' && (
                                <GenericSection title="Permission Set Extensions" objects={blueprint.permissionSetExtensions} onAdd={handlers.addPermSetExt} onEdit={(obj: ProposalObject, idx: number) => handleEdit('permissionSetExtensions', obj, idx)} icon={Shield} />
                            )}

                            {/* App Config */}
                            {activeSection === 'manifest' && (
                                <ManifestRenderer manifest={blueprint.appManifest} />
                            )}
                            {activeSection === 'permissions' && (
                                <GenericSection title="Permission Sets" objects={blueprint.permissions} onAdd={handlers.addPermSet} onEdit={(obj: ProposalObject, idx: number) => handleEdit('permissions', obj, idx)} icon={Shield} />
                            )}
                            {activeSection === 'dependencies' && (
                                <GenericSection title="Dependencies" objects={blueprint.dependencies as ProposalObject[]} onAdd={handlers.addDependency} onEdit={(obj: ProposalObject, idx: number) => handleEdit('dependencies', obj, idx)} icon={Box} />
                            )}
                            {activeSection === 'resources' && (
                                <GenericSection title="Resources" objects={blueprint.resources} onAdd={() => addObject('resources', { name: "NewResource", type: "Media", description: "Resource file" })} onEdit={(obj: ProposalObject, idx: number) => handleEdit('resources', obj, idx)} icon={ImageIcon} />
                            )}
                            {activeSection === 'translations' && (
                                <TranslationRenderer blueprint={blueprint} onUpdate={onUpdate ? wrappedUpdate : undefined} />
                            )}

                        </div>
                    </ScrollArea>
                </div>
            </div>
            {
                editingObject && (
                    <ObjectEditDialog
                        open={!!editingObject}
                        onOpenChange={(open: boolean) => !open && setEditingObject(null)}
                        object={editingObject.data}
                        type={editingObject.type as string}
                        onSave={handleSave}
                    />
                )
            }
        </Card >
    );
}

function CodeunitCard({ codeunit, onEdit, onChange }: { codeunit: ProposalObject; onEdit: () => void; onChange?: (cu: ProposalObject) => void }) {
    const [expanded, setExpanded] = useState(false);
    return (
        <Card className="bg-slate-950/30 border-white/10 p-4 hover:border-white/20 transition-all">
            <div className="flex items-center justify-between gap-4">
                <button
                    type="button"
                    onClick={() => setExpanded(e => !e)}
                    className="flex items-center gap-4 flex-1 text-left"
                >
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-white/5">
                        <Settings className="h-5 w-5 text-gray-400" />
                    </div>
                    <div className="flex-1">
                        <p className="font-semibold text-white flex items-center gap-2">
                            {expanded ? <ChevronDown className="h-4 w-4 text-gray-500" /> : <ChevronRight className="h-4 w-4 text-gray-500" />}
                            {codeunit.name}
                            {codeunit.subType && codeunit.subType !== "Normal" && (
                                <Badge variant="secondary" className="bg-purple-500/10 text-purple-300 border-purple-500/30 text-[10px]">{codeunit.subType}</Badge>
                            )}
                        </p>
                        <div className="flex flex-col text-sm ml-6">
                            {codeunit.description && <span className="text-gray-500">{codeunit.description}</span>}
                            {codeunit.procedures && codeunit.procedures.length > 0 && (
                                <span className="text-gray-500">{codeunit.procedures.length} procedure{codeunit.procedures.length === 1 ? '' : 's'}</span>
                            )}
                        </div>
                    </div>
                </button>
                <div className="flex items-center gap-2">
                    {codeunit.id ? <Badge variant="secondary" className="bg-slate-800 text-gray-400 font-mono text-xs">{codeunit.id}</Badge> : null}
                    <Button size="icon" variant="ghost" className="h-8 w-8 text-gray-500 hover:text-white" onClick={onEdit}>
                        <Edit2 className="h-4 w-4" />
                    </Button>
                </div>
            </div>
            {expanded && onChange && (
                <div className="mt-4 pt-4 border-t border-white/5">
                    <CodeunitEditor codeunit={codeunit} onChange={onChange} />
                </div>
            )}
            {expanded && !onChange && (
                <div className="mt-4 pt-4 border-t border-white/5 text-xs text-gray-500">
                    Read-only view (no onUpdate handler)
                </div>
            )}
        </Card>
    );
}
