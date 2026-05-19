"use client";
import { useRouter } from "next/navigation";
import { MessageSquare, Loader2 } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";

export function OpenInChatButton({ customerSlug, customerName }: { customerSlug: string; customerName: string }) {
    const t = useTranslations("Chat");
    const router = useRouter();
    const [pending, setPending] = useState(false);

    const onClick = async () => {
        if (pending) return;
        setPending(true);
        try {
            const r = await fetch("/api/chat/threads", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    title: `Chat zu ${customerName}`,
                    initialSources: [{ type: "customer", ref: customerSlug }],
                }),
            });
            if (!r.ok) {
                setPending(false);
                return;
            }
            const data = await r.json();
            const threadId = data.thread?.id;
            if (threadId) router.push(`/chat/${threadId}`);
        } catch {
            setPending(false);
        }
    };

    return (
        <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4 flex items-center justify-between gap-4">
            <div>
                <div className="text-sm font-medium text-gray-100">{t("openInChat")}</div>
                <div className="text-xs text-gray-400 mt-0.5">
                    Öffnet einen neuen Chat mit <span className="font-medium">{customerName}</span> als angehängter Quelle.
                </div>
            </div>
            <button
                onClick={onClick}
                disabled={pending}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 text-sm disabled:opacity-50"
            >
                {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquare className="w-4 h-4" />}
                {t("openInChat")}
            </button>
        </div>
    );
}
