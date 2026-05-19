"use client";
import { useEffect, useState, useRef } from "react";
import { Building2, FolderGit2, Upload, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useChatStore } from "../lib/chat-store";

export function SourcePickerMenu({ onClose }: { onClose: () => void }) {
    const t = useTranslations("Chat.sources");
    const {
        availableCustomers, availableRepos,
        loadAvailableCustomers, loadAvailableRepos,
        addSource, uploadFile,
    } = useChatStore();
    const [view, setView] = useState<"root" | "customer" | "repo">("root");
    const [query, setQuery] = useState("");
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
        if (view === "customer") loadAvailableCustomers();
        if (view === "repo") loadAvailableRepos();
    }, [view, loadAvailableCustomers, loadAvailableRepos]);

    const onFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files ?? []);
        for (const f of files) {
            await uploadFile(f);
        }
        e.target.value = "";
        onClose();
    };

    const filteredCustomers = availableCustomers.filter(
        (c) => !query || c.name.toLowerCase().includes(query.toLowerCase()) || c.slug.toLowerCase().includes(query.toLowerCase()),
    );
    const filteredRepos = availableRepos.filter(
        (r) => !query || r.name.toLowerCase().includes(query.toLowerCase()) || r.key.toLowerCase().includes(query.toLowerCase()),
    );

    return (
        <div className="absolute bottom-full left-0 mb-2 w-72 rounded-xl border border-[#2d3136] bg-[#0F1419] shadow-xl z-20 overflow-hidden">
            {view === "root" && (
                <div className="py-1">
                    <button onClick={() => setView("customer")} className="w-full flex items-center justify-between gap-3 px-3 py-2 text-sm text-gray-200 hover:bg-[#1a1d21]">
                        <span className="flex items-center gap-2"><Building2 className="w-4 h-4 text-blue-400" />{t("customer")}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-gray-500" />
                    </button>
                    <button onClick={() => setView("repo")} className="w-full flex items-center justify-between gap-3 px-3 py-2 text-sm text-gray-200 hover:bg-[#1a1d21]">
                        <span className="flex items-center gap-2"><FolderGit2 className="w-4 h-4 text-blue-400" />{t("repo")}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-gray-500" />
                    </button>
                    <button onClick={() => fileInputRef.current?.click()} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-200 hover:bg-[#1a1d21]">
                        <Upload className="w-4 h-4 text-blue-400" />{t("file")}
                    </button>
                    <input ref={fileInputRef} type="file" multiple onChange={onFileChange} className="hidden"
                        accept="application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,text/csv,image/png,image/jpeg,image/webp" />
                </div>
            )}
            {(view === "customer" || view === "repo") && (
                <div>
                    <div className="p-2 border-b border-[#2d3136]">
                        <input
                            autoFocus
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder={view === "customer" ? t("pickCustomer") : t("pickRepo")}
                            className="w-full bg-[#1a1d21] border border-[#2d3136] rounded px-2 py-1 text-sm text-gray-200 outline-none focus:border-blue-500"
                        />
                    </div>
                    <div className="max-h-64 overflow-y-auto">
                        {view === "customer" && filteredCustomers.length === 0 && (
                            <div className="px-3 py-4 text-xs text-gray-500 text-center">{t("noCustomers")}</div>
                        )}
                        {view === "customer" && filteredCustomers.map((c) => (
                            <button key={c.slug}
                                onClick={async () => { await addSource("customer", c.slug); onClose(); }}
                                className="w-full text-left px-3 py-2 text-sm text-gray-200 hover:bg-[#1a1d21]">
                                <div className="flex items-center gap-2">
                                    <Building2 className="w-3.5 h-3.5 text-blue-400" />
                                    <span className="truncate">{c.name}</span>
                                    {c.is_shared && <span className="text-[10px] text-gray-500 ml-auto">shared</span>}
                                </div>
                            </button>
                        ))}
                        {view === "repo" && filteredRepos.length === 0 && (
                            <div className="px-3 py-4 text-xs text-gray-500 text-center">{t("noRepos")}</div>
                        )}
                        {view === "repo" && filteredRepos.map((r) => (
                            <button key={r.id}
                                onClick={async () => { await addSource("repo", r.id); onClose(); }}
                                className="w-full text-left px-3 py-2 text-sm text-gray-200 hover:bg-[#1a1d21]">
                                <div className="flex items-center gap-2">
                                    <FolderGit2 className="w-3.5 h-3.5 text-blue-400" />
                                    <span className="truncate">{r.name}</span>
                                    <span className="text-[10px] text-gray-500 ml-auto">{r.kind}</span>
                                </div>
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
