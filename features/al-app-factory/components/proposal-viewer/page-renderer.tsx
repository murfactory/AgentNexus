import { Card, CardContent } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Edit2, Layers } from "lucide-react";
import type { ProposalPage } from "@/features/al-app-factory/types/blueprint";

interface PageRendererProps {
    page: ProposalPage;
    onEdit?: () => void;
}

export function PageRenderer({ page, onEdit }: PageRendererProps) {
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
