import { UserBadge } from "@/shared/components/user-badge";

export function TopBar() {
    return (
        <header className="sticky top-0 z-50 flex h-14 shrink-0 items-center gap-3 border-b border-[#2d3136] bg-[#0B1120]/90 px-4 backdrop-blur-md md:px-6">
            <UserBadge />
        </header>
    );
}
