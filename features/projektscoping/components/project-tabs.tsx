'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

export function ProjectTabs({ projectId }: { projectId: number }) {
    const path = usePathname();
    const t = useTranslations('Projektscoping.tabs');
    const isExport = path.endsWith('/export');
    const isTimeline = path.endsWith('/timeline') && !isExport;
    const isSummary = path.endsWith('/summary') && !isTimeline && !isExport;
    const isMigration = path.endsWith('/migration') && !isSummary && !isTimeline && !isExport;
    const isTechnical = path.endsWith('/technical') && !isMigration && !isSummary && !isTimeline && !isExport;
    const isScope = !isSummary && !isMigration && !isTechnical && !isTimeline && !isExport;
    const cls = (active: boolean) =>
        `border-b-2 px-3 py-2 text-sm transition-colors ${active ? 'border-emerald-400 text-white' : 'border-transparent text-zinc-400 hover:text-zinc-100'}`;

    // Strip locale prefix: paths look like /de/projektscoping/123 — we need to keep the locale for Link href.
    const localeMatch = path.match(/^\/([a-z]{2})\//);
    const locale = localeMatch ? localeMatch[1] : 'de';
    const base = `/${locale}/projektscoping/${projectId}`;

    return (
        <nav className="flex gap-2 border-b border-[#2d3136]" role="tablist">
            <Link href={base} className={cls(isScope)} role="tab" aria-selected={isScope}>{t('scope')}</Link>
            <Link href={`${base}/technical`} className={cls(isTechnical)} role="tab" aria-selected={isTechnical}>{t('technical')}</Link>
            <Link href={`${base}/migration`} className={cls(isMigration)} role="tab" aria-selected={isMigration}>{t('migration')}</Link>
            <Link href={`${base}/summary`} className={cls(isSummary)} role="tab" aria-selected={isSummary}>{t('summary')}</Link>
            <Link href={`${base}/timeline`} className={cls(isTimeline)} role="tab" aria-selected={isTimeline}>{t('timeline')}</Link>
            <Link href={`${base}/export`} className={cls(isExport)} role="tab" aria-selected={isExport}>{t('export')}</Link>
        </nav>
    );
}
