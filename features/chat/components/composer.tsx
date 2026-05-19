"use client";
import { useState, useRef, useEffect } from "react";
import { Plus, Send, Settings2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useChatStore } from "../lib/chat-store";
import { ModelPicker } from "./model-picker";
import { SourcePickerMenu } from "./source-picker-menu";
import { McpTogglePanel } from "./mcp-toggle-panel";

export function Composer() {
    const t = useTranslations("Chat.composer");
    const { sendMessage, streaming, activeThreadId } = useChatStore();
    const [text, setText] = useState("");
    const [sourceOpen, setSourceOpen] = useState(false);
    const [mcpOpen, setMcpOpen] = useState(false);
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);

    useEffect(() => {
        if (!sourceOpen && !mcpOpen) return;
        const onClickOutside = (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            if (!target.closest("[data-composer-popover]") && !target.closest("[data-composer-trigger]")) {
                setSourceOpen(false);
                setMcpOpen(false);
            }
        };
        window.addEventListener("mousedown", onClickOutside);
        return () => window.removeEventListener("mousedown", onClickOutside);
    }, [sourceOpen, mcpOpen]);

    const onSend = async () => {
        if (!text.trim() || streaming) return;
        const t = text;
        setText("");
        await sendMessage(t);
        textareaRef.current?.focus();
    };

    return (
        <div className="relative rounded-2xl border border-[#2d3136] bg-[#1a1d21]">
            <textarea
                ref={textareaRef}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onSend(); } }}
                rows={2}
                placeholder={t("placeholder")}
                className="w-full bg-transparent outline-none resize-none p-3 text-sm placeholder-gray-500"
                disabled={streaming}
            />
            <div className="flex items-center gap-2 px-2 pb-2">
                <div className="relative" data-composer-trigger>
                    <button
                        onClick={() => { setSourceOpen((v) => !v); setMcpOpen(false); }}
                        className="p-1.5 rounded-full hover:bg-[#2d3136] text-gray-300"
                        aria-label={t("addSource")}
                        title={t("addSource")}
                    >
                        <Plus className="w-4 h-4" />
                    </button>
                    {sourceOpen && <div data-composer-popover><SourcePickerMenu onClose={() => setSourceOpen(false)} /></div>}
                </div>
                <ModelPicker />
                <div className="relative" data-composer-trigger>
                    <button
                        onClick={() => { setMcpOpen((v) => !v); setSourceOpen(false); }}
                        disabled={!activeThreadId}
                        className="p-1.5 rounded-full hover:bg-[#2d3136] text-gray-300 disabled:opacity-50 disabled:cursor-not-allowed"
                        aria-label={t("mcpToggle")}
                        title={t("mcpToggle")}
                    >
                        <Settings2 className="w-4 h-4" />
                    </button>
                    {mcpOpen && <div data-composer-popover><McpTogglePanel onClose={() => setMcpOpen(false)} /></div>}
                </div>
                <div className="flex-1" />
                <button
                    onClick={onSend}
                    disabled={!text.trim() || streaming}
                    className="p-1.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40 disabled:cursor-not-allowed"
                    aria-label={t("send")}
                    title={t("send")}
                >
                    <Send className="w-4 h-4" />
                </button>
            </div>
        </div>
    );
}
