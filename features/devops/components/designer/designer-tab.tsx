"use client";

import { useState } from "react";
import { DesignerSessionsSidebar } from "./designer-sessions-sidebar";
import { DesignerChatPanel } from "./designer-chat-panel";
import { DesignerPreviewPanel } from "./designer-preview-panel";
import { extractTestCasesBlock, parsePartialTestCases } from "../../lib/designer-output-parser";
import type { TestCase } from "../../lib/test-case-types";

export function DesignerTab() {
    const [activeId, setActiveId] = useState<string | null>(null);
    const [testCases, setTestCases] = useState<TestCase[]>([]);

    function onAssistantStream(fullText: string) {
        const block = extractTestCasesBlock(fullText);
        if (!block) return;
        const parsed = parsePartialTestCases(block);
        if (parsed.length > 0) setTestCases(parsed);
    }

    function onAssistantDone() {
        // No-op — last stream tick already populated testCases.
    }

    return (
        <div className="flex h-[calc(100vh-3.5rem-2.5rem-7rem)] overflow-hidden rounded-md border border-[#2d3136]">
            <DesignerSessionsSidebar
                activeId={activeId}
                onSelect={(id) => { setActiveId(id || null); setTestCases([]); }}
            />
            <div className="flex flex-1 divide-x divide-[#2d3136]">
                <div className="flex-1">
                    {activeId ? (
                        <DesignerChatPanel
                            sessionId={activeId}
                            onAssistantStream={onAssistantStream}
                            onAssistantDone={onAssistantDone}
                        />
                    ) : (
                        <div className="flex h-full items-center justify-center text-sm text-slate-500">
                            Wähle links eine Session oder lege eine neue an.
                        </div>
                    )}
                </div>
                <div className="flex-1">
                    <DesignerPreviewPanel testCases={testCases} onUpdate={setTestCases} />
                </div>
            </div>
        </div>
    );
}
