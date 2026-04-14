import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Button } from "@/shared/components/ui/button";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { Plus, Trash2 } from "lucide-react";

interface ObjectEditDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    object: Record<string, any>;
    type: string;
    onSave: (data: Record<string, any>) => void;
}

export function ObjectEditDialog({ open, onOpenChange, object, type, onSave }: ObjectEditDialogProps) {
    const [data, setData] = useState(object);

    useEffect(() => {
        setData(object);
    }, [object]);

    const handleChange = (field: string, value: string | number) => {
        setData((prev: Record<string, any>) => ({ ...prev, [field]: value }));
    };

    // Table Fields Handling
    const updateField = (idx: number, field: string, value: string) => {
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
    const updateControl = (idx: number, field: string, value: string) => {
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
                                            {data.fields?.map((field: Record<string, string>, i: number) => (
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
                                                {data.layout?.map((ctx: Record<string, string>, i: number) => (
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
