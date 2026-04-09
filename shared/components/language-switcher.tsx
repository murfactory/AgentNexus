"use client";

import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";

export function LanguageSwitcher() {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations("Common");

  const toggleLocale = () => {
    const newLocale = locale === "de" ? "en" : "de";
    router.replace(pathname, { locale: newLocale });
  };

  return (
    <button
      onClick={toggleLocale}
      className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900/80 backdrop-blur-md border border-white/10 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/80 transition-colors"
      title={locale === "de" ? t("SwitchToEnglish") : t("SwitchToGerman")}
    >
      <span className={locale === "de" ? "text-white" : "text-slate-500"}>DE</span>
      <span className="text-slate-600">/</span>
      <span className={locale === "en" ? "text-white" : "text-slate-500"}>EN</span>
    </button>
  );
}
