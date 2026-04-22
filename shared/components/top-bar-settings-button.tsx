"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Settings as SettingsIcon } from "lucide-react";
import { useTranslations } from "next-intl";

export function TopBarSettingsButton({ isAdmin }: { isAdmin: boolean }) {
    const params = useParams<{ locale: string }>();
    const locale = params?.locale ?? "de";
    const t = useTranslations("Common");

    if (!isAdmin) return null;

    return (
        <Link
            href={`/${locale}/settings`}
            className="flex items-center gap-1.5 rounded-md border border-[#2d3136] bg-slate-900/60 px-2.5 py-1.5 text-xs text-gray-300 transition-colors hover:bg-slate-800/80 hover:text-white"
            aria-label={t("Settings")}
        >
            <SettingsIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t("Settings")}</span>
        </Link>
    );
}
