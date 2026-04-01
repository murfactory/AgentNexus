import { DocGeneratorDashboard } from "@/features/doc-generator/components/doc-generator-dashboard";
import { TileGuard } from "@/shared/components/tile-guard";

export default function DocGeneratorPage() {
    return <TileGuard tileKey="doc-generator"><DocGeneratorDashboard /></TileGuard>;
}
