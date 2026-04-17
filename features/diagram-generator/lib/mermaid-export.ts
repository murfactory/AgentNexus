"use client";

import mermaid from "mermaid";
import { ensureMermaidInitialized } from "./mermaid-init";

export type ExportBackground = "dark" | "transparent" | "light";

function slugify(input: string): string {
    return input
        .toLowerCase()
        .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "diagramm";
}

function triggerDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

/**
 * Re-render mermaid for export. For "light" we inject front-matter to switch
 * to the light theme per-render, leaving the preview's dark theme untouched.
 */
async function renderSvgForExport(code: string, bg: ExportBackground): Promise<SVGSVGElement> {
    ensureMermaidInitialized();
    const effectiveCode = bg === "light"
        ? `---\nconfig:\n  theme: default\n  themeVariables:\n    fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif'\n---\n${code}`
        : code;

    const tempId = `mermaid-export-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const { svg: svgString } = await mermaid.render(tempId, effectiveCode);

    const parser = new DOMParser();
    const doc = parser.parseFromString(svgString, "image/svg+xml");
    const svgEl = doc.documentElement as unknown as SVGSVGElement;
    if (svgEl.nodeName !== "svg") {
        throw new Error("Mermaid hat kein gültiges SVG zurückgegeben");
    }
    return svgEl;
}

/**
 * Mermaid emits <foreignObject><div><span><p>...<br>...</p></span></div></foreignObject>
 * for node/edge labels. Browsers refuse to rasterize foreignObject (tainted
 * canvas), so PNG export breaks.
 *
 * Replace each foreignObject with a native SVG <text> element. The walker
 * treats <br>/<p>/<div> as line breaks, preserving multi-line labels.
 * Vertical position uses an explicit baseline offset (more reliable across
 * rasterizers than `dominant-baseline: middle`).
 */
function extractLines(root: Element): string[] {
    const lines: string[] = [];
    let current = "";

    const flush = () => {
        const t = current.replace(/\s+/g, " ").trim();
        if (t) lines.push(t);
        current = "";
    };

    const walk = (node: Node) => {
        if (node.nodeType === Node.TEXT_NODE) {
            current += node.textContent ?? "";
            return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;

        const el = node as Element;
        const tag = el.tagName.toLowerCase();

        if (tag === "br") {
            flush();
            return;
        }
        if (tag === "p" || tag === "div") {
            flush();
            for (const c of Array.from(el.childNodes)) walk(c);
            flush();
            return;
        }
        // inline: span, b, i, em, strong, etc.
        for (const c of Array.from(el.childNodes)) walk(c);
    };

    walk(root);
    flush();
    return lines;
}

function replaceForeignObjects(svgEl: SVGSVGElement, bg: ExportBackground): void {
    const textColor = bg === "light" ? "#1f2937" : "#e5e7eb";
    const FONT_SIZE = 14;
    const LINE_HEIGHT = 18;
    const BASELINE_OFFSET = FONT_SIZE * 0.35;

    const nodes = Array.from(svgEl.querySelectorAll("foreignObject"));
    for (const fo of nodes) {
        const x = Number(fo.getAttribute("x")) || 0;
        const y = Number(fo.getAttribute("y")) || 0;
        const w = Number(fo.getAttribute("width")) || 100;
        const h = Number(fo.getAttribute("height")) || 20;

        const lines = extractLines(fo);
        if (lines.length === 0) {
            fo.parentNode?.removeChild(fo);
            continue;
        }

        const cx = x + w / 2;
        const cy = y + h / 2;

        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("text-anchor", "middle");
        text.setAttribute("fill", textColor);
        text.setAttribute("font-family", 'system-ui, -apple-system, "Segoe UI", sans-serif');
        text.setAttribute("font-size", String(FONT_SIZE));

        if (lines.length === 1) {
            text.setAttribute("x", String(cx));
            text.setAttribute("y", String(cy + BASELINE_OFFSET));
            text.textContent = lines[0];
        } else {
            const totalHeight = LINE_HEIGHT * lines.length;
            const firstLineY = cy - totalHeight / 2 + LINE_HEIGHT / 2 + BASELINE_OFFSET;
            text.setAttribute("x", String(cx));
            text.setAttribute("y", String(firstLineY));
            for (let i = 0; i < lines.length; i++) {
                const tspan = document.createElementNS("http://www.w3.org/2000/svg", "tspan");
                tspan.setAttribute("x", String(cx));
                if (i > 0) tspan.setAttribute("dy", String(LINE_HEIGHT));
                tspan.textContent = lines[i];
                text.appendChild(tspan);
            }
        }

        fo.parentNode?.replaceChild(text, fo);
    }
}

function prepareSvgForExport(svgEl: SVGSVGElement, bg: ExportBackground): { svg: SVGSVGElement; width: number; height: number } {
    const clone = svgEl.cloneNode(true) as SVGSVGElement;

    // Replace foreignObject so canvas doesn't taint (PNG / clipboard)
    replaceForeignObjects(clone, bg);

    let width = 0;
    let height = 0;
    const viewBox = clone.getAttribute("viewBox");
    if (viewBox) {
        const parts = viewBox.split(/\s+/).map(Number);
        if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3])) {
            width = parts[2];
            height = parts[3];
        }
    }
    if (!width || !height) {
        width = Number(clone.getAttribute("width")) || 800;
        height = Number(clone.getAttribute("height")) || 600;
    }

    clone.setAttribute("width", String(width));
    clone.setAttribute("height", String(height));
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");

    if (bg !== "transparent") {
        const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        rect.setAttribute("x", "0");
        rect.setAttribute("y", "0");
        rect.setAttribute("width", "100%");
        rect.setAttribute("height", "100%");
        rect.setAttribute("fill", bg === "dark" ? "#0B1120" : "#ffffff");
        clone.insertBefore(rect, clone.firstChild);
    }

    return { svg: clone, width, height };
}

function serializeSvg(svg: SVGSVGElement): string {
    return new XMLSerializer().serializeToString(svg);
}

export async function downloadSvg(code: string, title: string, diagramType: string, bg: ExportBackground = "transparent") {
    const rendered = await renderSvgForExport(code, bg);
    const { svg } = prepareSvgForExport(rendered, bg);
    const serialized = serializeSvg(svg);
    const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${serialized}`], { type: "image/svg+xml" });
    triggerDownload(blob, `${slugify(title)}-${diagramType}.svg`);
}

