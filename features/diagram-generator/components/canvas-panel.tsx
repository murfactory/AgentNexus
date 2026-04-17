"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ZoomIn, ZoomOut, Maximize2, Code2, ChevronDown, ChevronUp } from "lucide-react";
import { useDiagramStore } from "../lib/store";

const MermaidPreview = dynamic(
    () => import("./mermaid-preview").then((m) => m.MermaidPreview),
    { ssr: false, loading: () => <div className="text-slate-500 text-sm">Lade Mermaid…</div> }
);

export function CanvasPanel() {
    const activeId = useDiagramStore((s) => s.activeSessionId);
    const code = useDiagramStore((s) => s.currentCode);
    const setCode = useDiagramStore((s) => s.setCurrentCode);
    const canvas = useDiagramStore((s) => s.canvas);
    const setCanvas = useDiagramStore((s) => s.setCanvas);
    const resetCanvas = useDiagramStore((s) => s.resetCanvas);
    const editorOpen = useDiagramStore((s) => s.codeEditorOpen);
    const setEditorOpen = useDiagramStore((s) => s.setCodeEditorOpen);
    const setDiagramType = useDiagramStore((s) => s.setDiagramType);

    const [renderCode, setRenderCode] = useState(code);
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const svgRef = useRef<SVGSVGElement | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

    useEffect(() => {
        setRenderCode(code);
    }, [code]);

    const schedulePersist = useCallback((next: string) => {
        if (!activeId) return;
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(async () => {
            const res = await fetch(`/api/diagram-generator/sessions/${activeId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ current_code: next }),
            });
            const data = await res.json();
            if (data.session?.diagram_type) setDiagramType(data.session.diagram_type);
        }, 500);
    }, [activeId, setDiagramType]);

    function onCodeChange(v: string) {
        setCode(v);
        setRenderCode(v);
        schedulePersist(v);
    }

    function onWheel(e: React.WheelEvent) {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
        setCanvas({ zoom: Math.max(0.2, Math.min(5, canvas.zoom * factor)) });
    }

    function onMouseDown(e: React.MouseEvent) {
        dragRef.current = { x: e.clientX, y: e.clientY, panX: canvas.panX, panY: canvas.panY };
    }

    useEffect(() => {
        function onMove(e: MouseEvent) {
            if (!dragRef.current) return;
            const dx = e.clientX - dragRef.current.x;
            const dy = e.clientY - dragRef.current.y;
            setCanvas({ panX: dragRef.current.panX + dx, panY: dragRef.current.panY + dy });
        }
        function onUp() { dragRef.current = null; }
        window.addEventListener("mousemove", onMove);
        window.addEventListener("mouseup", onUp);
        return () => {
            window.removeEventListener("mousemove", onMove);
            window.removeEventListener("mouseup", onUp);
        };
    }, [setCanvas]);

    if (!activeId) {
        return (
            <div className="flex h-full items-center justify-center text-slate-500">
                Kein Diagramm ausgewählt.
            </div>
        );
    }

    return (
        <div className="flex h-full flex-col">
            <div className="flex items-center gap-2 border-b border-[#2d3136] bg-[#0F1629] px-3 py-2">
                <button
                    onClick={() => setCanvas({ zoom: canvas.zoom * 1.1 })}
                    className="rounded p-1 text-slate-400 hover:bg-[#111827] hover:text-white" title="Zoom in"
                ><ZoomIn className="h-4 w-4" /></button>
                <button
                    onClick={() => setCanvas({ zoom: canvas.zoom / 1.1 })}
                    className="rounded p-1 text-slate-400 hover:bg-[#111827] hover:text-white" title="Zoom out"
                ><ZoomOut className="h-4 w-4" /></button>
                <button
                    onClick={() => resetCanvas()}
                    className="rounded p-1 text-slate-400 hover:bg-[#111827] hover:text-white" title="Ansicht zurücksetzen"
                ><Maximize2 className="h-4 w-4" /></button>
                <span className="text-xs text-slate-500">{Math.round(canvas.zoom * 100)}%</span>
                <div className="ml-auto flex gap-2">
                    {/* Download-Buttons werden in Task 7.2 hinzugefügt */}
                </div>
            </div>

            <div
                ref={containerRef}
                onWheel={onWheel}
                onMouseDown={onMouseDown}
                className="flex-1 select-none overflow-hidden bg-[#0B1120]"
                style={{ cursor: dragRef.current ? "grabbing" : "grab" }}
            >
                <div
                    style={{
                        transform: `translate(${canvas.panX}px, ${canvas.panY}px) scale(${canvas.zoom})`,
                        transformOrigin: "center center",
                        width: "100%",
                        height: "100%",
                    }}
                    className="flex items-center justify-center"
                >
                    <MermaidPreview
                        code={renderCode}
                        onSvgReady={(el) => { svgRef.current = el; }}
                    />
                </div>
            </div>

            <div className="border-t border-[#2d3136] bg-[#0F1629]">
                <button
                    onClick={() => setEditorOpen(!editorOpen)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-400 hover:bg-[#111827] hover:text-white"
                >
                    <Code2 className="h-3.5 w-3.5" />
                    <span>Mermaid-Code</span>
                    {editorOpen ? <ChevronDown className="ml-auto h-3.5 w-3.5" /> : <ChevronUp className="ml-auto h-3.5 w-3.5" />}
                </button>
                {editorOpen && (
                    <textarea
                        value={code}
                        onChange={(e) => onCodeChange(e.target.value)}
                        rows={8}
                        spellCheck={false}
                        className="w-full resize-y border-t border-[#2d3136] bg-[#0B1120] px-3 py-2 font-mono text-xs text-slate-200 focus:outline-none"
                    />
                )}
            </div>
        </div>
    );
}
