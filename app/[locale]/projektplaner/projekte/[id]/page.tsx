import { ProjektDetailShell } from "@/features/projektplaner/components/projekt-detail-shell";
import { TileGuard } from "@/shared/components/tile-guard";

export default async function ProjektDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <TileGuard tileKey="projektplaner">
      <div className="h-[calc(100vh-3.5rem-2.5rem)] flex flex-col bg-[#0B1120] text-white">
        <ProjektDetailShell projectId={id} />
      </div>
    </TileGuard>
  );
}
