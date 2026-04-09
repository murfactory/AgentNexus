"use client";

import { useState, useRef, useEffect } from "react";
import { User, LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "@/shared/components/language-switcher";

interface UserMenuProps {
    user: {
        name?: string | null;
        email?: string | null;
        image?: string | null;
    };
    onSignOut: () => Promise<void>;
}

export function UserMenu({ user, onSignOut }: UserMenuProps) {
    const [isOpen, setIsOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    const t = useTranslations("Common");

    // Close when clicking outside
    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    return (
        <div className="absolute top-6 left-6 z-50 flex items-center gap-2" ref={menuRef}>
            <button
                onClick={() => setIsOpen(!isOpen)}
                className="flex items-center gap-3 bg-slate-900/80 backdrop-blur-md rounded-full border border-white/10 pr-4 pl-1 py-1 hover:bg-slate-800/80 transition-colors"
            >
                <div className="h-8 w-8 rounded-full bg-cyan-500/20 flex items-center justify-center border border-cyan-500/30 overflow-hidden">
                    {user.image ? (
                        <img
                            src={user.image}
                            alt={user.name || "User"}
                            className="h-full w-full object-cover"
                        />
                    ) : (
                        <User className="h-4 w-4 text-cyan-400" />
                    )}
                </div>
                <div className="flex flex-col text-left">
                    <span className="text-xs font-medium text-white leading-none">
                        {user.name || t("UnknownUser")}
                    </span>
                    <span className="text-[10px] text-gray-400 leading-none mt-1">
                        {user.email}
                    </span>
                    <div className="flex items-center gap-1.5 mt-1">
                        <div className="h-1.5 w-1.5 rounded-full bg-green-500 animate-pulse"></div>
                        <span className="text-[10px] text-green-400 font-medium">{t("AzureConnected")}</span>
                    </div>
                </div>
            </button>

            <LanguageSwitcher />

            {/* Menu dropdown */}
            {isOpen && (
                <div className="absolute top-full left-0 mt-2 w-48 bg-slate-900 border border-white/10 rounded-lg shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                    <div className="p-2 border-b border-white/5">
                        <p className="text-xs text-gray-400 px-2 py-1">{t("SignedInAs")}</p>
                        <p className="text-sm text-white font-medium px-2 truncate">{user.name}</p>
                    </div>

                    <div className="p-1">
                        <button
                            onClick={() => onSignOut()}
                            className="w-full text-left flex items-center gap-2 px-2 py-2 text-sm text-red-400 hover:bg-red-500/10 hover:text-red-300 rounded-md transition-colors"
                        >
                            <LogOut className="h-4 w-4" />
                            {t("SignOut")}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
