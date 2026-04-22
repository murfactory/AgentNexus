import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { LeadsDashboard } from "@/features/leads/components/leads-dashboard";
import { PageTitle } from "@/shared/components/page-title";
import { getTranslations } from "next-intl/server";

export default async function LeadsPage() {
    const session = await auth();
    if (!session?.user?.email && process.env.SKIP_AUTH !== "true") {
        redirect("/api/auth/signin?callbackUrl=/leads");
    }
    const t = await getTranslations("Leads");
    return (
        <>
            <PageTitle title={t("title")} />
            <div className="p-6">
                <LeadsDashboard />
            </div>
        </>
    );
}
