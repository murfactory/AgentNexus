import { ProjectList } from '@/features/projektscoping/components/project-list';
import { PageTitle } from '@/shared/components/page-title';
import { getTranslations } from 'next-intl/server';

export default async function ProjektscopingPage() {
    const t = await getTranslations('Projektscoping');
    return (
        <div className="p-6">
            <PageTitle title={t('pageTitle')} />
            <ProjectList />
        </div>
    );
}
