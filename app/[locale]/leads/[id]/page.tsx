import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { LeadDetail } from "@/features/leads/components/lead-detail";
import { PageTitle } from "@/shared/components/page-title";
import { getTranslations } from "next-intl/server";

export default async function LeadDetailPage({ params }: { params: Promise<{ id: string; locale: string }> }) {
    const session = await auth();
    if (!session?.user?.email && process.env.SKIP_AUTH !== "true") {
        redirect("/api/auth/signin?callbackUrl=/leads");
    }
    const { id } = await params;
    const t = await getTranslations("Leads");
    return (
        <>
            <PageTitle title={t("title")} />
            <div className="p-6">
                <LeadDetail leadId={id} />
            </div>
        </>
    );
}
