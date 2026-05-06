'use client';

import React, { useMemo } from 'react';

// =============================================
// Skill-Learning Diff (M4-1)
// =============================================
// Side-by-side line-level diff between the currently active prompt-snippet
// (left) and the proposed new snippet (right). The diff is intentionally
// minimal — a longest-common-subsequence (LCS) walk over line-arrays —
// because the prompt-snippets we operate on are short markdown-ish blocks
// and a heavy diff library would be overkill.
//
// Color coding:
//   - removed lines  → red background (left side only)
//   - added lines    → green background (right side only)
//   - context lines  → neutral (both sides aligned)
// =============================================

interface SkillLearningDiffProps {
    /** Current active prompt-snippet (the "old" side). May be empty. */
    oldSnippet: string;
    /** Proposed new prompt-snippet (the "new" side). */
    newSnippet: string;
}

type DiffOp =
    | { type: 'context'; oldLine: string; newLine: string }
    | { type: 'remove'; oldLine: string }
    | { type: 'add'; newLine: string };

function computeDiff(oldText: string, newText: string): DiffOp[] {
    const oldLines = oldText.split('\n');
    const newLines = newText.split('\n');

    // LCS dynamic-programming table
    const m = oldLines.length;
    const n = newLines.length;
    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i--) {
        for (let j = n - 1; j >= 0; j--) {
            if (oldLines[i] === newLines[j]) {
                dp[i][j] = dp[i + 1][j + 1] + 1;
            } else {
                dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
            }
        }
    }

    // Backtrack
    const ops: DiffOp[] = [];
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
        if (oldLines[i] === newLines[j]) {
            ops.push({ type: 'context', oldLine: oldLines[i], newLine: newLines[j] });
            i++;
            j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
            ops.push({ type: 'remove', oldLine: oldLines[i] });
            i++;
        } else {
            ops.push({ type: 'add', newLine: newLines[j] });
            j++;
        }
    }
    while (i < m) ops.push({ type: 'remove', oldLine: oldLines[i++] });
    while (j < n) ops.push({ type: 'add', newLine: newLines[j++] });
    return ops;
}

export function SkillLearningDiff({ oldSnippet, newSnippet }: SkillLearningDiffProps) {
    const ops = useMemo(() => computeDiff(oldSnippet, newSnippet), [oldSnippet, newSnippet]);

    return (
        <div className="grid grid-cols-2 gap-3 text-xs font-mono">
            {/* Left column header */}
            <div className="text-[10px] uppercase tracking-wider text-slate-500 px-2 pb-1">
                Aktuell
            </div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500 px-2 pb-1">
                Vorschlag
            </div>

            {/* Diff body — render two columns side by side, op by op */}
            <div className="col-span-2 grid grid-cols-2 gap-3">
                <div className="bg-[#0B1120] border border-[#2d3136] rounded-lg overflow-hidden">
                    <DiffColumn ops={ops} side="old" />
                </div>
                <div className="bg-[#0B1120] border border-[#2d3136] rounded-lg overflow-hidden">
                    <DiffColumn ops={ops} side="new" />
                </div>
            </div>
        </div>
    );
}

interface DiffColumnProps {
    ops: DiffOp[];
    side: 'old' | 'new';
}

function DiffColumn({ ops, side }: DiffColumnProps) {
    return (
        <div className="divide-y divide-[#2d3136]/40">
            {ops.map((op, idx) => {
                if (op.type === 'context') {
                    return (
                        <div key={idx} className="px-3 py-1 text-slate-300 whitespace-pre-wrap break-words">
                            {(side === 'old' ? op.oldLine : op.newLine) || ' '}
                        </div>
                    );
                }
                if (op.type === 'remove') {
                    return (
                        <div
                            key={idx}
                            className={`px-3 py-1 whitespace-pre-wrap break-words ${
                                side === 'old'
                                    ? 'bg-red-500/10 text-red-200 border-l-2 border-red-500/40'
                                    : 'bg-slate-800/30 text-slate-700'
                            }`}
                        >
                            {side === 'old' ? (op.oldLine || ' ') : ' '}
                        </div>
                    );
                }
                // add
                return (
                    <div
                        key={idx}
                        className={`px-3 py-1 whitespace-pre-wrap break-words ${
                            side === 'new'
                                ? 'bg-emerald-500/10 text-emerald-200 border-l-2 border-emerald-500/40'
                                : 'bg-slate-800/30 text-slate-700'
                        }`}
                    >
                        {side === 'new' ? (op.newLine || ' ') : ' '}
                    </div>
                );
            })}
        </div>
    );
}
