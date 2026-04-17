// features/knowledge/components/customer/MermaidRenderer.tsx
"use client";
import { useEffect, useRef, useState } from "react";
import mermaid from "mermaid";

let initialized = false;

export function MermaidRenderer({ source }: { source: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showRaw, setShowRaw] = useState(false);

  useEffect(() => {
    if (!initialized) {
      mermaid.initialize({
        startOnLoad: false,
        theme: "dark",
        themeVariables: {
          background: "#1a1d21",
          primaryColor: "#2d3136",
          primaryTextColor: "#e5e7eb",
          lineColor: "#4a5060",
        },
      });
      initialized = true;
    }
    setErr(null); setShowRaw(false);
    const id = `mermaid-${Math.random().toString(36).slice(2)}`;
    mermaid.render(id, source).then(
      (r) => { if (ref.current) ref.current.innerHTML = r.svg; },
      (e) => setErr(String(e?.message ?? e)),
    );
  }, [source]);

  if (showRaw) {
    return (
      <div>
        <pre className="overflow-auto rounded border border-[#2d3136] bg-[#0B1120] p-3 text-xs text-gray-300">
          {source}
        </pre>
        <button onClick={() => setShowRaw(false)} className="mt-2 text-xs text-blue-400 hover:underline">
          ← Diagramm ansehen
        </button>
      </div>
    );
  }

  if (err) {
    return (
      <div className="rounded border border-yellow-600/50 bg-yellow-600/10 p-3 text-sm text-yellow-300">
        Diagramm konnte nicht dargestellt werden.
        <button onClick={() => setShowRaw(true)} className="ml-2 text-blue-400 hover:underline">
          Raw-Text anzeigen
        </button>
      </div>
    );
  }

  return <div ref={ref} className="mermaid-output" />;
}
