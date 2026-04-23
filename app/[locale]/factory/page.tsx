import { redirect } from 'next/navigation';

/**
 * Permanent redirect from the legacy /factory route to the new /swarm route.
 * Keeps any bookmark / cached link working.
 */
export default async function FactoryRedirect({
    params,
}: {
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    redirect(`/${locale}/swarm`);
}
