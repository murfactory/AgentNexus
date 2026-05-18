'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

export function ProjectTabs({ projectId }: { projectId: number }) {
    const path = usePathname();
    const t = useTranslations('Projektscoping.tabs');
    const isTechnical = path.endsWith('/technical');
    const cls = (active: boolean) =>
        `border-b-2 px-3 py-2 text-sm transition-colors ${active ? 'border-emerald-400 text-white' : 'border-transparent text-zinc-400 hover:text-zinc-100'}`;

    // Strip locale prefix: paths look like /de/projektscoping/123 — we need to keep the locale for Link href.
    const localeMatch = path.match(/^\/([a-z]{2})\//);
    const locale = localeMatch ? localeMatch[1] : 'de';
    const base = `/${locale}/projektscoping/${projectId}`;

    return (
        <nav className="flex gap-2 border-b border-[#2d3136]" role="tablist">
            <Link href={base} className={cls(!isTechnical)} role="tab" aria-selected={!isTechnical}>{t('scope')}</Link>
            <Link href={`${base}/technical`} className={cls(isTechnical)} role="tab" aria-selected={isTechnical}>{t('technical')}</Link>
        </nav>
    );
}
