import { ProjectSummaryPage } from '@/features/projektscoping/components/project-summary-page';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <ProjectSummaryPage projectId={Number(id)} />;
}
