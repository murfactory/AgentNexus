"use client";
import type { Proposal, Epic, Feature, Requirement, Task, TestCase } from "../../lib/proposal-schema";
import { ProposalNode } from "./proposal-node";
import { TestCaseEditor } from "./test-case-editor";
import { Button } from "@/shared/components/ui/button";
import { Plus } from "lucide-react";

interface Props {
  proposal: Proposal;
  onChange: (p: Proposal) => void;
}

const emptyEpic = (): Epic => ({ title: "Neues Epic", description: "", features: [] });
const emptyFeature = (): Feature => ({ title: "Neues Feature", description: "", requirements: [] });
const emptyReq = (): Requirement => ({ title: "Neues Requirement", description: "", tasks: [] });
const emptyTask = (): Task => ({ title: "Neuer Task", description: "", testCases: [] });
const emptyTC = (): TestCase => ({ title: "Neuer Test Case" });

export function ProposalTree({ proposal, onChange }: Props) {
  const epics = proposal.epics ?? [];
  const set = (next: Proposal) => onChange(next);

  return (
    <div className="space-y-1 rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400">2. Vorschlag</h3>
        <Button size="sm" variant="outline" onClick={() => set({ epics: [...epics, emptyEpic()] })}>
          <Plus className="mr-1 h-3 w-3" /> Epic hinzufügen
        </Button>
      </div>

      {epics.map((epic, ei) => (
        <ProposalNode
          key={ei}
          kind="Epic"
          title={epic.title}
          description={epic.description}
          canAddChild
          onEditTitle={(v) => set({ epics: epics.map((e, i) => i === ei ? { ...e, title: v } : e) })}
          onEditDescription={(v) => set({ epics: epics.map((e, i) => i === ei ? { ...e, description: v } : e) })}
          onDelete={() => set({ epics: epics.filter((_, i) => i !== ei) })}
          onAddChild={() => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: [...(e.features ?? []), emptyFeature()] } : e) })}
        >
          {(epic.features ?? []).map((feature, fi) => (
            <ProposalNode
              key={fi}
              kind="Feature"
              title={feature.title}
              description={feature.description}
              canAddChild
              onEditTitle={(v) => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, title: v } : f) } : e) })}
              onEditDescription={(v) => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, description: v } : f) } : e) })}
              onDelete={() => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.filter((_, j) => j !== fi) } : e) })}
              onAddChild={() => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: [...(f.requirements ?? []), emptyReq()] } : f) } : e) })}
            >
              {(feature.requirements ?? []).map((req, ri) => (
                <ProposalNode
                  key={ri}
                  kind="Requirement"
                  title={req.title}
                  description={req.description}
                  canAddChild
                  onEditTitle={(v) => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, title: v } : r) } : f) } : e) })}
                  onEditDescription={(v) => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, description: v } : r) } : f) } : e) })}
                  onDelete={() => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.filter((_, k) => k !== ri) } : f) } : e) })}
                  onAddChild={() => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, tasks: [...(r.tasks ?? []), emptyTask()] } : r) } : f) } : e) })}
                >
                  {(req.tasks ?? []).map((task, ti) => (
                    <ProposalNode
                      key={ti}
                      kind="Task"
                      title={task.title}
                      description={task.description}
                      canAddChild
                      onEditTitle={(v) => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, tasks: r.tasks.map((t, l) => l === ti ? { ...t, title: v } : t) } : r) } : f) } : e) })}
                      onEditDescription={(v) => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, tasks: r.tasks.map((t, l) => l === ti ? { ...t, description: v } : t) } : r) } : f) } : e) })}
                      onDelete={() => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, tasks: r.tasks.filter((_, l) => l !== ti) } : r) } : f) } : e) })}
                      onAddChild={() => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, tasks: r.tasks.map((t, l) => l === ti ? { ...t, testCases: [...(t.testCases ?? []), emptyTC()] } : t) } : r) } : f) } : e) })}
                    >
                      {(task.testCases ?? []).map((tc, tci) => (
                        <ProposalNode
                          key={tci}
                          kind="Test Case"
                          title={tc.title}
                          onEditTitle={(v) => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, tasks: r.tasks.map((t, l) => l === ti ? { ...t, testCases: t.testCases.map((c, m) => m === tci ? { ...c, title: v } : c) } : t) } : r) } : f) } : e) })}
                          onDelete={() => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, tasks: r.tasks.map((t, l) => l === ti ? { ...t, testCases: t.testCases.filter((_, m) => m !== tci) } : t) } : r) } : f) } : e) })}
                          extraFooter={
                            <TestCaseEditor
                              testCase={tc}
                              onChange={(updated) =>
                                set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, tasks: r.tasks.map((t, l) => l === ti ? { ...t, testCases: t.testCases.map((c, m) => m === tci ? updated : c) } : t) } : r) } : f) } : e) })
                              }
                            />
                          }
                        />
                      ))}
                    </ProposalNode>
                  ))}
                </ProposalNode>
              ))}
            </ProposalNode>
          ))}
        </ProposalNode>
      ))}
    </div>
  );
}
