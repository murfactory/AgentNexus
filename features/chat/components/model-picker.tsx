"use client";
import { AVAILABLE_MODELS, CLIENT_DEFAULT_MODEL, LEGACY_MODEL_ID } from "@/shared/config/models";
import { useChatStore } from "../lib/chat-store";

export function ModelPicker() {
    const { activeMeta, setThreadModel, activeThreadId } = useChatStore();
    const current = activeMeta?.model && activeMeta.model !== LEGACY_MODEL_ID
        ? AVAILABLE_MODELS.find((m) => m.value === activeMeta.model)?.value ?? CLIENT_DEFAULT_MODEL
        : CLIENT_DEFAULT_MODEL;
    return (
        <select
            value={current}
            disabled={!activeThreadId}
            onChange={(e) => setThreadModel(e.target.value)}
            className="bg-transparent text-xs text-gray-300 border border-[#2d3136] rounded-md px-2 py-1 hover:border-[#3d4146] disabled:opacity-50 disabled:cursor-not-allowed"
            aria-label="Modell"
        >
            {AVAILABLE_MODELS.map((m) => (
                <option key={m.value} value={m.value} className="bg-[#1a1d21]">
                    {m.label}
                </option>
            ))}
        </select>
    );
}
