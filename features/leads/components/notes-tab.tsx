"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Textarea } from "@/shared/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { LeadDetail } from "@/features/leads/lib/types";

export function NotesTab({ lead, canEdit }: { lead: LeadDetail; canEdit: boolean }) {
    const t = useTranslations("Leads.notes");
    const [text, setText] = useState(lead.notes_md ?? "");
    const [savedAt, setSavedAt] = useState<Date | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const initialRef = useRef(lead.notes_md ?? "");

    useEffect(() => {
        if (!canEdit) return;
        if (text === initialRef.current) return;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(async () => {
            const res = await fetch(`/api/leads/${lead.id}`, {
                method: "PATCH",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ notes_md: text }),
            });
            if (res.ok) {
                initialRef.current = text;
                setSavedAt(new Date());
            }
        }, 500);
        return () => { if (timer.current) clearTimeout(timer.current); };
    }, [text, lead.id, canEdit]);

    return (
        <Tabs defaultValue="edit">
            <div className="flex items-center justify-between">
                <TabsList>
                    <TabsTrigger value="edit">{t("edit")}</TabsTrigger>
                    <TabsTrigger value="preview">{t("preview")}</TabsTrigger>
                </TabsList>
                {savedAt && (
                    <span className="text-slate-500 text-xs">{t("savedAt", { time: savedAt.toLocaleTimeString() })}</span>
                )}
            </div>
            <TabsContent value="edit">
                <Textarea
                    className="min-h-[400px] font-mono text-sm"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder={t("placeholder")}
                    disabled={!canEdit}
                />
            </TabsContent>
            <TabsContent value="preview">
                <div className="prose prose-invert max-w-none rounded-md border border-[#2d3136] bg-[#1a1d21] p-4 min-h-[400px]">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{text || t("empty")}</ReactMarkdown>
                </div>
            </TabsContent>
        </Tabs>
    );
}
