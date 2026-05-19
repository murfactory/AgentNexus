import { ProjectTimelinePage } from '@/features/projektscoping/components/project-timeline-page';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <ProjectTimelinePage projectId={Number(id)} />;
}
