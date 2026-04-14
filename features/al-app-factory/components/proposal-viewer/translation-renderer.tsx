import { useState, useMemo } from "react";
import { Card } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { Globe, Plus } from "lucide-react";
import { SectionHeader } from "./section-header";
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

interface TranslationRendererProps {
    blueprint: ProposalBlueprint;
    onUpdate?: (bp: ProposalBlueprint) => void;
}

export function TranslationRenderer({ blueprint, onUpdate }: TranslationRendererProps) {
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
