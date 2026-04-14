import { Card } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Edit2 } from "lucide-react";
import { SectionHeader } from "./section-header";
import type { LucideIcon } from "lucide-react";
import type { ProposalObject } from "@/features/al-app-factory/types/blueprint";

interface GenericSectionProps {
    title: string;
    objects: ProposalObject[] | undefined;
    onAdd?: () => void;
    onEdit?: (obj: ProposalObject, index: number) => void;
    icon: LucideIcon;
}

export function GenericSection({ title, objects, onAdd, onEdit, icon: Icon }: GenericSectionProps) {
    return (
        <div className="space-y-6">
            <SectionHeader title={title} onAdd={onAdd} />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(objects || []).map((obj, i) => (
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
