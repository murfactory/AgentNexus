"use client";

import { useRef, useState } from "react";
import { Upload, FileText, Download } from "lucide-react";
import { parseCsvBuffer, type ParsedCsv } from "../../lib/csv-test-case-parser";

export interface CsvUploadBlockProps {
    onParsed: (parsed: ParsedCsv, base64: string, filename: string) => void;
}

export function CsvUploadBlock({ onParsed }: CsvUploadBlockProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [filename, setFilename] = useState<string | null>(null);
    const [meta, setMeta] = useState<{ delimiter: string; encoding: string; rows: number } | null>(null);

    async function handleFile(file: File) {
        const buf = Buffer.from(await file.arrayBuffer());
        const parsed = parseCsvBuffer(buf);
        const base64 = buf.toString("base64");
        setFilename(file.name);
        setMeta({ delimiter: parsed.delimiter, encoding: parsed.encoding, rows: parsed.rows.length });
        onParsed(parsed, base64, file.name);
    }

    return (
        <section className="rounded-md border border-[#2d3136] bg-[#0B1120] p-4">
            <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-medium text-slate-200">1. CSV hochladen</h3>
                <a
                    href="/api/devops/from-csv/template"
                    download
                    className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300"
                >
                    <Download className="h-3 w-3" /> Vorlage herunterladen
                </a>
            </div>
            <button
                onClick={() => inputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); }}
                onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files[0];
                    if (file) handleFile(file);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-md border-2 border-dashed border-[#2d3136] bg-[#111827] px-4 py-8 text-sm text-slate-400 transition hover:border-cyan-500 hover:text-cyan-300"
            >
                {filename ? <FileText className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
                {filename ?? "Datei hier ablegen oder klicken"}
            </button>
            <input
                ref={inputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
            />
            {meta && (
                <div className="mt-2 text-xs text-slate-500">
                    Erkannt: <span className="text-slate-300">"{meta.delimiter}"</span> als Trenner,
                    Encoding <span className="text-slate-300">{meta.encoding}</span>,
                    <span className="text-slate-300"> {meta.rows}</span> Zeilen.
                </div>
            )}
        </section>
    );
}
