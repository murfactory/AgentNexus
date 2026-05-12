import { ProjectDetailPage } from '@/features/projektscoping/components/project-detail-page';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <ProjectDetailPage projectId={Number(id)} />;
}
