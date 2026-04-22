import { DevOpsDashboard } from "@/features/devops/components/devops-dashboard";
import { TileGuard } from "@/shared/components/tile-guard";
import { PageTitle } from "@/shared/components/page-title";
import { getTranslations } from "next-intl/server";

export default async function DevOpsPage() {
    const t = await getTranslations();

    return (
        <TileGuard tileKey="devops">
            <PageTitle title={t("DevOps.title")} />
            <div className="relative flex-1 text-slate-200">
                {/* Background Elements */}
                <div className="absolute inset-0 -z-5 bg-gradient-to-r from-cyan-900/10 via-blue-900/10 to-purple-900/10 blur-3xl" />

                <main className="px-6 pt-10 pb-12">
                    <div className="mb-8">
                        <h1 className="mb-1 text-3xl font-bold text-white">{t("DevOps.title")}</h1>
                        <p className="text-slate-400">{t("DevOps.subtitle")}</p>
                    </div>

                    <DevOpsDashboard />
                </main>
            </div>
        </TileGuard>
    );
}
