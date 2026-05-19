"use client";
import { FileText, FolderGit2, Building2, X } from "lucide-react";
import type { ChatSourceView } from "../lib/chat-store";

export function SourceChip({ source, onRemove }: { source: ChatSourceView; onRemove?: () => void }) {
    const Icon = source.source_type === "customer" ? Building2 : source.source_type === "repo" ? FolderGit2 : FileText;
    return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2d3136] bg-[#1a1d21] px-2.5 py-1 text-xs text-gray-200">
            <Icon className="w-3.5 h-3.5 text-blue-400" />
            <span className="max-w-[200px] truncate" title={source.label}>{source.label}</span>
            {onRemove && (
                <button onClick={onRemove} className="text-gray-500 hover:text-gray-200" aria-label="Remove source">
                    <X className="w-3 h-3" />
                </button>
            )}
        </span>
    );
}
