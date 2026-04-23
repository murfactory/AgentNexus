"use client";

import type { Project } from "../types";
import { DecisionsTable } from "./decisions-table";
import { RisksTable } from "./risks-table";

export function LogsTab({ project }: { project: Project }) {
  return (
    <div className="p-6 space-y-8 text-white">
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Decisions</h2>
        <DecisionsTable projectId={project.id} />
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Risks</h2>
        <RisksTable projectId={project.id} />
      </section>
    </div>
  );
}
