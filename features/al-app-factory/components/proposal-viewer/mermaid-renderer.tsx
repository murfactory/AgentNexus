import { useEffect, useRef } from "react";

declare global {
    interface Window {
        mermaid: any;
    }
}

let mermaidLoaded = false;
let mermaidLoadPromise: Promise<void> | null = null;

function loadMermaid(): Promise<void> {
    if (mermaidLoaded) return Promise.resolve();
    if (mermaidLoadPromise) return mermaidLoadPromise;

    mermaidLoadPromise = new Promise((resolve) => {
        if (window.mermaid) {
            mermaidLoaded = true;
            resolve();
            return;
        }
        const script = document.createElement('script');
        script.src = "https://cdn.jsdelivr.net/npm/mermaid/dist/mermaid.min.js";
        script.onload = () => {
            window.mermaid.initialize({ startOnLoad: false, theme: 'dark' });
            mermaidLoaded = true;
            resolve();
        };
        document.body.appendChild(script);
    });

    return mermaidLoadPromise;
}

interface MermaidRendererProps {
    chart: string;
}

export function MermaidRenderer({ chart }: MermaidRendererProps) {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        loadMermaid().then(() => renderChart());

        async function renderChart() {
            if (ref.current && window.mermaid) {
                // Heuristic sanitizer to fix common AI formatting issues (e.g. unquoted labels with special chars)
                const sanitizeChart = (c: string) => {
                    return c
                        .replace(/([a-zA-Z0-9_]+)\[(?!"|')(.*?)\]/g, '$1["$2"]') // Quote unquoted [] labels
                        .replace(/([a-zA-Z0-9_]+)\((?!"|')(.*?)\)/g, '$1("$2")'); // Quote unquoted () labels
                };

                try {
                    const cleanChart = sanitizeChart(chart);
                    const id = `mermaid-${Math.random().toString(36).substr(2, 9)}`;
                    const { svg } = await window.mermaid.render(id, cleanChart);
                    if (ref.current) ref.current.innerHTML = svg;
                } catch (error) {
                    console.error("Mermaid render error:", error);
                    // Fallback to raw text if render fails
                    if (ref.current) ref.current.innerHTML = `<pre class="text-red-400 text-xs p-2 overflow-auto font-mono bg-black/50">${error}</pre><pre class="text-gray-500 text-[10px] p-2 mt-2 overflow-auto font-mono bg-black/50">${chart}</pre>`;
                }
            }
        }
    }, [chart]);

    return <div ref={ref} className="w-full flex justify-center py-4" />;
}
