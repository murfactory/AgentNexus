import { Card, CardContent } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Edit2, Layers } from "lucide-react";
import type { ProposalPage, ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";
import type { ValidationResult } from "@/features/al-app-factory/lib/validate-blueprint";
import { PageLayoutEditor } from "./page-layout-editor";
import { PageActionEditor } from "./page-action-editor";
import { diffStatus } from "./index";

interface PageRendererProps {
    page: ProposalPage;
    onEdit?: () => void;
    blueprint?: ProposalBlueprint;
    onPageChange?: (page: ProposalPage) => void;
    /** Optional: aggregated validation result for inline marker dots */
    validation?: ValidationResult;
    /** Optional: original state (for extend-mode diff markers). */
    baseBlueprint?: ProposalBlueprint;
}

export function PageRenderer({ page, onEdit, blueprint, onPageChange, validation, baseBlueprint }: PageRendererProps) {
    const showEditor = !!blueprint && !!onPageChange;

    const issues = validation
        ? [...validation.blockers, ...validation.warnings].filter(i => i.objectName === page.name)
        : [];
    const hasBlocker = issues.some(i => i.severity === "blocker");

    return (
        <Card className="bg-slate-950/30 border-white/10 hover:border-emerald-500/30 transition-colors group">
            <CardContent className="p-6 space-y-4">
                <div className="flex items-center justify-between">
                    <div className="flex item-center gap-4">
                        <div className="p-3 rounded-xl bg-emerald-500/10">
                            <Layers className="h-6 w-6 text-emerald-400" />
                        </div>
                        <div>
                            <p className="font-semibold text-white text-lg flex items-center gap-2">
                                {page.name}
                                {issues.length > 0 && (
                                    <span
                                        className={`inline-block w-2 h-2 rounded-full ${hasBlocker ? "bg-red-500" : "bg-yellow-500"}`}
                                        title={issues.map(i => i.message).join("\n")}
                                    />
                                )}
                                {(() => {
                                    if (!baseBlueprint) return null;
                                    const status = diffStatus(baseBlueprint.pages, page);
                                    if (status === "new") {
                                        return <span className="text-xs px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">neu</span>;
                                    }
                                    if (status === "changed") {
                                        return <span className="text-xs px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">geändert</span>;
                                    }
                                    return null;
                                })()}
                            </p>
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
                </div>
                {showEditor && blueprint && onPageChange && (
                    <div className="border-t border-white/5 pt-4">
                        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Layout</p>
                        <PageLayoutEditor
                            sourceTable={page.sourceTable}
                            blueprint={blueprint}
                            groups={page.layoutGroups || []}
                            onChange={groups => onPageChange({ ...page, layoutGroups: groups })}
                        />
                    </div>
                )}
                {showEditor && onPageChange && (
                    <div className="border-t border-white/5 pt-4">
                        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Actions</p>
                        <PageActionEditor
                            actions={page.actions || []}
                            onChange={(actions) => onPageChange({ ...page, actions })}
                        />
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
