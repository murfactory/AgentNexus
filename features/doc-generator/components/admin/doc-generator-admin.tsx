"use client";

import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { TemplateList } from "./template-list";
import { TemplateUploadDialog } from "./template-upload-dialog";
import type { DocTemplate } from "../../lib/types";

export function DocGeneratorAdmin() {
    const [templates, setTemplates] = useState<DocTemplate[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const load = async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch("/api/doc-generator/templates");
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                setError(data.error ?? "Fehler beim Laden");
                return;
            }
            setTemplates(await res.json());
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : "Netzwerkfehler");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(); }, []);

    return (
        <div className="min-h-screen bg-[#020617] text-white">
            <header className="sticky top-0 z-10 border-b border-slate-700 bg-slate-950/95 backdrop-blur-sm">
                <div className="max-w-4xl mx-auto px-6 py-4 flex items-center gap-3">
                    <Link href="/doc-generator">
                        <Button variant="ghost" size="icon" className="text-slate-300 hover:text-white"><ArrowLeft className="w-5 h-5" /></Button>
                    </Link>
                    <div className="flex-1">
                        <h1 className="text-xl font-bold text-white">Vorlagen-Verwaltung</h1>
                        <p className="text-xs text-slate-300">BRD- und SVD-Vorlagen mit Platzhaltern hochladen</p>
                    </div>
                    <TemplateUploadDialog onCreated={(t) => setTemplates((prev) => [...prev, t])} />
                </div>
            </header>

            <main className="max-w-4xl mx-auto px-6 py-6">
                {loading ? (
                    <div className="flex items-center justify-center py-16 text-slate-300">
                        <Loader2 className="w-5 h-5 animate-spin mr-2" />
                        Lade Vorlagen...
                    </div>
                ) : error ? (
                    <div className="p-4 rounded bg-red-500/10 border border-red-500/30 text-red-400">
                        {error}
                    </div>
                ) : (
                    <TemplateList
                        templates={templates}
                        onDeleted={(id) => setTemplates((prev) => prev.filter((t) => t.id !== id))}
                    />
                )}
            </main>
        </div>
    );
}
