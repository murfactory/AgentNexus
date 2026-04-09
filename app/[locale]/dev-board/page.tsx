import { KanbanBoard } from "@/features/dev-board/components/kanban-board";
import { UserBadge } from "@/shared/components/user-badge";
import { TileGuard } from "@/shared/components/tile-guard";
import { ArrowLeft, Settings } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";

export default async function DevBoardPage() {
    const t = await getTranslations();

    return (
        <TileGuard tileKey="dev-board">
        <div className="min-h-screen bg-[#0B1120] relative text-slate-200">
            {/* Background Elements */}
            <div className="absolute inset-0 bg-gradient-to-r from-cyan-900/10 via-blue-900/10 to-purple-900/10 blur-3xl -z-5" />

            <UserBadge />

            <main className="container mx-auto pt-10 px-4 pb-12">
                <div className="mb-8 flex items-center gap-6">
                    <Link
                        href="/"
                        className="flex items-center gap-2 p-2 bg-slate-900/80 backdrop-blur-md rounded-full border border-white/10 text-sm text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                    >
                        <ArrowLeft className="h-5 w-5" />
                    </Link>
                    <div>
                        <h1 className="text-3xl font-bold text-white mb-1">{t("DevBoard.title")}</h1>
                        <p className="text-slate-400">{t("DevBoard.subtitle")}</p>
                    </div>
                </div>

                <div className="absolute top-6 right-6 z-50">
                    <Link href="/settings">
                        <button className="flex items-center gap-2 px-4 py-2 rounded-full bg-slate-900/50 border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800 hover:border-slate-500 transition-all text-sm font-medium backdrop-blur-sm">
                            <Settings className="w-4 h-4" />
                            <span>{t("Common.ConfigureSystem")}</span>
                        </button>
                    </Link>
                </div>

                <KanbanBoard />
            </main>
        </div>
        </TileGuard>
    );
}
