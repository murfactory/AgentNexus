"use client";

import { useState } from "react";
import { Upload, Loader2, FileText } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { PlaceholderEditor } from "./placeholder-editor";
import type { DocumentType, Placeholder, TemplateParseResponse, DocTemplate } from "../../lib/types";

interface Props {
    onCreated: (template: DocTemplate) => void;
    trigger?: React.ReactNode;
}

export function TemplateUploadDialog({ onCreated, trigger }: Props) {
    const [open, setOpen] = useState(false);
    const [name, setName] = useState("");
    const [docType, setDocType] = useState<DocumentType>("brd");
    const [file, setFile] = useState<File | null>(null);
    const [placeholders, setPlaceholders] = useState<Placeholder[]>([]);
    const [parsing, setParsing] = useState(false);
    const [creating, setCreating] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const reset = () => {
        setName("");
        setDocType("brd");
        setFile(null);
        setPlaceholders([]);
        setError(null);
    };

    const handleFileChange = async (f: File | null) => {
        setFile(f);
        setError(null);
        if (!f) {
            setPlaceholders([]);
            return;
        }
        setParsing(true);
        try {
            const fd = new FormData();
            fd.append("file", f);
            const res = await fetch("/api/doc-generator/templates/parse", { method: "POST", body: fd });
            const data: TemplateParseResponse = await res.json();
            if (!data.success) {
                setError(data.error ?? "Parsing fehlgeschlagen");
                setPlaceholders([]);
                return;
            }
            const topLevel = data.detectedKeys ?? [];
            const loops = data.detectedLoops ?? [];
            const toLabel = (k: string) =>
                k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

            const initial: Placeholder[] = [
                ...topLevel.map<Placeholder>((k) => ({
                    key: k,
                    label: toLabel(k),
                    type: "text",
                    description: "",
                })),
                ...loops.map<Placeholder>((loop) => ({
                    key: loop.key,
                    label: toLabel(loop.key),
                    type: "table",
                    description: "",
                    columns: loop.columns.map((c) => ({ key: c, label: toLabel(c) })),
                })),
            ];
            setPlaceholders(initial);
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : "Netzwerkfehler");
        } finally {
            setParsing(false);
        }
    };

    const fileToBase64 = (f: File): Promise<string> =>
        new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
                const result = reader.result as string;
                resolve(result.split(",")[1]);
            };
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(f);
        });

    const handleSubmit = async () => {
        if (!file || !name.trim()) {
            setError("Name und Datei sind erforderlich");
            return;
        }
        setCreating(true);
        setError(null);
        try {
            const fileBase64 = await fileToBase64(file);
            const res = await fetch("/api/doc-generator/templates", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: name.trim(), documentType: docType, fileBase64, fileName: file.name, placeholders }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.error ?? "Erstellung fehlgeschlagen");
                return;
            }
            onCreated(data);
            reset();
            setOpen(false);
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : "Fehler");
        } finally {
            setCreating(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
            <DialogTrigger asChild>
                {trigger ?? <Button><Upload className="w-4 h-4 mr-2" />Vorlage hochladen</Button>}
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto bg-slate-950 border-slate-700 text-white [&>button]:opacity-100 [&>button]:text-white">
                <DialogHeader>
                    <DialogTitle className="text-white">Neue Vorlage hochladen</DialogTitle>
                </DialogHeader>

                <div className="space-y-4">
                    <div className="flex gap-2">
                        <Select value={docType} onValueChange={(v) => setDocType(v as DocumentType)}>
                            <SelectTrigger className="w-32 text-white"><SelectValue /></SelectTrigger>
                            <SelectContent className="bg-slate-900 border-slate-700 text-white">
                                <SelectItem value="brd">BRD</SelectItem>
                                <SelectItem value="svd">SVD</SelectItem>
                            </SelectContent>
                        </Select>
                        <Input
                            placeholder="Name (z.B. BRD Standard)"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            className="flex-1 text-white placeholder:text-slate-400"
                        />
                    </div>

                    <div>
                        <label className="block text-sm text-slate-200 mb-1">Word-Vorlage (.docx)</label>
                        <input
                            type="file"
                            accept=".docx"
                            onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
                            className="block w-full text-sm text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded file:border-0 file:bg-slate-800 file:text-white hover:file:bg-slate-700"
                        />
                        {file && (
                            <p className="text-xs text-slate-300 mt-1">
                                <FileText className="w-3 h-3 inline mr-1" />
                                {file.name} ({(file.size / 1024).toFixed(1)} KB)
                            </p>
                        )}
                    </div>

                    {parsing && (
                        <div className="flex items-center gap-2 text-sm text-slate-400">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Platzhalter werden erkannt...
                        </div>
                    )}

                    {placeholders.length > 0 && (
                        <div>
                            <h3 className="text-sm font-medium text-slate-300 mb-2">
                                Erkannte Platzhalter ({placeholders.length})
                            </h3>
                            <PlaceholderEditor value={placeholders} onChange={setPlaceholders} />
                        </div>
                    )}

                    {error && (
                        <div className="p-2 rounded bg-red-500/10 border border-red-500/30 text-red-400 text-xs">
                            {error}
                        </div>
                    )}

                    <div className="flex justify-end gap-2 pt-2 border-t border-slate-700">
                        <Button variant="outline" onClick={() => { reset(); setOpen(false); }} disabled={creating} className="border-slate-600 text-slate-200 hover:bg-slate-800 hover:text-white">
                            Abbrechen
                        </Button>
                        <Button onClick={handleSubmit} disabled={creating || parsing || !file || !name.trim()}>
                            {creating && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                            Speichern
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
