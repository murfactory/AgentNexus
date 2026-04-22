import { KanbanBoard } from "@/features/dev-board/components/kanban-board";
import { TileGuard } from "@/shared/components/tile-guard";
import { PageTitle } from "@/shared/components/page-title";
import { getTranslations } from "next-intl/server";

export default async function DevBoardPage() {
    const t = await getTranslations();

    return (
        <TileGuard tileKey="dev-board">
            <PageTitle title={t("DevBoard.title")} />
            <div className="relative flex-1 text-slate-200">
                {/* Background Elements */}
                <div className="absolute inset-0 -z-5 bg-gradient-to-r from-cyan-900/10 via-blue-900/10 to-purple-900/10 blur-3xl" />

                <main className="w-full px-6 pt-10 pb-12">
                    <div className="mb-8">
                        <h1 className="mb-1 text-3xl font-bold text-white">{t("DevBoard.title")}</h1>
                        <p className="text-slate-400">{t("DevBoard.subtitle")}</p>
                    </div>

                    <KanbanBoard />
                </main>
            </div>
        </TileGuard>
    );
}
