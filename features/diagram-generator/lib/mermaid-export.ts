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

function cloneSvgWithDimensions(svgEl: SVGSVGElement, bg: "dark" | "transparent"): SVGSVGElement {
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    const bbox = svgEl.getBBox();
    const width = svgEl.viewBox.baseVal?.width || bbox.width || svgEl.clientWidth;
    const height = svgEl.viewBox.baseVal?.height || bbox.height || svgEl.clientHeight;
    clone.setAttribute("width", String(width));
    clone.setAttribute("height", String(height));
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");

    const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
    style.textContent = `svg { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }`;
    clone.insertBefore(style, clone.firstChild);

    if (bg === "dark") {
        const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        rect.setAttribute("x", "0");
        rect.setAttribute("y", "0");
        rect.setAttribute("width", "100%");
        rect.setAttribute("height", "100%");
        rect.setAttribute("fill", "#0B1120");
        clone.insertBefore(rect, style.nextSibling);
    }

    return clone;
}

function serializeSvg(svg: SVGSVGElement): string {
    return new XMLSerializer().serializeToString(svg);
}

export function downloadSvg(svgEl: SVGSVGElement, title: string, diagramType: string, bg: "dark" | "transparent" = "transparent") {
    const clone = cloneSvgWithDimensions(svgEl, bg);
    const serialized = serializeSvg(clone);
    const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${serialized}`], { type: "image/svg+xml" });
    triggerDownload(blob, `${slugify(title)}-${diagramType}.svg`);
}

async function svgToPngBlob(svgEl: SVGSVGElement, bg: "dark" | "transparent", scale = 2): Promise<Blob> {
    const clone = cloneSvgWithDimensions(svgEl, bg);
    const serialized = serializeSvg(clone);
    const svgBlob = new Blob([serialized], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.crossOrigin = "anonymous";
    const width = Number(clone.getAttribute("width")) || 800;
    const height = Number(clone.getAttribute("height")) || 600;

    await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = (e) => reject(new Error(`SVG load failed: ${e}`));
        img.src = url;
    });

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context not available");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);

    return await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => b ? resolve(b) : reject(new Error("toBlob failed")), "image/png");
    });
}

export async function downloadPng(svgEl: SVGSVGElement, title: string, diagramType: string, bg: "dark" | "transparent" = "dark") {
    const blob = await svgToPngBlob(svgEl, bg, 2);
    triggerDownload(blob, `${slugify(title)}-${diagramType}.png`);
}

export async function copyPngToClipboard(svgEl: SVGSVGElement, bg: "dark" | "transparent" = "dark"): Promise<void> {
    const blob = await svgToPngBlob(svgEl, bg, 2);
    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
        throw new Error("Clipboard-API nicht unterstützt. Bitte PNG-Download verwenden.");
    }
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}

export function downloadMmd(code: string, title: string, diagramType: string) {
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    triggerDownload(blob, `${slugify(title)}-${diagramType}.mmd`);
}
