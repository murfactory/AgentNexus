"use client";
import { useTranslations } from "next-intl";
import { useChatStore } from "../lib/chat-store";
import { MessageList } from "./message-list";
import { Composer } from "./composer";
import { SourceChip } from "./source-chip";

export function ThreadView() {
    const t = useTranslations("Chat");
    const { activeThreadId, sources, removeSource, error } = useChatStore();

    if (!activeThreadId) {
        return (
            <div className="flex-1 flex flex-col items-center justify-center px-6">
                <h1 className="text-3xl font-light text-gray-200 mb-3 text-center">{t("empty.title")}</h1>
                <p className="text-sm text-gray-500 max-w-md text-center mb-8">{t("empty.hint")}</p>
                <div className="w-full max-w-2xl">
                    <Composer />
                </div>
            </div>
        );
    }

    return (
        <div className="flex-1 flex flex-col min-h-0">
            <div className="px-4 py-2 border-b border-[#2d3136] flex gap-1.5 flex-wrap items-center min-h-[48px]">
                {sources.length === 0 ? (
                    <span className="text-xs text-gray-500">{t("empty.hint")}</span>
                ) : (
                    sources.map((s) => (
                        <SourceChip key={s.id} source={s} onRemove={() => removeSource(s.id)} />
                    ))
                )}
            </div>
            <div className="flex-1 overflow-y-auto"><MessageList /></div>
            {error && <div className="px-4 py-2 text-xs text-red-400 border-t border-[#2d3136]">⚠ {error}</div>}
            <div className="border-t border-[#2d3136] p-4">
                <div className="max-w-3xl mx-auto"><Composer /></div>
            </div>
        </div>
    );
}
