import { ProjectExportPage } from '@/features/projektscoping/components/project-export-page';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <ProjectExportPage projectId={Number(id)} />;
}
