"use client";

import mermaid from "mermaid";
import { ensureMermaidInitialized } from "./mermaid-init";
import { rsmMermaidPalette, rsmThemeVariables, rsmThemeCss, RSM_FONT_FAMILY, type RsmPaletteMode } from "./rsm-palette";

export type ExportBackground = "dark" | "transparent" | "light";

/**
 * Build front-matter that re-themes a mermaid source for export in the RSM
 * corporate palette. Applied to every export (dark, light, transparent) so
 * the SVG/PNG output matches the in-app preview and any diagram authored
 * without explicit colours stays on-brand.
 */
function rsmFrontMatter(mode: RsmPaletteMode): string {
    const themeVars = rsmThemeVariables(mode);
    const themeVarBlock = Object.entries(themeVars)
        .map(([k, v]) => `    ${k}: '${v}'`)
        .join("\n");
    const themeCss = rsmThemeCss(mode).replace(/'/g, "''");
    // fontFamily contains single quotes ('Prelo Book', etc.), so wrap it in
    // YAML double quotes and escape any embedded double quotes (none today,
    // but keep it correct for future families).
    const fontFamilyYaml = `"${RSM_FONT_FAMILY.replace(/"/g, '\\"')}"`;
    return `---
config:
  theme: base
  themeCSS: '${themeCss}'
  themeVariables:
${themeVarBlock}
    fontFamily: ${fontFamilyYaml}
    fontSize: '16px'
---
`;
}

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
 * Re-render mermaid for export in the RSM corporate palette. We always
 * prepend a front-matter block — even for "dark" — so SVG/PNG renders
 * line up with the in-app preview and don't drift back to mermaid's
 * built-in dark theme. If the user authored their own front-matter
 * already, we leave the source untouched.
 */
async function renderSvgForExport(code: string, bg: ExportBackground): Promise<SVGSVGElement> {
    ensureMermaidInitialized();
    const hasUserFrontMatter = /^\s*---\s*\n/.test(code);
    const effectiveCode = hasUserFrontMatter ? code : `${rsmFrontMatter(bg)}${code}`;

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

function prepareSvgForExport(svgEl: SVGSVGElement, bg: ExportBackground): { svg: SVGSVGElement; width: number; height: number } {
    const clone = svgEl.cloneNode(true) as SVGSVGElement;

    // NOTE: We no longer strip <foreignObject>. SVG viewers render it
    // natively with correct HTML text metrics (no box overflow). PNG export
    // goes through the server (puppeteer), which handles foreignObject
    // through the real browser renderer.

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
        rect.setAttribute("fill", rsmMermaidPalette(bg).bg);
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

/**
 * Fetches a pixel-perfect PNG from the server (puppeteer renders mermaid in
 * a real browser → native text metrics, no box-overflow, no tainted canvas).
 */
async function renderPngOnServer(code: string, bg: ExportBackground): Promise<Blob> {
    const res = await fetch("/api/diagram-generator/render-png", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, bg, scale: 3 }),
    });
    if (!res.ok) {
        const errBody = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        throw new Error(errBody.error || `Render fehlgeschlagen (${res.status})`);
    }
    return await res.blob();
}

export async function downloadPng(code: string, title: string, diagramType: string, bg: ExportBackground = "light") {
    const blob = await renderPngOnServer(code, bg);
    triggerDownload(blob, `${slugify(title)}-${diagramType}.png`);
}

export async function copyPngToClipboard(code: string, bg: ExportBackground = "light"): Promise<void> {
    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
        throw new Error("Clipboard-API nicht unterstützt. Bitte PNG-Download verwenden.");
    }
    const blob = await renderPngOnServer(code, bg);
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}

export function downloadMmd(code: string, title: string, diagramType: string) {
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    triggerDownload(blob, `${slugify(title)}-${diagramType}.mmd`);
}
