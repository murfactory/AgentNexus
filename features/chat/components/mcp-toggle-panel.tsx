"use client";
import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { useChatStore } from "../lib/chat-store";

export function McpTogglePanel({ onClose }: { onClose: () => void }) {
    const t = useTranslations("Chat.mcp");
    const { availableMcpServers, activeMcpServers, loadAvailableMcpServers, toggleMcpServer, activeThreadId } = useChatStore();

    useEffect(() => { loadAvailableMcpServers(); }, [loadAvailableMcpServers]);

    const activeIds = new Set(activeMcpServers.map((m) => m.id));

    return (
        <div className="absolute bottom-full right-0 mb-2 w-72 rounded-xl border border-[#2d3136] bg-[#0F1419] shadow-xl z-20">
            <div className="px-3 py-2 border-b border-[#2d3136] text-xs font-semibold text-gray-300">{t("title")}</div>
            <div className="px-3 py-2 text-[11px] text-gray-500 border-b border-[#2d3136]">{t("nexusAlwaysOn")}</div>
            <div className="max-h-64 overflow-y-auto py-1">
                {availableMcpServers.length === 0 && (
                    <div className="px-3 py-4 text-xs text-gray-500 text-center">{t("noServers")}</div>
                )}
                {availableMcpServers.map((s) => {
                    const checked = activeIds.has(s.id);
                    return (
                        <label key={s.id} className={`flex items-start gap-2 px-3 py-2 text-sm text-gray-200 cursor-pointer hover:bg-[#1a1d21] ${!activeThreadId ? "opacity-50 cursor-not-allowed" : ""}`}>
                            <input
                                type="checkbox"
                                checked={checked}
                                disabled={!activeThreadId}
                                onChange={(e) => toggleMcpServer(s.id, e.target.checked)}
                                className="mt-1 accent-blue-500"
                            />
                            <span>
                                <div className="font-medium">{s.name}</div>
                                <div className="text-[10px] text-gray-500">{s.key} · {s.transport}</div>
                            </span>
                        </label>
                    );
                })}
            </div>
            <div className="border-t border-[#2d3136] px-3 py-2 text-right">
                <button onClick={onClose} className="text-xs text-blue-400 hover:text-blue-300">Schließen</button>
            </div>
        </div>
    );
}
