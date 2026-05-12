import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { getUserByEmail } from '@/shared/lib/db/workspace-client';
import { CatalogOverview } from '@/features/projektscoping/components/admin/catalog-overview';
import { PageTitle } from '@/shared/components/page-title';
import { getTranslations } from 'next-intl/server';

export default async function Page() {
    const session = await auth();
    if (!session?.user?.email) redirect('/api/auth/signin');
    const user = await getUserByEmail(session.user.email);
    const t = await getTranslations('Projektscoping.admin');
    if (user?.role !== 'admin') {
        return <div className="p-6 text-zinc-400">{t('pageTitle')} — Zugriff verweigert.</div>;
    }
    return (
        <div className="p-6">
            <PageTitle title={t('pageTitle')} />
            <CatalogOverview />
        </div>
    );
}
