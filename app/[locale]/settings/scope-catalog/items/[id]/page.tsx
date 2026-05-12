import { redirect, notFound } from 'next/navigation';
import { auth } from '@/auth';
import { getUserByEmail } from '@/shared/lib/db/workspace-client';
import { getCatalogTree } from '@/shared/lib/db/projektscoping-client';
import { CatalogItemForm } from '@/features/projektscoping/components/admin/catalog-item-form';
import { PageTitle } from '@/shared/components/page-title';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const session = await auth();
    if (!session?.user?.email) redirect('/api/auth/signin');
    const user = await getUserByEmail(session.user.email);
    if (user?.role !== 'admin') {
        return <div className="p-6 text-zinc-400">Zugriff verweigert.</div>;
    }

    const { id } = await params;
    const itemId = Number(id);
    if (!Number.isFinite(itemId)) notFound();

    for (const region of ['US', 'DE'] as const) {
        const tree = await getCatalogTree(region, true);
        const it = tree.items.find(x => x.id === itemId);
        if (it) {
            return (
                <div className="p-6">
                    <PageTitle title={`Item: ${it.name}`} />
                    <CatalogItemForm item={it} sections={tree.sections} />
                </div>
            );
        }
    }
    notFound();
}
