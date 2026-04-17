"use client";
import { CheckCircle2, Loader2, Download, AlertCircle, Wrench } from "lucide-react";

export type BuildStep = "generating" | "committing" | "build-queued" | "build-running" | "healing" | "ready" | "failed";

interface Props {
    step: BuildStep;
    logs: string[];
    healingAttempt?: number;
    downloadUrl?: string;
    errorMessage?: string;
}

const STEPS: { key: Exclude<BuildStep, "healing" | "failed">; label: string }[] = [
    { key: "generating", label: "AL-Code generieren" },
    { key: "committing", label: "Im Repo speichern" },
    { key: "build-queued", label: "Build startet" },
    { key: "build-running", label: "Build läuft" },
    { key: "ready", label: "App-Datei bereit" },
];

export function AppDeliveryPanel({ step, logs, healingAttempt, downloadUrl, errorMessage }: Props) {
    const currentIdx = STEPS.findIndex(s => s.key === step);

    return (
        <div className="h-full overflow-y-auto p-6 space-y-4">
            <h3 className="text-lg font-semibold text-white">App-Build</h3>

            <ol className="space-y-2">
                {STEPS.map((s, i) => {
                    const done = currentIdx > i || step === "ready";
                    const active = currentIdx === i && step !== "failed";
                    return (
                        <li key={s.key} className="flex items-center gap-3">
                            <span className="w-6 h-6 shrink-0 flex items-center justify-center">
                                {done ? <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                                    : active ? <Loader2 className="w-5 h-5 text-white/60 animate-spin" />
                                    : <span className="w-3 h-3 rounded-full bg-white/10" />}
                            </span>
                            <span className={done ? "text-white/90" : active ? "text-white" : "text-white/40"}>
                                {s.label}
                            </span>
                        </li>
                    );
                })}
            </ol>

            {step === "build-running" && (
                <p className="text-xs text-white/60 pl-9">Der Build dauert etwa 2 Minuten — du kannst den Tab gerne offen lassen.</p>
            )}

            {step === "healing" && (
                <div className="bg-yellow-950/30 border border-yellow-800/50 rounded-md p-3 flex items-start gap-2">
                    <Wrench className="w-4 h-4 text-yellow-400 mt-0.5" />
                    <div className="text-sm text-yellow-200">
                        Wir korrigieren einen kleinen Fehler… (Versuch {healingAttempt ?? 1} von 3)
                    </div>
                </div>
            )}

            {step === "ready" && downloadUrl && (
                <a
                    href={downloadUrl}
                    className="flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-md py-3 font-medium mt-4"
                    download
                >
                    <Download className="w-5 h-5" /> App herunterladen
                </a>
            )}

            {step === "failed" && (
                <div className="bg-red-950/40 border border-red-800/60 rounded-md p-3 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-red-400 mt-0.5" />
                    <div className="text-sm text-red-200">
                        {errorMessage || "Das hat leider nicht geklappt. Wir haben unser Team informiert, es meldet sich bei dir."}
                    </div>
                </div>
            )}

            <details className="mt-4">
                <summary className="text-xs text-white/50 cursor-pointer hover:text-white/70">Build-Logs anzeigen</summary>
                <pre className="mt-2 bg-[#0B1120] border border-[#2d3136] rounded p-2 text-xs text-white/70 max-h-64 overflow-auto whitespace-pre-wrap">
                    {logs.join("\n")}
                </pre>
            </details>
        </div>
    );
}
