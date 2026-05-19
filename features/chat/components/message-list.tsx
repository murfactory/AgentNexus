"use client";
import { useEffect, useRef, useState } from "react";
import { Wrench, ChevronDown, ChevronRight, AlertTriangle, CheckCircle2 } from "lucide-react";
import { useChatStore, type ChatMessageView } from "../lib/chat-store";

export function MessageList() {
    const { messages, streaming } = useChatStore();
    const bottomRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages, streaming]);

    return (
        <div className="px-4 py-6 space-y-4">
            {messages.map((m) => (
                <MessageBubble key={m.id} message={m} />
            ))}
            <div ref={bottomRef} />
        </div>
    );
}

function MessageBubble({ message }: { message: ChatMessageView }) {
    if (message.role === "user") {
        return (
            <div className="flex justify-end">
                <div className="max-w-[80%] rounded-2xl bg-blue-600 text-white px-4 py-2.5 text-sm whitespace-pre-wrap break-words">
                    {message.text}
                </div>
            </div>
        );
    }
    return (
        <div className="flex justify-start">
            <div className="max-w-[88%] space-y-2">
                {message.toolCalls.length > 0 && (
                    <div className="space-y-1.5">
                        {message.toolCalls.map((tc, i) => (
                            <ToolCallCard key={i} toolName={tc.toolName} args={tc.args} result={tc.result} isError={tc.isError} />
                        ))}
                    </div>
                )}
                {message.text && (
                    <div className="rounded-2xl border border-[#2d3136] bg-[#1a1d21] text-gray-100 px-4 py-2.5 text-sm whitespace-pre-wrap break-words">
                        {message.text}
                    </div>
                )}
            </div>
        </div>
    );
}

function ToolCallCard({ toolName, args, result, isError }: { toolName: string; args: unknown; result?: unknown; isError?: boolean }) {
    const [open, setOpen] = useState(false);
    return (
        <div className="rounded-lg border border-[#2d3136] bg-[#0F1419] text-xs">
            <button
                onClick={() => setOpen((v) => !v)}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-gray-300 hover:bg-[#1a1d21]"
            >
                {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                <Wrench className="w-3.5 h-3.5 text-blue-400" />
                <span className="font-mono text-[11px]">{toolName}</span>
                {isError ? <AlertTriangle className="w-3.5 h-3.5 text-red-400 ml-auto" /> : <CheckCircle2 className="w-3.5 h-3.5 text-green-400 ml-auto" />}
            </button>
            {open && (
                <div className="px-3 pb-2 space-y-2 border-t border-[#2d3136] bg-[#0B1120]">
                    {args !== undefined && (
                        <div>
                            <div className="text-[10px] uppercase tracking-wide text-gray-500 mt-1">Args</div>
                            <pre className="text-[11px] text-gray-300 whitespace-pre-wrap break-words font-mono">{safeStringify(args)}</pre>
                        </div>
                    )}
                    {result !== undefined && (
                        <div>
                            <div className="text-[10px] uppercase tracking-wide text-gray-500">Result</div>
                            <pre className="text-[11px] text-gray-300 whitespace-pre-wrap break-words font-mono max-h-72 overflow-y-auto">{safeStringify(result)}</pre>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

function safeStringify(v: unknown): string {
    if (typeof v === "string") return v;
    try { return JSON.stringify(v, null, 2); } catch { return String(v); }
}
