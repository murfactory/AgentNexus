// features/al-app-factory/components/save-indicator.tsx
"use client";

import { useTranslations } from "next-intl";
import { Check, Loader2, AlertCircle } from "lucide-react";

export type SaveStatus = "saved" | "saving" | "error";

export function SaveIndicator({ status }: { status: SaveStatus }) {
    const t = useTranslations("ALAppFactory.save");
    return (
        <div className="absolute bottom-4 right-6 z-20 pointer-events-none">
            <div className="flex items-center gap-1.5 text-[10px] text-white/40 bg-slate-950/80 backdrop-blur px-2 py-1 rounded-full border border-white/5">
                {status === "saved" && <><Check className="w-3 h-3 text-emerald-400" /> {t("saved")}</>}
                {status === "saving" && <><Loader2 className="w-3 h-3 animate-spin" /> {t("saving")}</>}
                {status === "error" && <><AlertCircle className="w-3 h-3 text-red-400" /> {t("error")}</>}
            </div>
        </div>
    );
}
