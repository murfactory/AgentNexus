import { useState, useEffect, useRef, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "./ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Trash2, Edit2, Save } from "lucide-react";
import {
    Database, FileText, List, Layers, Table as TableIcon, Plus,
    Box, Shield, Settings, Code, Workflow, Globe, Image as ImageIcon,
    ChevronRight, Layout, FileBox, Server, Terminal,
} from "lucide-react";

// --- Types ---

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

export interface ProposalPageField {
    name: string;
    sourceExpression?: string;
    caption?: string;
    type: "Field" | "Group" | "Part";
    subFields?: ProposalPageField[]; // For groups
}

export interface ProposalPage {
    name: string;
    type: string;
    sourceTable: string;
    caption?: string;
    layout?: ProposalPageField[];
}

export interface ProposalEnum {
    name: string;
    values: string[];
}

export interface ProposalObject {
    id?: number | string;
    name: string;
    type: string;
    description?: string;
    extends?: string;
    publisher?: string;
    version?: string;
    entries?: Record<string, string>; // For translations
}

export interface ProposalDependency {
    id: string;
    name: string;
    publisher: string;
    version: string;
}

export interface ProposalManifest {
    id: string;
    name: string;
    publisher: string;
    version: string;
    brief?: string;
    description?: string;
    privacyStatement?: string;
    EULA?: string;
    help?: string;
    url?: string;
    contextSensitiveHelpUrl?: string;
    showMyCode?: boolean;
    runtime?: string;
}

export interface ProposalBlueprint {
    title: string;
    description: string;
    tables: ProposalTable[];
    pages: ProposalPage[];
    enums: ProposalEnum[];
    tableExtensions?: ProposalObject[];
    pageExtensions?: ProposalObject[];
    enumExtensions?: ProposalObject[];
    codeunits?: ProposalObject[];
    interfaces?: ProposalObject[];
    controlAddins?: ProposalObject[];
    queries?: ProposalObject[];
    reports?: ProposalObject[];
    reportExtensions?: ProposalObject[];
    reportLayouts?: ProposalObject[]; // RDLC, Word, Excel
    xmlPorts?: ProposalObject[];
    permissions?: ProposalObject[];
    permissionSetExtensions?: ProposalObject[];
    translations?: ProposalObject[]; // .xlf
    resources?: ProposalObject[]; // Media, Icons
    dependencies?: ProposalDependency[];
    appManifest?: ProposalManifest;
    diagrams?: string[];
}

interface ProposalViewerProps {
    blueprint: ProposalBlueprint;

    onUpdate?: (blueprint: ProposalBlueprint) => void;
    onDevelop?: (options: { modelId: string; context: string[]; skills: string[]; template?: string }) => void;
}

// --- Component ---

export function ProposalViewer({ blueprint, onUpdate, onDevelop }: ProposalViewerProps) {

    const [activeSection, setActiveSection] = useState(blueprint.diagrams?.length ? "overview" : "tables");
    const [editingObject, setEditingObject] = useState<{ type: keyof ProposalBlueprint | 'field', data: any, index?: number, parentIndex?: number } | null>(null);
    
    // Development Configuration State
    const [selectedModel, setSelectedModel] = useState("gpt-4o");
    const [devContext, setDevContext] = useState("");
    const [devSkills, setDevSkills] = useState("AL Coding, Architecture, Unit Testing");
    const [devTemplate, setDevTemplate] = useState("Start-Digital-Solutions/AL-Go-App-Template");
    const [showDevConfig, setShowDevConfig] = useState(false);

    const handleEdit = (type: keyof ProposalBlueprint, data: any, index: number) => {
        setEditingObject({ type, data: JSON.parse(JSON.stringify(data)), index });
    };

    const handleSave = (updatedData: any) => {
        if (!onUpdate || !editingObject) return;

        const type = editingObject.type as keyof ProposalBlueprint;
        if (Array.isArray(blueprint[type])) {
            const list = [...(blueprint[type] as any[])];
            if (editingObject.index !== undefined && editingObject.index >= 0) {
                list[editingObject.index] = updatedData;
            }
            onUpdate({ ...blueprint, [type]: list });
        }
        setEditingObject(null);
    };

    // Helper to add objects safely
    const addObject = (key: keyof ProposalBlueprint, newItem: any) => {
        if (!onUpdate) return;
        const currentList = (blueprint[key] as any[]) || [];
        onUpdate({ ...blueprint, [key]: [...currentList, newItem] });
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
            onUpdate({ ...blueprint, tables: [...blueprint.tables, newTable] });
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
                                onClick={() => onUpdate && onDevelop && onDevelop({ 
                                    modelId: selectedModel, 
                                    context: devContext ? devContext.split('\n') : [], 
                                    skills: devSkills ? devSkills.split(',').map(s => s.trim()) : [],
                                    template: devTemplate 
                                })}
                                className="bg-green-600 hover:bg-green-700 text-white shadow-lg shadow-green-900/20"
                            >
                                <Terminal className="w-4 h-4 mr-2" />
                                Develop App
                            </Button>
                        </div>
                    </div>

                    {/* Development Configuration Panel */}
                    {showDevConfig && (
                        <div className="p-4 bg-slate-950/50 rounded-lg border border-cyan-500/20 space-y-4 animate-in slide-in-from-top-2">
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label className="text-xs text-cyan-400 uppercase tracking-wider font-semibold">AI Model</Label>
                                    <Select value={selectedModel} onValueChange={setSelectedModel}>
                                        <SelectTrigger className="bg-slate-900 border-slate-700">
                                            <SelectValue placeholder="Select Model" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="gpt-4o">GPT-4o (Azure)</SelectItem>
                                            <SelectItem value="claude-3-5-sonnet">Claude 3.5 Sonnet</SelectItem>
                                            <SelectItem value="glm-4">Z.ai GLM-4</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <p className="text-[10px] text-gray-500">Select the intelligence engine for code generation.</p>
                                </div>
                                <div className="space-y-2">
                                    <Label className="text-xs text-cyan-400 uppercase tracking-wider font-semibold">Context & Rules</Label>
                                    <Input 
                                        className="bg-slate-900 border-slate-700" 
                                        placeholder="e.g. 'Always use check-then-act pattern', 'Project: Retail'"
                                        value={devContext}
                                        onChange={(e) => setDevContext(e.target.value)}
                                    />
                                    <p className="text-[10px] text-gray-500">Add specific instructions or rules for the AI.</p>
                                </div>
                                <div className="space-y-2">
                                    <Label className="text-xs text-cyan-400 uppercase tracking-wider font-semibold">Agent Skills</Label>
                                    <Input 
                                        className="bg-slate-900 border-slate-700 font-mono text-xs" 
                                        placeholder="Comma-separated skills (e.g. CI/CD, Testing)"
                                        value={devSkills}
                                        onChange={(e) => setDevSkills(e.target.value)}
                                    />
                                    <p className="text-[10px] text-gray-500">Inject additional capabilities into the coding agent.</p>
                                </div>
                                <div className="space-y-2">
                                    <Label className="text-xs text-cyan-400 uppercase tracking-wider font-semibold">GHE Template</Label>
                                    <Input 
                                        className="bg-slate-900 border-slate-700 font-mono text-xs" 
                                        placeholder="org/repo-name"
                                        value={devTemplate}
                                        onChange={(e) => setDevTemplate(e.target.value)}
                                    />
                                    <p className="text-[10px] text-gray-500">Base repository from your Enterprise.</p>
                                </div>
                            </div>
                        </div>
                    )}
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
                            {/* Overview */}
                            {activeSection === 'overview' && (
                                <div className="space-y-6">
                                    <SectionHeader title="Solution Architecture" />
                                    {blueprint.diagrams?.map((diagram, idx) => (
                                        <Card key={idx} className="bg-white/5 border-white/10 p-6 overflow-hidden">
                                            <MermaidRenderer chart={diagram} />
                                        </Card>
                                    ))}
                                    {(!blueprint.diagrams || blueprint.diagrams.length === 0) && (
                                        <div className="p-8 text-center text-gray-500 border border-dashed border-white/10 rounded-xl">
                                            No diagrams available.
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Tables */}
                            {/* Tables */}
                            {activeSection === 'tables' && (
                                <div className="space-y-6">
                                    <SectionHeader title="Tables" onAdd={handlers.addTable} />
                                    {blueprint.tables.map((table, idx) => (
                                        <TableRenderer key={idx} table={table} onEdit={() => handleEdit('tables', table, idx)} />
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
                                            <EnumRenderer key={idx} en={en} />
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
                                <GenericSection title="Queries" objects={blueprint.queries} onAdd={handlers.addQuery} onEdit={(obj: any, idx: number) => handleEdit('queries', obj, idx)} icon={Database} />
                            )}

                            {/* Pages */}
                            {activeSection === 'pages' && (
                                <div className="space-y-6">
                                    <SectionHeader title="Pages" onAdd={handlers.addPage} />
                                    <div className="grid grid-cols-1 gap-6">
                                        {blueprint.pages.map((page, idx) => (
                                            <PageRenderer key={idx} page={page} onEdit={() => handleEdit('pages', page, idx)} />
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Report Layouts */}
                            {activeSection === 'reportLayouts' && (
                                <GenericSection title="Report Layouts" objects={blueprint.reportLayouts} onAdd={() => addObject('reportLayouts', { name: "NewLayout", type: "RDLC", description: "Layout" })} onEdit={(obj: any, idx: number) => handleEdit('reportLayouts', obj, idx)} icon={Layout} />
                            )}

                            {/* Control Add-ins */}
                            {activeSection === 'controlAddins' && (
                                <GenericSection title="Control Add-ins" objects={blueprint.controlAddins} onAdd={handlers.addControlAddin} onEdit={(obj: any, idx: number) => handleEdit('controlAddins', obj, idx)} icon={Code} />
                            )}

                            {/* Codeunits */}
                            {activeSection === 'codeunits' && (
                                <GenericSection title="Codeunits" objects={blueprint.codeunits} onAdd={handlers.addCodeunit} onEdit={(obj: any, idx: number) => handleEdit('codeunits', obj, idx)} icon={Settings} />
                            )}

                            {/* Reports */}
                            {activeSection === 'reports' && (
                                <GenericSection title="Reports" objects={blueprint.reports} onAdd={handlers.addReport} onEdit={(obj: any, idx: number) => handleEdit('reports', obj, idx)} icon={FileText} />
                            )}

                            {/* XMLPorts */}
                            {activeSection === 'xmlports' && (
                                <GenericSection title="XMLPorts" objects={blueprint.xmlPorts} onAdd={handlers.addXmlPort} onEdit={(obj: any, idx: number) => handleEdit('xmlPorts', obj, idx)} icon={Server} />
                            )}

                            {/* Interfaces */}
                            {activeSection === 'interfaces' && (
                                <GenericSection title="Interfaces" objects={blueprint.interfaces} onAdd={handlers.addInterface} onEdit={(obj: any, idx: number) => handleEdit('interfaces', obj, idx)} icon={Workflow} />
                            )}

                            {/* Extensions */}
                            {activeSection === 'tableExts' && (
                                <GenericSection title="Table Extensions" objects={blueprint.tableExtensions} onAdd={handlers.addTableExt} onEdit={(obj: any, idx: number) => handleEdit('tableExtensions', obj, idx)} icon={TableIcon} />
                            )}
                            {activeSection === 'pageExts' && (
                                <GenericSection title="Page Extensions" objects={blueprint.pageExtensions} onAdd={handlers.addPageExt} onEdit={(obj: any, idx: number) => handleEdit('pageExtensions', obj, idx)} icon={Layers} />
                            )}
                            {activeSection === 'reportExts' && (
                                <GenericSection title="Report Extensions" objects={blueprint.reportExtensions} onAdd={handlers.addReportExt} onEdit={(obj: any, idx: number) => handleEdit('reportExtensions', obj, idx)} icon={FileText} />
                            )}
                            {activeSection === 'enumExts' && (
                                <GenericSection title="Enum Extensions" objects={blueprint.enumExtensions} onAdd={handlers.addEnumExt} onEdit={(obj: any, idx: number) => handleEdit('enumExtensions', obj, idx)} icon={List} />
                            )}
                            {activeSection === 'permSetExts' && (
                                <GenericSection title="Permission Set Extensions" objects={blueprint.permissionSetExtensions} onAdd={handlers.addPermSetExt} onEdit={(obj: any, idx: number) => handleEdit('permissionSetExtensions', obj, idx)} icon={Shield} />
                            )}

                            {/* App Config */}
                            {activeSection === 'manifest' && (
                                <ManifestRenderer manifest={blueprint.appManifest} />
                            )}
                            {activeSection === 'permissions' && (
                                <GenericSection title="Permission Sets" objects={blueprint.permissions} onAdd={handlers.addPermSet} onEdit={(obj: any, idx: number) => handleEdit('permissions', obj, idx)} icon={Shield} />
                            )}
                            {activeSection === 'dependencies' && (
                                <GenericSection title="Dependencies" objects={blueprint.dependencies as any[]} onAdd={handlers.addDependency} onEdit={(obj: any, idx: number) => handleEdit('dependencies', obj, idx)} icon={Box} />
                            )}
                            {activeSection === 'resources' && (
                                <GenericSection title="Resources" objects={blueprint.resources} onAdd={() => addObject('resources', { name: "NewResource", type: "Media", description: "Resource file" })} onEdit={(obj: any, idx: number) => handleEdit('resources', obj, idx)} icon={ImageIcon} />
                            )}
                            {activeSection === 'translations' && (
                                <TranslationRenderer blueprint={blueprint} onUpdate={onUpdate} />
                            )}



                            {/* Generic Lists */}
                            {activeSection === 'queries' && <GenericSection title="Queries" objects={blueprint.queries} onAdd={handlers.addQuery} onEdit={(o: any, i: number) => handleEdit('queries', o, i)} icon={Database} />}

                            {activeSection === 'reportLayouts' && <GenericSection title="Report Layouts" objects={blueprint.reportLayouts} onEdit={(o: any, i: number) => handleEdit('reportLayouts', o, i)} icon={Layout} />}
                            {activeSection === 'controlAddins' && <GenericSection title="Control Add-ins" objects={blueprint.controlAddins} onAdd={handlers.addControlAddin} onEdit={(o: any, i: number) => handleEdit('controlAddins', o, i)} icon={Code} />}

                            {activeSection === 'codeunits' && <GenericSection title="Codeunits" objects={blueprint.codeunits} onAdd={handlers.addCodeunit} onEdit={(o: any, i: number) => handleEdit('codeunits', o, i)} icon={Settings} />}
                            {activeSection === 'reports' && <GenericSection title="Reports" objects={blueprint.reports} onAdd={handlers.addReport} onEdit={(o: any, i: number) => handleEdit('reports', o, i)} icon={FileText} />}
                            {activeSection === 'xmlports' && <GenericSection title="XMLports" objects={blueprint.xmlPorts} onAdd={handlers.addXmlPort} onEdit={(o: any, i: number) => handleEdit('xmlPorts', o, i)} icon={Server} />}
                            {activeSection === 'interfaces' && <GenericSection title="Interfaces" objects={blueprint.interfaces} onAdd={handlers.addInterface} onEdit={(o: any, i: number) => handleEdit('interfaces', o, i)} icon={Workflow} />}

                            {/* Extensions */}
                            {activeSection === 'tableExts' && <GenericSection title="Table Extensions" objects={blueprint.tableExtensions} onAdd={handlers.addTableExt} onEdit={(o: any, i: number) => handleEdit('tableExtensions', o, i)} icon={TableIcon} />}
                            {activeSection === 'pageExts' && <GenericSection title="Page Extensions" objects={blueprint.pageExtensions} onAdd={handlers.addPageExt} onEdit={(o: any, i: number) => handleEdit('pageExtensions', o, i)} icon={Layers} />}
                            {activeSection === 'reportExts' && <GenericSection title="Report Extensions" objects={blueprint.reportExtensions} onAdd={handlers.addReportExt} onEdit={(o: any, i: number) => handleEdit('reportExtensions', o, i)} icon={FileText} />}
                            {activeSection === 'enumExts' && <GenericSection title="Enum Extensions" objects={blueprint.enumExtensions} onAdd={handlers.addEnumExt} onEdit={(o: any, i: number) => handleEdit('enumExtensions', o, i)} icon={List} />}
                            {activeSection === 'permSetExts' && <GenericSection title="Permission Set Extensions" objects={blueprint.permissionSetExtensions} onAdd={handlers.addPermSetExt} onEdit={(o: any, i: number) => handleEdit('permissionSetExtensions', o, i)} icon={Shield} />}

                            {/* Config */}
                            {activeSection === 'manifest' && <ManifestRenderer manifest={blueprint.appManifest} />}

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

// --- Sub-components ---

function SectionHeader({ title, onAdd }: { title: string, onAdd?: () => void }) {
    return (
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <h3 className="text-xl font-semibold text-white">{title}</h3>
            {onAdd && (
                <Button onClick={onAdd} size="sm" className="bg-cyan-600 hover:bg-cyan-700 text-white gap-2 shadow-lg shadow-cyan-900/20">
                    <Plus className="h-4 w-4" /> Add
                </Button>
            )}
        </div>
    );
}

function GenericSection({ title, objects, onAdd, onEdit, icon: Icon }: any) {
    return (
        <div className="space-y-6">
            <SectionHeader title={title} onAdd={onAdd} />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(objects || []).map((obj: any, i: number) => (
                    <Card key={i} className="bg-slate-950/30 border-white/10 p-4 flex items-center justify-between gap-4 hover:border-white/20 transition-all group">
                        <div className="flex items-center gap-4">
                            <div className="p-2.5 rounded-lg bg-slate-900 border border-white/5">
                                <Icon className="h-5 w-5 text-gray-400" />
                            </div>
                            <div>
                                <p className="font-semibold text-white">{obj.name}</p>
                                <div className="flex flex-col text-sm">
                                    {obj.description && <span className="text-gray-500">{obj.description}</span>}
                                    {obj.publisher && <span className="text-gray-500">By {obj.publisher} (v{obj.version})</span>}
                                    {obj.extends && <span className="text-gray-500">Extends: <span className="text-cyan-400">{obj.extends}</span></span>}
                                </div>
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            {obj.id && <Badge variant="secondary" className="bg-slate-800 text-gray-400 font-mono text-xs">{obj.id}</Badge>}
                            {onEdit && (
                                <Button size="icon" variant="ghost" className="h-8 w-8 text-gray-500 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => onEdit(obj, i)}>
                                    <Edit2 className="h-4 w-4" />
                                </Button>
                            )}
                        </div>
                    </Card>
                ))}
                {(!objects || objects.length === 0) && (
                    <div className="col-span-full py-12 text-center text-gray-600 border-2 border-dashed border-white/5 rounded-xl flex flex-col items-center justify-center gap-2">
                        <div className="p-3 bg-white/5 rounded-full mb-2">
                            <Icon className="h-6 w-6 text-gray-500" />
                        </div>
                        <p>No {title.toLowerCase()} defined.</p>
                    </div>
                )}
            </div>
        </div>
    );
}

function TableRenderer({ table, onEdit }: { table: ProposalTable, onEdit?: () => void }) {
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
                                                    {Object.values(row).map((val: any, j) => (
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

function PageRenderer({ page, onEdit }: { page: ProposalPage, onEdit?: () => void }) {
    return (
        <Card className="bg-slate-950/30 border-white/10 hover:border-emerald-500/30 transition-colors group">
            <CardContent className="p-6 flex items-center justify-between">
                <div className="flex item-center gap-4">
                    <div className="p-3 rounded-xl bg-emerald-500/10">
                        <Layers className="h-6 w-6 text-emerald-400" />
                    </div>
                    <div>
                        <p className="font-semibold text-white text-lg">{page.name}</p>
                        <p className="text-sm text-gray-400">Source: <span className="text-indigo-300">{page.sourceTable}</span></p>
                        {page.layout && <p className="text-xs text-gray-500 mt-1">{page.layout.length} controls defined</p>}
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 font-medium text-sm px-3 py-1">{page.type}</Badge>
                    {onEdit && (
                        <Button size="icon" variant="ghost" className="h-8 w-8 text-gray-500 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity" onClick={onEdit}>
                            <Edit2 className="h-4 w-4" />
                        </Button>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}

function EnumRenderer({ en }: { en: ProposalEnum }) {
    return (
        <Card className="bg-slate-950/30 border-white/10">
            <CardHeader className="py-4 border-b border-white/5">
                <div className="flex items-center gap-3">
                    <List className="h-5 w-5 text-amber-400" />
                    <CardTitle className="text-base text-white">{en.name}</CardTitle>
                </div>
            </CardHeader>
            <CardContent className="p-4">
                <div className="flex flex-wrap gap-2">
                    {en.values.map(val => (
                        <Badge key={val} variant="outline" className="border-white/10 text-gray-300 text-xs px-2 py-1 bg-black/20">{val}</Badge>
                    ))}
                </div>
            </CardContent>
        </Card>
    );
}

function ManifestRenderer({ manifest }: { manifest?: ProposalManifest }) {
    if (!manifest) return (
        <div className="p-8 text-center text-gray-500 border border-dashed border-white/10 rounded-xl">
            No app.json manifest defined yet.
        </div>
    );

    return (
        <div className="space-y-6">
            <SectionHeader title="App Configuration" />
            <Card className="bg-slate-950/30 border-white/10 p-6">
                <div className="grid grid-cols-2 gap-y-6 gap-x-12">
                    <div>
                        <span className="text-xs text-gray-500 uppercase tracking-wider block mb-1">App Name</span>
                        <span className="text-lg font-semibold text-white">{manifest.name}</span>
                    </div>
                    <div>
                        <span className="text-xs text-gray-500 uppercase tracking-wider block mb-1">Publisher</span>
                        <span className="text-base text-cyan-400">{manifest.publisher}</span>
                    </div>
                    <div>
                        <span className="text-xs text-gray-500 uppercase tracking-wider block mb-1">Version</span>
                        <span className="text-base font-mono text-amber-300">{manifest.version}</span>
                    </div>
                    <div>
                        <span className="text-xs text-gray-500 uppercase tracking-wider block mb-1">ID</span>
                        <span className="text-xs font-mono text-gray-400">{manifest.id}</span>
                    </div>

                    {manifest.description && (
                        <div className="col-span-2 mt-4 pt-4 border-t border-white/5">
                            <span className="text-xs text-gray-500 uppercase tracking-wider block mb-1">Description</span>
                            <p className="text-gray-300 text-sm leading-relaxed">{manifest.description}</p>
                        </div>
                    )}
                </div>
            </Card>
        </div>
    )
}

function MermaidRenderer({ chart }: { chart: string }) {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        // Load Mermaid via CDN if not present
        if (!window.mermaid) {
            const script = document.createElement('script');
            script.src = "https://cdn.jsdelivr.net/npm/mermaid/dist/mermaid.min.js";
            script.onload = () => {
                window.mermaid.initialize({ startOnLoad: true, theme: 'dark' });
                renderChart();
            };
            document.body.appendChild(script);
        } else {
            renderChart();
        }

        async function renderChart() {
            if (ref.current && window.mermaid) {
                try {
                    const id = `mermaid-${Math.random().toString(36).substr(2, 9)}`;
                    const { svg } = await window.mermaid.render(id, chart);
                    if (ref.current) ref.current.innerHTML = svg;
                } catch (error) {
                    console.error("Mermaid render error:", error);
                    if (ref.current) ref.current.innerHTML = `<pre class="text-red-400 text-xs p-2 overflow-auto">${error}</pre><pre class="text-gray-500 text-xs p-2 mt-2 overflow-auto">${chart}</pre>`;
                }
            }
        }
    }, [chart]);

    return <div ref={ref} className="w-full flex justify-center py-4" />;
}

declare global {
    interface Window {
        mermaid: any;
    }
    interface Window {
        mermaid: any;
    }
}

function ObjectEditDialog({ open, onOpenChange, object, type, onSave }: any) {
    const [data, setData] = useState(object);

    useEffect(() => {
        setData(object);
    }, [object]);

    const handleChange = (field: string, value: any) => {
        setData((prev: any) => ({ ...prev, [field]: value }));
    };

    // Table Fields Handling
    const updateField = (idx: number, field: string, value: any) => {
        const newFields = [...(data.fields || [])];
        newFields[idx] = { ...newFields[idx], [field]: value };
        setData({ ...data, fields: newFields });
    };

    const addField = () => {
        setData({ ...data, fields: [...(data.fields || []), { name: "NewField", type: "Text[50]", caption: "New Field", description: "" }] });
    };

    const removeField = (idx: number) => {
        const newFields = [...(data.fields || [])];
        newFields.splice(idx, 1);
        setData({ ...data, fields: newFields });
    };

    // Page Layout Handling
    const updateControl = (idx: number, field: string, value: any) => {
        const newLayout = [...(data.layout || [])];
        newLayout[idx] = { ...newLayout[idx], [field]: value };
        setData({ ...data, layout: newLayout });
    };

    const addControl = () => {
        setData({ ...data, layout: [...(data.layout || []), { name: "Control1", type: "Field", sourceExpression: "Name", caption: "Name" }] });
    };

    const removeControl = (idx: number) => {
        const newLayout = [...(data.layout || [])];
        newLayout.splice(idx, 1);
        setData({ ...data, layout: newLayout });
    };

    // Page Layout Handling (Simplified for now - flattened list or just fields)
    // For now we treat 'layout' as 'fields' if it exists, or handle pages specifically

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="bg-slate-900 border-white/10 text-white max-w-4xl max-h-[85vh] overflow-hidden flex flex-col">
                <DialogHeader>
                    <DialogTitle>Edit {type}</DialogTitle>
                    <DialogDescription>Make changes to the object properties.</DialogDescription>
                </DialogHeader>

                <ScrollArea className="flex-1 pr-4 -mr-4">
                    <div className="grid gap-4 py-4">
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label>ID</Label>
                                <Input value={data.id || ''} onChange={(e) => handleChange('id', parseInt(e.target.value) || 0)} className="bg-slate-950 border-white/10" />
                            </div>
                            <div className="space-y-2">
                                <Label>Name</Label>
                                <Input value={data.name || ''} onChange={(e) => handleChange('name', e.target.value)} className="bg-slate-950 border-white/10" />
                            </div>
                        </div>

                        {/* Table Specifics */}
                        {type === 'tables' && (
                            <div className="space-y-4 mt-4">
                                <div className="flex items-center justify-between">
                                    <Label>Fields</Label>
                                    <Button size="sm" variant="outline" onClick={addField}><Plus className="h-4 w-4 mr-2" /> Add Field</Button>
                                </div>
                                <div className="border border-white/10 rounded-lg">
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="border-white/10 hover:bg-transparent">
                                                <TableHead>Name</TableHead>
                                                <TableHead>Type</TableHead>
                                                <TableHead>Caption</TableHead>
                                                <TableHead className="w-[50px]"></TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {data.fields?.map((field: any, i: number) => (
                                                <TableRow key={i} className="border-white/10 hover:bg-white/5">
                                                    <TableCell><Input value={field.name} onChange={(e) => updateField(i, 'name', e.target.value)} className="h-8 bg-slate-950/50" /></TableCell>
                                                    <TableCell><Input value={field.type} onChange={(e) => updateField(i, 'type', e.target.value)} className="h-8 bg-slate-950/50" /></TableCell>
                                                    <TableCell><Input value={field.caption} onChange={(e) => updateField(i, 'caption', e.target.value)} className="h-8 bg-slate-950/50" /></TableCell>
                                                    <TableCell>
                                                        <Button size="icon" variant="ghost" className="h-8 w-8 text-red-400 hover:text-red-300" onClick={() => removeField(i)}>
                                                            <Trash2 className="h-4 w-4" />
                                                        </Button>
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                            </div>
                        )}

                        {/* Page Specifics */}
                        {type === 'pages' && (
                            <div className="space-y-4">
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label>Source Table</Label>
                                        <Input value={data.sourceTable || ''} onChange={(e) => handleChange('sourceTable', e.target.value)} className="bg-slate-950 border-white/10" />
                                    </div>
                                    <div className="space-y-2">
                                        <Label>Page Type</Label>
                                        <Select value={data.type} onValueChange={(val) => handleChange('type', val)}>
                                            <SelectTrigger className="bg-slate-950 border-white/10">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Card">Card</SelectItem>
                                                <SelectItem value="List">List</SelectItem>
                                                <SelectItem value="ListPart">ListPart</SelectItem>
                                                <SelectItem value="FactBox">FactBox</SelectItem>
                                                <SelectItem value="RoleCenter">RoleCenter</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                <div className="space-y-4 mt-4">
                                    <div className="flex items-center justify-between">
                                        <Label>Layout (Controls)</Label>
                                        <Button size="sm" variant="outline" onClick={addControl}><Plus className="h-4 w-4 mr-2" /> Add Control</Button>
                                    </div>
                                    <div className="border border-white/10 rounded-lg overflow-hidden">
                                        <Table>
                                            <TableHeader>
                                                <TableRow className="border-white/10 hover:bg-transparent bg-white/5">
                                                    <TableHead className="w-[100px]">Type</TableHead>
                                                    <TableHead>Control Name</TableHead>
                                                    <TableHead>Source Expression</TableHead>
                                                    <TableHead>Caption</TableHead>
                                                    <TableHead className="w-[50px]"></TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {data.layout?.map((ctx: any, i: number) => (
                                                    <TableRow key={i} className="border-white/5 hover:bg-white/5">
                                                        <TableCell>
                                                            <select
                                                                className="h-8 w-full bg-slate-950/50 border border-white/10 rounded-md text-xs px-2"
                                                                value={ctx.type}
                                                                onChange={(e) => updateControl(i, 'type', e.target.value)}
                                                            >
                                                                <option value="Field">Field</option>
                                                                <option value="Group">Group</option>
                                                                <option value="Part">Part</option>
                                                            </select>
                                                        </TableCell>
                                                        <TableCell><Input value={ctx.name} onChange={(e) => updateControl(i, 'name', e.target.value)} className="h-8 bg-slate-950/50" /></TableCell>
                                                        <TableCell><Input value={ctx.sourceExpression} onChange={(e) => updateControl(i, 'sourceExpression', e.target.value)} className="h-8 bg-slate-950/50" /></TableCell>
                                                        <TableCell><Input value={ctx.caption} onChange={(e) => updateControl(i, 'caption', e.target.value)} className="h-8 bg-slate-950/50" /></TableCell>
                                                        <TableCell>
                                                            <Button size="icon" variant="ghost" className="h-8 w-8 text-red-400 hover:text-red-300" onClick={() => removeControl(i)}>
                                                                <Trash2 className="h-4 w-4" />
                                                            </Button>
                                                        </TableCell>
                                                    </TableRow>
                                                ))}
                                                {(!data.layout || data.layout.length === 0) && (
                                                    <TableRow>
                                                        <TableCell colSpan={5} className="text-center text-gray-500 py-4">
                                                            No controls defined.
                                                        </TableCell>
                                                    </TableRow>
                                                )}
                                            </TableBody>
                                        </Table>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Generic Description */}
                        <div className="space-y-2">
                            <Label>Description</Label>
                            <Input value={data.description || ''} onChange={(e) => handleChange('description', e.target.value)} className="bg-slate-950 border-white/10" />
                        </div>
                    </div>
                </ScrollArea>

                <DialogFooter className="border-t border-white/10 pt-4 mt-4">
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                    <Button onClick={() => onSave(data)} className="bg-cyan-600 hover:bg-cyan-700 text-white">Save Changes</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function TranslationRenderer({ blueprint, onUpdate }: { blueprint: ProposalBlueprint, onUpdate?: (bp: ProposalBlueprint) => void }) {
    const [selectedLangIndex, setSelectedLangIndex] = useState(0);

    const languages = blueprint.translations || [];
    const currentLang = languages[selectedLangIndex];

    // Helper to gather translatables
    const translatables = useMemo(() => {
        const items: { object: string, type: string, key: string, source: string }[] = [];
        
        // Tables
        blueprint.tables?.forEach(t => {
            items.push({ object: t.name, type: 'Table', key: `${t.name}-Caption`, source: t.name });
            t.fields?.forEach(f => {
                if (f.caption) items.push({ object: t.name, type: 'Field', key: `${t.name}-${f.name}-Caption`, source: f.caption });
            });
        });

        // Pages
        blueprint.pages?.forEach(p => {
            items.push({ object: p.name, type: 'Page', key: `${p.name}-Caption`, source: p.name });
            // If pages had Detailed Controls in the blueprint we would list them here
        });

        // Table Exts
        blueprint.tableExtensions?.forEach(te => {
            items.push({ object: te.name, type: 'TableExt', key: `${te.name}-Caption`, source: te.name });
        });

        return items;
    }, [blueprint]);

    const handleAddLanguage = () => {
        if (!onUpdate) return;
        const newLang = { name: "New Language", type: "XLIFF", description: "Target Language", entries: {} };
        onUpdate({ ...blueprint, translations: [...(blueprint.translations || []), newLang] });
        setSelectedLangIndex((blueprint.translations?.length || 0));
    };

    const handleTranslationChange = (key: string, value: string) => {
        if (!onUpdate || !currentLang) return;
        const newEntries = { ...(currentLang.entries || {}), [key]: value };
        const newLang = { ...currentLang, entries: newEntries };
        const newTranslations = [...languages];
        newTranslations[selectedLangIndex] = newLang;
        onUpdate({ ...blueprint, translations: newTranslations });
    };

    if (languages.length === 0) {
        return (
            <div className="space-y-6">
                 <SectionHeader title="Translations" onAdd={handleAddLanguage} />
                 <div className="p-12 text-center border border-dashed border-white/10 rounded-xl">
                    <Globe className="h-12 w-12 text-gray-600 mx-auto mb-4" />
                    <p className="text-gray-400 mb-4">No translation files defined.</p>
                    <Button onClick={handleAddLanguage} variant="outline" className="border-cyan-500/30 text-cyan-400">Add Language</Button>
                 </div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <SectionHeader title="Translations" />
                <div className="flex items-center gap-4">
                     <Select value={String(selectedLangIndex)} onValueChange={(v) => setSelectedLangIndex(parseInt(v))}>
                        <SelectTrigger className="w-[200px] bg-slate-950 border-white/10">
                            <SelectValue placeholder="Select Language" />
                        </SelectTrigger>
                        <SelectContent>
                            {languages.map((l, i) => (
                                <SelectItem key={i} value={String(i)}>{l.name} ({l.type})</SelectItem>
                            ))}
                        </SelectContent>
                     </Select>
                     <Button onClick={handleAddLanguage} size="sm" variant="secondary"><Plus className="h-4 w-4 mr-2"/> Add</Button>
                </div>
            </div>

            <Card className="bg-slate-950/30 border-white/10 overflow-hidden">
                <ScrollArea className="h-[600px]">
                    <Table>
                        <TableHeader>
                            <TableRow className="border-white/10 hover:bg-transparent bg-slate-900/50 sticky top-0">
                                <TableHead className="w-[150px]">Object</TableHead>
                                <TableHead className="w-[100px]">Type</TableHead>
                                <TableHead className="w-[300px]">Source (Caption)</TableHead>
                                <TableHead>Target Translation</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {translatables.map((item, idx) => (
                                <TableRow key={idx} className="border-white/5 hover:bg-white/5">
                                    <TableCell className="font-medium text-gray-300">{item.object}</TableCell>
                                    <TableCell className="text-xs text-gray-500">{item.type}</TableCell>
                                    <TableCell className="text-gray-400">{item.source}</TableCell>
                                    <TableCell>
                                        <Input 
                                            value={currentLang.entries?.[item.key] || ''} 
                                            onChange={(e) => handleTranslationChange(item.key, e.target.value)}
                                            placeholder="..."
                                            className="bg-black/20 border-white/10 h-8 text-sm focus-visible:ring-cyan-500/50"
                                        />
                                    </TableCell>
                                </TableRow>
                            ))}
                            {translatables.length === 0 && (
                                <TableRow>
                                    <TableCell colSpan={4} className="text-center py-8 text-gray-500">No translatable items found.</TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </ScrollArea>
            </Card>
        </div>
    );
}
