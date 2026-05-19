"use client";
import { useEffect } from "react";
import { usePageTitle } from "@/shared/components/page-title";
import { useChatStore } from "../lib/chat-store";
import { ThreadSidebar } from "./thread-sidebar";
import { ThreadView } from "./thread-view";

export function ChatPage({ activeThreadId }: { activeThreadId: string | null }) {
    usePageTitle("Chat");
    const { loadThread, clearActive } = useChatStore();

    useEffect(() => {
        if (activeThreadId) loadThread(activeThreadId);
        else clearActive();
    }, [activeThreadId, loadThread, clearActive]);

    return (
        <div className="flex h-[calc(100vh-3.5rem-2.5rem)] bg-[#0B1120] text-gray-200">
            <ThreadSidebar activeThreadId={activeThreadId} />
            <ThreadView />
        </div>
    );
}
