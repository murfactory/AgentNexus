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
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#2d3136] bg-[#0F1629] px-3 text-sm font-medium text-white/85 transition-colors hover:border-blue-500/50 hover:bg-blue-500/10 hover:text-white focus-visible:outline-none focus-visible:border-blue-500"
            aria-label={t("Back")}
        >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">{t("Back")}</span>
        </Link>
    );
}
