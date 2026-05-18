import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { McpAccessToggle } from "@/features/settings/components/mcp-access-toggle";
import { PageTitle } from "@/shared/components/page-title";
import { Settings } from "lucide-react";

export default async function SettingsPage() {
    const session = await auth();
    if (!session?.user?.email) redirect("/api/auth/signin");

    return (
        <div className="text-slate-100 p-6">
            <PageTitle title="Einstellungen" />

            <div className="max-w-2xl">
                {/* Header */}
                <div className="flex items-center gap-3 mb-8 border-b border-slate-800/50 pb-6">
                    <Settings className="h-6 w-6 text-slate-400" />
                    <div>
                        <h1 className="text-2xl font-bold text-white">Einstellungen</h1>
                        <p className="text-slate-400 text-sm mt-0.5">Persönliche Konto-Einstellungen.</p>
                    </div>
                </div>

                {/* Integrationen Section */}
                <section className="space-y-4">
                    <div className="border-b border-slate-800/50 pb-2">
                        <h2 className="text-base font-semibold text-slate-200">Integrationen</h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                            Externe Zugriffe und API-Verbindungen für deinen Account.
                        </p>
                    </div>

                    <McpAccessToggle />
                </section>
            </div>
        </div>
    );
}
