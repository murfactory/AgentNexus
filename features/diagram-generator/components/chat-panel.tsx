"use client";

import { useEffect, useRef, useState } from "react";
import { Send, Loader2, Settings, CheckCircle2 } from "lucide-react";
import { AVAILABLE_MODELS } from "@/shared/config/models";
import { useDiagramStore } from "../lib/store";
import type { DiagramMessage } from "../lib/types";

const DIAGRAM_TYPE_HINTS = ["(auto)", "flowchart", "sequenceDiagram", "classDiagram", "stateDiagram", "erDiagram", "gantt", "pie", "journey", "mindmap"];

function stripMermaidBlock(content: string): { before: string; hasBlock: boolean; after: string } {
    const m = content.match(/^mermaid/);
    if (!m) return { before: content, hasBlock: false, after: "" };
    const idx = content.indexOf(m[0]);
    return {
        before: content.slice(0, idx).trim(),
        hasBlock: true,
        after: content.slice(idx + m[0].length).trim(),
    };
}

function MessageBubble({ m }: { m: DiagramMessage }) {
    const isUser = m.role === "user";
    const parts = isUser ? { before: m.content, hasBlock: false, after: "" } : stripMermaidBlock(m.content);

    return (
        <div className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-lg border px-3 py-2 text-sm ${isUser ? "border-cyan-500/30 bg-cyan-500/10 text-white" : "border-[#2d3136] bg-[#111827] text-slate-100"}`}>
                {parts.before && <div className="whitespace-pre-wrap">{parts.before}</div>}
                {parts.hasBlock && <div className="mt-2"><CheckCircle2 className="h-3 w-3" />Diagramm aktualisiert</div>}
                {parts.after && <div className="mt-2">{parts.after}</div>}
            </div>
        </div>
    );
}

export function ChatPanel() {
    const activeId = useDiagramStore((s) => s.activeSessionId);
    return <div>Chat Panel Placeholder</div>;
}
