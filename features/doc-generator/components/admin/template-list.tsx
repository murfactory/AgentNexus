"use client";

import { useState } from "react";
import { FileText, ClipboardCheck, Trash2, Download, Loader2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import type { DocTemplate } from "../../lib/types";

interface Props {
    templates: DocTemplate[];
    onDeleted: (id: string) => void;
}

export function TemplateList({ templates, onDeleted }: Props) {
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const handleDelete = async (id: string, name: string) => {
        if (!confirm(`Vorlage "${name}" wirklich löschen?`)) return;
        setDeletingId(id);
        setError(null);
        try {
            const res = await fetch(`/api/doc-generator/templates/${id}`, { method: "DELETE" });
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                setError(data.error ?? "Löschen fehlgeschlagen");
                return;
            }
            onDeleted(id);
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : "Netzwerkfehler");
        } finally {
            setDeletingId(null);
        }
    };

    const grouped = {
        brd: templates.filter((t) => t.documentType === "brd"),
        svd: templates.filter((t) => t.documentType === "svd"),
    };

    return (
        <div className="space-y-6">
            {error && (
                <div className="p-2 rounded bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
                    {error}
                </div>
            )}

            {(["brd", "svd"] as const).map((type) => (
                <section key={type}>
                    <div className="flex items-center gap-2 mb-3">
                        {type === "brd" ? <FileText className="w-4 h-4 text-rose-400" /> : <ClipboardCheck className="w-4 h-4 text-emerald-400" />}
                        <h2 className="font-semibold text-white">
                            {type === "brd" ? "Business Requirements Documents" : "Solution Verification Documents"}
                        </h2>
                        <Badge variant="outline" className="text-xs">{grouped[type].length}</Badge>
                    </div>

                    {grouped[type].length === 0 ? (
                        <p className="text-sm text-slate-200">Noch keine {type.toUpperCase()}-Vorlagen vorhanden. Klick rechts oben auf <span className="font-medium">„Vorlage hochladen"</span>.</p>
                    ) : (
                        <div className="space-y-2">
                            {grouped[type].map((t) => (
                                <div key={t.id} className="flex items-center gap-3 p-3 rounded-lg border border-slate-700 bg-slate-900/40">
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm font-medium text-white truncate">{t.name}</p>
                                        <p className="text-xs text-slate-300 truncate">
                                            {t.fileName} · {t.placeholders.length} Platzhalter · erstellt von {t.createdBy}
                                        </p>
                                    </div>
                                    <a
                                        href={`/api/doc-generator/templates/${t.id}?file=1`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        <Button variant="ghost" size="icon" title="Herunterladen">
                                            <Download className="w-4 h-4" />
                                        </Button>
                                    </a>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        onClick={() => handleDelete(t.id, t.name)}
                                        disabled={deletingId === t.id}
                                        title="Löschen"
                                    >
                                        {deletingId === t.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                                    </Button>
                                </div>
                            ))}
                        </div>
                    )}
                </section>
            ))}
        </div>
    );
}
