import type { Metadata } from "next";
import { DocGeneratorDashboard } from "@/features/doc-generator/components/doc-generator-dashboard";
import { TileGuard } from "@/shared/components/tile-guard";

export const metadata: Metadata = {
    title: "Doc Generator – BRD & SVD",
    description: "Business Requirements Documents und Solution Verification Documents aus Azure DevOps Work Items generieren.",
};

export default function DocGeneratorPage() {
    return <TileGuard tileKey="doc-generator"><DocGeneratorDashboard /></TileGuard>;
}
