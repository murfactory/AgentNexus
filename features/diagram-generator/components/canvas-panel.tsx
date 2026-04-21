"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
    ZoomIn, ZoomOut, Maximize2, Code2, ChevronDown, ChevronUp,
    Download, Copy, FileDown, MoreVertical, Share2, Link2, Users,
    GitBranch, MessagesSquare, Network, GitFork, Database, BarChart3, Brain, Calendar,
} from "lucide-react";
import { useDiagramStore } from "../lib/store";
import { downloadSvg, downloadPng, copyPngToClipboard, downloadMmd, type ExportBackground } from "../lib/mermaid-export";
import type { DiagramType } from "../lib/types";

type SwitchableType = Exclude<DiagramType, "other">;

const TYPE_BUTTONS: { key: SwitchableType; label: string; icon: React.ComponentType<{ className?: string }>; prompt: string }[] = [
    { key: "flowchart",  label: "Flowchart",  icon: GitBranch,      prompt: "Wandle das aktuelle Diagramm in ein Mermaid-**Flowchart** (flowchart TD) um. Erhalte alle relevanten Informationen und passe die Darstellung an." },
    { key: "sequence",   label: "Sequence",   icon: MessagesSquare, prompt: "Wandle das aktuelle Diagramm in ein Mermaid-**Sequence-Diagramm** (sequenceDiagram) um. Leite Akteure/Aktionen sinnvoll aus den bestehenden Knoten ab." },
    { key: "class",      label: "Class",      icon: Network,        prompt: "Wandle das aktuelle Diagramm in ein Mermaid-**Class-Diagramm** (classDiagram) um. Leite Klassen/Beziehungen aus den bestehenden Inhalten ab." },
    { key: "state",      label: "State",      icon: GitFork,        prompt: "Wandle das aktuelle Diagramm in ein Mermaid-**State-Diagramm** (stateDiagram-v2) um. Leite Zustände/Übergänge aus den bestehenden Inhalten ab." },
    { key: "er",         label: "ER",         icon: Database,       prompt: "Wandle das aktuelle Diagramm in ein Mermaid-**ER-Diagramm** (erDiagram) um. Leite Entitäten/Beziehungen aus den bestehenden Inhalten ab." },
    { key: "mindmap",    label: "Mindmap",    icon: Brain,          prompt: "Wandle das aktuelle Diagramm in eine Mermaid-**Mindmap** um. Erhalte alle Inhalte und strukturiere sie hierarchisch." },
    { key: "gantt",      label: "Gantt",      icon: Calendar,       prompt: "Wandle das aktuelle Diagramm in ein Mermaid-**Gantt-Diagramm** um. Leite sinnvolle Phasen/Aufgaben mit plausiblen Dauern aus den bestehenden Inhalten ab." },
    { key: "pie",        label: "Pie",        icon: BarChart3,      prompt: "Wandle das aktuelle Diagramm in ein Mermaid-**Pie-Chart** um. Leite Anteile sinnvoll aus den bestehenden Inhalten ab." },
];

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
    const sessions = useDiagramStore((s) => s.sessions);
    const diagramType = useDiagramStore((s) => s.diagramType);
    const isStreaming = useDiagramStore((s) => s.isStreaming);
    const setPendingPrompt = useDiagramStore((s) => s.setPendingPrompt);
    const currentUserId = useDiagramStore((s) => s.currentUserId);
    const upsertSession = useDiagramStore((s) => s.upsertSession);
    const activeSession = sessions.find((s) => s.id === activeId);
    const sessionTitle = activeSession?.title ?? "Diagramm";
    const isOwner = !!activeSession && currentUserId != null && activeSession.user_id === currentUserId;
    const isPublic = !!activeSession?.is_public;

    const [renderCode, setRenderCode] = useState(code);
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const [bg, setBg] = useState<ExportBackground>("light");
    const [menuOpen, setMenuOpen] = useState(false);
    const [busy, setBusy] = useState<"png" | "clip" | "svg" | null>(null);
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

    async function onToggleShare() {
        if (!activeId || !isOwner) return;
        const next = !isPublic;
        const res = await fetch(`/api/diagram-generator/sessions/${activeId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ is_public: next }),
        });
        const data = await res.json();
        if (data.session) upsertSession(data.session);
    }

    async function onCopyShareLink() {
        if (!activeId) return;
        const url = `${window.location.origin}/de/diagram-generator?session=${activeId}`;
        try {
            await navigator.clipboard.writeText(url);
            alert("Link in Zwischenablage kopiert. Andere User mit diagram-generator-Zugriff können die Session öffnen.");
        } catch {
            prompt("Link manuell kopieren:", url);
        }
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
            {!isOwner && (
                <div className="flex items-center gap-2 border-b border-violet-500/30 bg-violet-500/10 px-3 py-2 text-xs text-violet-200">
                    <Users className="h-3.5 w-3.5" />
                    <span>Read-only — diese Session wurde von einem anderen User geteilt. Du kannst sie ansehen und exportieren, aber nicht bearbeiten.</span>
                </div>
            )}
            <div className="flex items-center gap-1 overflow-x-auto border-b border-[#2d3136] bg-[#0F1629] px-3 py-2">
                <span className="mr-1 text-[10px] font-medium uppercase tracking-wide text-slate-500">Typ</span>
                {TYPE_BUTTONS.map(({ key, label, icon: Icon, prompt }) => {
                    const active = diagramType === key;
                    const disabled = isStreaming || !isOwner;
                    return (
                        <button
                            key={key}
                            onClick={() => { if (!disabled) setPendingPrompt(prompt); }}
                            disabled={disabled}
                            className={`flex flex-shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition ${
                                active
                                    ? "border-cyan-500 bg-cyan-500/20 text-cyan-100"
                                    : "border-[#2d3136] bg-[#111827] text-slate-300 hover:border-cyan-500/50 hover:text-white"
                            } disabled:cursor-not-allowed disabled:opacity-40`}
                            title={isOwner ? `Als ${label} neu generieren` : "Read-only (geteilte Session)"}
                        >
                            <Icon className="h-3.5 w-3.5" />
                            <span>{label}</span>
                        </button>
                    );
                })}
            </div>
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
                    {isOwner && (
                        <button
                            onClick={onToggleShare}
                            className={`flex items-center gap-1 rounded border px-2 py-1 text-xs transition ${
                                isPublic
                                    ? "border-cyan-500 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/30"
                                    : "border-[#2d3136] text-slate-300 hover:border-cyan-500 hover:text-white"
                            }`}
                            title={isPublic ? "Aktuell für alle sichtbar — klicken zum Privatisieren" : "Session für andere User sichtbar machen"}
                        >
                            <Share2 className="h-3.5 w-3.5" />
                            {isPublic ? "Geteilt" : "Teilen"}
                        </button>
                    )}
                    {(isOwner ? isPublic : !!activeSession) && (
                        <button
                            onClick={onCopyShareLink}
                            className="flex items-center gap-1 rounded border border-[#2d3136] px-2 py-1 text-xs text-slate-300 hover:border-cyan-500 hover:text-white"
                            title="Link kopieren"
                        >
                            <Link2 className="h-3.5 w-3.5" />
                            Link
                        </button>
                    )}
                    <button
                        onClick={async () => {
                            if (!code.trim() || busy) return;
                            setBusy("clip");
                            try {
                                await copyPngToClipboard(code, bg);
                                alert("Als PNG in Zwischenablage kopiert.");
                            } catch (e) {
                                alert((e as Error).message);
                            } finally {
                                setBusy(null);
                            }
                        }}
                        disabled={!code.trim() || !!busy}
                        className="flex items-center gap-1 rounded border border-[#2d3136] px-2 py-1 text-xs text-slate-300 hover:border-cyan-500 hover:text-white disabled:opacity-50"
                        title="PNG in Zwischenablage"
                    >
                        <Copy className="h-3.5 w-3.5" /> {busy === "clip" ? "..." : "Copy"}
                    </button>
                    <button
                        onClick={async () => {
                            if (!code.trim() || busy) return;
                            setBusy("png");
                            try { await downloadPng(code, sessionTitle, diagramType, bg); }
                            catch (e) { alert((e as Error).message); }
                            finally { setBusy(null); }
                        }}
                        disabled={!code.trim() || !!busy}
                        className="flex items-center gap-1 rounded border border-[#2d3136] px-2 py-1 text-xs text-slate-300 hover:border-cyan-500 hover:text-white disabled:opacity-50"
                        title="PNG herunterladen (2x)"
                    >
                        <Download className="h-3.5 w-3.5" /> {busy === "png" ? "..." : "PNG"}
                    </button>
                    <button
                        onClick={async () => {
                            if (!code.trim() || busy) return;
                            setBusy("svg");
                            try { await downloadSvg(code, sessionTitle, diagramType, bg); }
                            catch (e) { alert((e as Error).message); }
                            finally { setBusy(null); }
                        }}
                        disabled={!code.trim() || !!busy}
                        className="flex items-center gap-1 rounded border border-[#2d3136] px-2 py-1 text-xs text-slate-300 hover:border-cyan-500 hover:text-white disabled:opacity-50"
                        title="SVG herunterladen"
                    >
                        <Download className="h-3.5 w-3.5" /> {busy === "svg" ? "..." : "SVG"}
                    </button>
                    <div className="relative">
                        <button
                            onClick={() => setMenuOpen((v) => !v)}
                            className="flex items-center gap-1 rounded border border-[#2d3136] px-2 py-1 text-xs text-slate-300 hover:border-cyan-500 hover:text-white"
                            title="Mehr"
                        >
                            <MoreVertical className="h-3.5 w-3.5" />
                        </button>
                        {menuOpen && (
                            <div className="absolute right-0 top-full z-20 mt-1 w-60 rounded-md border border-[#2d3136] bg-[#0F1629] p-2 shadow-lg">
                                <button
                                    onClick={() => { downloadMmd(code, sessionTitle, diagramType); setMenuOpen(false); }}
                                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-slate-300 hover:bg-[#111827] hover:text-white"
                                >
                                    <FileDown className="h-3.5 w-3.5" />
                                    Mermaid-Source (.mmd)
                                </button>
                                <div className="mt-1 border-t border-[#2d3136] pt-1">
                                    <div className="px-2 py-1 text-[10px] uppercase tracking-wide text-slate-500">Export-Stil</div>
                                    {([
                                        { key: "light", label: "Hell (professionell)", hint: "weißer Hintergrund, helles Theme" },
                                        { key: "dark", label: "Dunkel (App-Theme)", hint: "#0B1120, passend zur App" },
                                        { key: "transparent", label: "Transparent", hint: "kein Hintergrund" },
                                    ] as const).map((opt) => (
                                        <button
                                            key={opt.key}
                                            onClick={() => { setBg(opt.key); setMenuOpen(false); }}
                                            className={`flex w-full flex-col items-start gap-0.5 rounded px-2 py-1.5 text-left text-xs ${bg === opt.key ? "bg-cyan-500/20 text-cyan-200" : "text-slate-300 hover:bg-[#111827] hover:text-white"}`}
                                        >
                                            <span>{opt.label}</span>
                                            <span className="text-[10px] text-slate-500">{opt.hint}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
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
                    <MermaidPreview code={renderCode} />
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
                        onChange={(e) => { if (isOwner) onCodeChange(e.target.value); }}
                        readOnly={!isOwner}
                        rows={8}
                        spellCheck={false}
                        className={`w-full resize-y border-t border-[#2d3136] bg-[#0B1120] px-3 py-2 font-mono text-xs text-slate-200 focus:outline-none ${!isOwner ? "cursor-not-allowed opacity-80" : ""}`}
                    />
                )}
            </div>
        </div>
    );
}
