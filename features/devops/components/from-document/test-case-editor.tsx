"use client";

import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Plus, Trash2 } from "lucide-react";
import type { TestCase, TestCaseStep } from "../../lib/proposal-schema";

interface Props {
  testCase: TestCase;
  onChange: (tc: TestCase) => void;
}

export function TestCaseEditor({ testCase, onChange }: Props) {
  const steps = testCase.steps ?? [];
  return (
    <div className="space-y-2 rounded bg-slate-900/40 p-2 ml-5 my-1">
      <div className="text-[10px] font-semibold uppercase text-slate-500">Steps</div>
      {steps.map((s, i) => (
        <div key={i} className="flex items-start gap-2">
          <span className="mt-2 text-xs text-slate-500 w-5">{i + 1}.</span>
          <Input
            value={s.step}
            onChange={e => onChange({ ...testCase, steps: steps.map((st, j) => j === i ? { ...st, step: e.target.value } : st) })}
            placeholder="Schritt"
            className="bg-slate-800 border-slate-700 text-slate-100 text-xs h-7"
          />
          <Input
            value={s.expected}
            onChange={e => onChange({ ...testCase, steps: steps.map((st, j) => j === i ? { ...st, expected: e.target.value } : st) })}
            placeholder="Erwartetes Verhalten"
            className="bg-slate-800 border-slate-700 text-slate-100 text-xs h-7"
          />
          <button onClick={() => onChange({ ...testCase, steps: steps.filter((_, j) => j !== i) })} className="mt-1 text-slate-500 hover:text-red-400">
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={() => onChange({ ...testCase, steps: [...steps, { step: "", expected: "" } as TestCaseStep] })}>
        <Plus className="mr-1 h-3 w-3" /> Schritt
      </Button>
      <div>
        <div className="mt-2 text-[10px] font-semibold uppercase text-slate-500">Expected Result</div>
        <Textarea
          value={testCase.expectedResult ?? ""}
          onChange={e => onChange({ ...testCase, expectedResult: e.target.value })}
          className="bg-slate-800 border-slate-700 text-slate-100 text-xs"
          rows={2}
        />
      </div>
    </div>
  );
}
