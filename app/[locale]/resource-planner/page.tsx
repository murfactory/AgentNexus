"use client";
import { TileGuard } from "@/shared/components/tile-guard";
import { usePageTitle } from "@/shared/components/page-title";
import { ResourcePlannerShell } from "@/features/resource-planner/components/resource-planner-shell";

export default function ResourcePlannerPage() {
  usePageTitle("📅 Resource Planner");
  return (
    <TileGuard tileKey="resource-planner">
      <div className="flex h-[calc(100vh-3.5rem-2.5rem)] flex-col text-white">
        <ResourcePlannerShell />
      </div>
    </TileGuard>
  );
}
