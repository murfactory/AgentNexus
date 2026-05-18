import { ProjectTechnicalPage } from '@/features/projektscoping/components/project-technical-page';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <ProjectTechnicalPage projectId={Number(id)} />;
}
