"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";

export function TopBarBackButton() {
    const pathname = usePathname() || "/";
    const t = useTranslations("Common");

    const segments = pathname.split("/").filter(Boolean);

    // Locale root (/de or /en) or shorter — no back button.
    if (segments.length <= 1) return null;

    const parent = "/" + segments.slice(0, -1).join("/");

    return (
        <Link
            href={parent}
            className="flex items-center gap-1.5 rounded-md border border-[#2d3136] bg-slate-900/60 px-2.5 py-1.5 text-xs text-gray-300 transition-colors hover:bg-slate-800/80 hover:text-white"
            aria-label={t("Back")}
        >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t("Back")}</span>
        </Link>
    );
}
