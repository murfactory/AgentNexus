"use client";
import { CheckCircle2, Loader2 } from "lucide-react";

export type GenStep = "extracting" | "analyzing" | "streaming" | "done" | "error";

interface Props {
  step: GenStep;
  skipped: string[];
  errorMessage?: string;
}

const STEP_ORDER: GenStep[] = ["extracting", "analyzing", "streaming", "done"];
const LABELS: Record<GenStep, string> = {
  extracting: "Dateien extrahieren",
  analyzing: "KI analysieren",
  streaming: "Tree aufbauen",
  done: "Fertig",
  error: "Fehler",
};

export function GeneratorStatus({ step, skipped, errorMessage }: Props) {
  if (step === "error") return <div className="rounded border border-red-700 bg-red-900/30 p-3 text-sm text-red-200">{errorMessage ?? "Fehler bei der Generierung"}</div>;
  const currentIdx = STEP_ORDER.indexOf(step);
  return (
    <div className="space-y-2 rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4">
      <div className="flex items-center gap-3 text-sm text-slate-300">
        {STEP_ORDER.slice(0, -1).map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            {i < currentIdx ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : i === currentIdx ? <Loader2 className="h-4 w-4 animate-spin text-cyan-400" /> : <div className="h-4 w-4 rounded-full border border-slate-600" />}
            <span className={i <= currentIdx ? "text-slate-200" : "text-slate-500"}>{LABELS[s]}</span>
            {i < STEP_ORDER.length - 2 && <span className="text-slate-600">→</span>}
          </div>
        ))}
      </div>
      {skipped.length > 0 && (
        <p className="text-xs text-amber-400">Übersprungen: {skipped.join(", ")}</p>
      )}
    </div>
  );
}
