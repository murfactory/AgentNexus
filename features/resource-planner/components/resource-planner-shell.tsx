"use client";
import { usePlannerState } from "../lib/use-planner-state";
import { PlannerHeader } from "./planner-header";
import { GanttGrid } from "./gantt-grid";

export function ResourcePlannerShell() {
  const { view, setZoom, setAnchor, reload } = usePlannerState();
  return (
    <>
      <PlannerHeader
        zoom={view.zoom}
        setZoom={setZoom}
        anchor={view.anchorMonday}
        setAnchor={setAnchor}
        overbookings={view.overbookings}
        onRefresh={reload}
      />
      <div className="flex-1 overflow-auto p-6">
        <GanttGrid state={view} onMutate={reload} />
      </div>
    </>
  );
}
