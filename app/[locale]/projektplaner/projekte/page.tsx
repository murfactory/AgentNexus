import { ProjektListShell } from "@/features/projektplaner/components/projekt-list-shell";
import { PageTitle } from "@/shared/components/page-title";
import { TileGuard } from "@/shared/components/tile-guard";

export default function ProjektplanerListPage() {
  return (
    <TileGuard tileKey="projektplaner">
      <div className="h-[calc(100vh-3.5rem-2.5rem)] flex flex-col bg-[#0B1120] text-white">
        <PageTitle title="Projektplaner" />
        <ProjektListShell />
      </div>
    </TileGuard>
  );
}
