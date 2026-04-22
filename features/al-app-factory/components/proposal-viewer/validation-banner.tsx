"use client";
import { AlertTriangle, AlertOctagon, Wand2 } from "lucide-react";
import type { ValidationResult, ValidationIssue } from "@/features/al-app-factory/lib/validate-blueprint";
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

interface Props {
    result: ValidationResult;
    blueprint: ProposalBlueprint;
    onApplyFix: (newBlueprint: ProposalBlueprint) => void;
}

export function ValidationBanner({ result, blueprint, onApplyFix }: Props) {
    if (result.blockers.length === 0 && result.warnings.length === 0) return null;

    const autoFixable = [...result.blockers, ...result.warnings].filter(i => i.autoFix);

    function applyAll() {
        let next = blueprint;
        for (const issue of autoFixable) {
            if (issue.autoFix) next = issue.autoFix.apply(next);
        }
        onApplyFix(next);
    }

    return (
        <div className="space-y-2 mb-3">
            {autoFixable.length >= 2 && (
                <button
                    onClick={applyAll}
                    className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded border border-amber-500/40 text-amber-200 hover:bg-amber-500/20 transition"
                >
                    <Wand2 className="w-3.5 h-3.5" /> Alle ({autoFixable.length}) automatisch korrigieren
                </button>
            )}
            {result.blockers.length > 0 && (
                <div className="bg-red-950/40 border border-red-800/60 rounded-md p-3">
                    <div className="flex items-start gap-2">
                        <AlertOctagon className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
                        <div className="flex-1">
                            <div className="text-sm font-medium text-red-200">
                                {result.blockers.length} {result.blockers.length === 1 ? "Problem muss" : "Probleme müssen"} behoben werden, bevor die App gebaut werden kann:
                            </div>
                            <ul className="mt-1.5 space-y-0.5">
                                {result.blockers.map((b, i) => <IssueLine key={i} issue={b} blueprint={blueprint} onApplyFix={onApplyFix} />)}
                            </ul>
                        </div>
                    </div>
                </div>
            )}
            {result.warnings.length > 0 && (
                <div className="bg-yellow-950/30 border border-yellow-800/50 rounded-md p-3">
                    <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-yellow-400 mt-0.5 shrink-0" />
                        <div className="flex-1">
                            <div className="text-sm font-medium text-yellow-200">
                                {result.warnings.length} {result.warnings.length === 1 ? "Hinweis" : "Hinweise"}:
                            </div>
                            <ul className="mt-1.5 space-y-0.5">
                                {result.warnings.map((w, i) => <IssueLine key={i} issue={w} blueprint={blueprint} onApplyFix={onApplyFix} />)}
                            </ul>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

function IssueLine({ issue, blueprint, onApplyFix }: { issue: ValidationIssue; blueprint: ProposalBlueprint; onApplyFix: (bp: ProposalBlueprint) => void }) {
    return (
        <li className="text-sm text-white/80 flex items-start gap-2">
            <span className="text-white/40">•</span>
            <span className="flex-1">{issue.message}</span>
            {issue.autoFix && (
                <button
                    onClick={() => onApplyFix(issue.autoFix!.apply(blueprint))}
                    className="flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300"
                >
                    <Wand2 className="w-3 h-3" /> {issue.autoFix.label}
                </button>
            )}
        </li>
    );
}
