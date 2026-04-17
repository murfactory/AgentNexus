"use client";

import { forwardRef, useEffect, useRef, useState } from "react";
import mermaid from "mermaid";

let initialized = false;
function initOnce() {
    if (initialized) return;
    mermaid.initialize({
        startOnLoad: false,
        theme: "dark",
        securityLevel: "loose",
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
    });
    initialized = true;
}

interface Props {
    code: string;
    onSvgReady?: (svgEl: SVGSVGElement) => void;
}

export const MermaidPreview = forwardRef<HTMLDivElement, Props>(function MermaidPreview({ code, onSvgReady }, ref) {
    const [error, setError] = useState<string | null>(null);
    const [svg, setSvg] = useState<string>("");
    const innerRef = useRef<HTMLDivElement>(null);
    const idCounter = useRef(0);

    useEffect(() => {
        initOnce();
        if (!code.trim()) {
            setSvg("");
            setError(null);
            return;
        }
        let cancelled = false;
        idCounter.current += 1;
        const id = `mermaid-${idCounter.current}-${Date.now()}`;
        mermaid
            .render(id, code)
            .then(({ svg }) => {
                if (cancelled) return;
                setSvg(svg);
                setError(null);
                setTimeout(() => {
                    const svgEl = innerRef.current?.querySelector("svg") as SVGSVGElement | null;
                    if (svgEl && onSvgReady) onSvgReady(svgEl);
                }, 0);
            })
            .catch((err: unknown) => {
                if (cancelled) return;
                setError((err as Error).message || "Mermaid-Fehler");
                setSvg("");
            });
        return () => { cancelled = true; };
    }, [code, onSvgReady]);

    if (error) {
        return (
            <div className="rounded border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">
                <div className="font-semibold mb-1">Mermaid Syntax-Fehler</div>
                <pre className="whitespace-pre-wrap text-xs">{error}</pre>
            </div>
        );
    }

    if (!code.trim()) {
        return <div className="text-sm text-slate-500">Noch kein Diagramm — beschreibe etwas im Chat.</div>;
    }

    return (
        <div
            ref={ref ?? innerRef}
            className="flex h-full w-full items-center justify-center"
            dangerouslySetInnerHTML={{ __html: svg }}
        />
    );
});
