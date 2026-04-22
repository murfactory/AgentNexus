import { auth } from "@/auth";
import { UserBadge } from "@/shared/components/user-badge";
import { TopBarBackButton } from "@/shared/components/top-bar-back-button";
import { TopBarSettingsButton } from "@/shared/components/top-bar-settings-button";
import { PageTitleDisplay } from "@/shared/components/page-title";

export async function TopBar() {
    const session = await auth();
    const isAdmin = session?.user?.role === "admin";

    return (
        <header className="sticky top-0 z-50 flex h-14 shrink-0 items-center gap-3 border-b border-[#2d3136] bg-[#0B1120]/90 px-4 backdrop-blur-md md:px-6">
            <TopBarBackButton />
            <div className="flex min-w-0 flex-1 items-center justify-center px-2">
                <PageTitleDisplay />
            </div>
            <TopBarSettingsButton isAdmin={isAdmin} />
            <UserBadge />
        </header>
    );
}