async function svgToPngBlob(code: string, bg: ExportBackground, scale = 3): Promise<Blob> {
    const rendered = await renderSvgForExport(code, bg);
    const { svg, width, height } = prepareSvgForExport(rendered, bg);
    const serialized = serializeSvg(svg);
    const svgBlob = new Blob([serialized], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("SVG konnte nicht geladen werden"));
        img.src = url;
    });

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        URL.revokeObjectURL(url);
        throw new Error("Canvas 2D context nicht verfügbar");
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);

    return await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error("PNG-Konvertierung fehlgeschlagen"))),
            "image/png",
        );
    });
}

export async function downloadPng(code: string, title: string, diagramType: string, bg: ExportBackground = "dark") {
    const blob = await svgToPngBlob(code, bg, 3);
    triggerDownload(blob, `${slugify(title)}-${diagramType}.png`);
}

export async function copyPngToClipboard(code: string, bg: ExportBackground = "dark"): Promise<void> {
    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
        throw new Error("Clipboard-API nicht unterstützt. Bitte PNG-Download verwenden.");
    }
    const blob = await svgToPngBlob(code, bg, 3);
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}

export function downloadMmd(code: string, title: string, diagramType: string) {
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    triggerDownload(blob, `${slugify(title)}-${diagramType}.mmd`);
}
