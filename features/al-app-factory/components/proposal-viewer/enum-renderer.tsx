import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { List } from "lucide-react";
import type { ProposalEnum, ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";
import type { ValidationResult } from "@/features/al-app-factory/lib/validate-blueprint";
import { diffStatus } from "./index";

interface EnumRendererProps {
    en: ProposalEnum;
    /** Optional: aggregated validation result for inline marker dots */
    validation?: ValidationResult;
    /** Optional: original state (for extend-mode diff markers). */
    baseBlueprint?: ProposalBlueprint;
}

export function EnumRenderer({ en, validation, baseBlueprint }: EnumRendererProps) {
    const issues = validation
        ? [...validation.blockers, ...validation.warnings].filter(i => i.objectName === en.name)
        : [];
    const hasBlocker = issues.some(i => i.severity === "blocker");

    return (
        <Card className="bg-slate-950/30 border-white/10">
            <CardHeader className="py-4 border-b border-white/5">
                <div className="flex items-center gap-3">
                    <List className="h-5 w-5 text-amber-400" />
                    <CardTitle className="text-base text-white">{en.name}</CardTitle>
                    {issues.length > 0 && (
                        <span
                            className={`inline-block w-2 h-2 rounded-full ${hasBlocker ? "bg-red-500" : "bg-yellow-500"}`}
                            title={issues.map(i => i.message).join("\n")}
                        />
                    )}
                    {(() => {
                        if (!baseBlueprint) return null;
                        const status = diffStatus(baseBlueprint.enums, en);
                        if (status === "new") {
                            return <span className="text-xs px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">neu</span>;
                        }
                        if (status === "changed") {
                            return <span className="text-xs px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">geändert</span>;
                        }
                        return null;
                    })()}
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
