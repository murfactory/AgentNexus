"use client";

import { useEffect, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { Shield, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";

interface TileGuardProps {
    tileKey: string;
    children: React.ReactNode;
}

/**
 * Wraps a page and checks if the current user has access to the given tile.
 * Redirects to landing page with a message if access is denied.
 */
export function TileGuard({ tileKey, children }: TileGuardProps) {
    const router = useRouter();
    const t = useTranslations("Common");
    const [status, setStatus] = useState<"loading" | "granted" | "denied">("loading");

    useEffect(() => {
        // First check session role — admin bypasses tile check
        fetch("/api/auth/session")
            .then(res => res.ok ? res.json() : null)
            .then(session => {
                if (session?.user?.role === "admin") {
                    setStatus("granted");
                    return;
                }
                // Non-admin: check tile permissions from DB
                return fetch("/api/workspace/tile-permissions")
                    .then(res => res.ok ? res.json() : null)
                    .then(data => {
                        if (!data) {
                            setStatus("denied");
                            return;
                        }
                        if (data.role === "admin") {
                            setStatus("granted");
                            return;
                        }
                        if (data.tiles[tileKey] === true) {
                            setStatus("granted");
                        } else {
                            setStatus("denied");
                        }
                    });
            })
            .catch(() => setStatus("denied"));
    }, [tileKey]);

    if (status === "loading") {
        return (
            <div className="min-h-screen bg-[#0B1120] flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-slate-500" />
            </div>
        );
    }

    if (status === "denied") {
        return (
            <div className="min-h-screen bg-[#0B1120] flex items-center justify-center px-4">
                <div className="text-center bg-slate-900/50 border border-slate-800 px-8 py-12 max-w-md">
                    <Shield className="w-12 h-12 mx-auto mb-4 text-slate-600" />
                    <h2 className="text-white font-bold text-lg mb-2">{t("AccessDenied")}</h2>
                    <p className="text-slate-400 text-sm mb-6">
                        {t("ContactAdmin")}
                    </p>
                    <button
                        onClick={() => router.push("/")}
                        className="px-6 py-2 bg-[#009cde] text-white text-sm font-medium hover:bg-[#007eb4] transition-colors"
                    >
                        {t("BackToDashboard")}
                    </button>
                </div>
            </div>
        );
    }

    return <>{children}</>;
}
