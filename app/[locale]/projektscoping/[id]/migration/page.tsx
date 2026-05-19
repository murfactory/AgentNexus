import { ProjectMigrationPage } from '@/features/projektscoping/components/project-migration-page';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <ProjectMigrationPage projectId={Number(id)} />;
}
