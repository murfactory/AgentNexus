import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { List } from "lucide-react";
import type { ProposalEnum } from "@/features/al-app-factory/types/blueprint";

interface EnumRendererProps {
    en: ProposalEnum;
}

export function EnumRenderer({ en }: EnumRendererProps) {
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
