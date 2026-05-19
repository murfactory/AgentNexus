"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil, Trash2, MessageSquare } from "lucide-react";
import { useTranslations } from "next-intl";
import { useChatStore, type ChatThreadSummary } from "../lib/chat-store";

export function ThreadSidebar({ activeThreadId }: { activeThreadId: string | null }) {
    const router = useRouter();
    const t = useTranslations("Chat");
    const tGroups = useTranslations("Chat.groups");
    const tThread = useTranslations("Chat.thread");
    const { threads, threadsLoaded, loadThreads, createThread, deleteThread, renameThread } = useChatStore();

    useEffect(() => { if (!threadsLoaded) loadThreads(); }, [threadsLoaded, loadThreads]);

    const groups = groupThreadsByDate(threads);

    return (
        <aside className="w-64 shrink-0 flex flex-col border-r border-[#2d3136] bg-[#0F1419]">
            <div className="p-2 border-b border-[#2d3136]">
                <button
                    onClick={async () => {
                        const id = await createThread();
                        router.push(`/chat/${id}`);
                    }}
                    className="w-full flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 text-sm font-medium"
                >
                    <Plus className="w-4 h-4" />{t("newChat")}
                </button>
            </div>
            <div className="flex-1 overflow-y-auto py-2">
                {threads.length === 0 && (
                    <div className="px-4 py-8 text-xs text-gray-500 text-center">{t("noThreads")}</div>
                )}
                {groups.map((group) => (
                    <div key={group.key} className="mb-2">
                        <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-gray-500">{tGroups(group.key)}</div>
                        {group.threads.map((th) => (
                            <div key={th.id} className={`group flex items-center gap-2 px-2 mx-1 rounded-md text-sm cursor-pointer ${activeThreadId === th.id ? "bg-[#1a1d21] text-white" : "text-gray-300 hover:bg-[#1a1d21]"}`}>
                                <button
                                    onClick={() => router.push(`/chat/${th.id}`)}
                                    className="flex-1 flex items-center gap-2 py-2 min-w-0 text-left"
                                >
                                    <MessageSquare className="w-3.5 h-3.5 shrink-0 text-gray-500" />
                                    <span className="truncate">{th.title || tThread("untitled")}</span>
                                </button>
                                <button
                                    onClick={async () => {
                                        const newTitle = window.prompt(tThread("renamePrompt"), th.title ?? "");
                                        if (newTitle && newTitle.trim()) await renameThread(th.id, newTitle.trim());
                                    }}
                                    className="opacity-0 group-hover:opacity-100 text-gray-500 hover:text-gray-200 p-1"
                                    aria-label={tThread("rename")}
                                >
                                    <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                    onClick={async () => {
                                        if (window.confirm(tThread("deleteConfirm"))) {
                                            await deleteThread(th.id);
                                            if (activeThreadId === th.id) router.push("/chat");
                                        }
                                    }}
                                    className="opacity-0 group-hover:opacity-100 text-gray-500 hover:text-red-400 p-1"
                                    aria-label={tThread("delete")}
                                >
                                    <Trash2 className="w-3 h-3" />
                                </button>
                            </div>
                        ))}
                    </div>
                ))}
            </div>
        </aside>
    );
}

type GroupKey = "today" | "yesterday" | "thisWeek" | "older";

function groupThreadsByDate(threads: ChatThreadSummary[]): Array<{ key: GroupKey; threads: ChatThreadSummary[] }> {
    const buckets: Record<GroupKey, ChatThreadSummary[]> = { today: [], yesterday: [], thisWeek: [], older: [] };
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const oneDayMs = 86_400_000;
    for (const t of threads) {
        const ts = new Date(t.last_message_at ?? t.created_at).getTime();
        if (ts >= startOfDay) buckets.today.push(t);
        else if (ts >= startOfDay - oneDayMs) buckets.yesterday.push(t);
        else if (ts >= startOfDay - 7 * oneDayMs) buckets.thisWeek.push(t);
        else buckets.older.push(t);
    }
    return (["today", "yesterday", "thisWeek", "older"] as GroupKey[])
        .filter((k) => buckets[k].length > 0)
        .map((k) => ({ key: k, threads: buckets[k] }));
}
