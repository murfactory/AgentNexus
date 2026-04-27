"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import type { DevOpsRiskItem } from "../types";
import { riskScore, type RiskLevel } from "../lib/devops/wit-config";
import { RiskDrawer } from "./risk-drawer";

const STATE_DOT: Record<string, string> = {
  Open: "bg-white/40",
  Mitigating: "bg-yellow-400",
  Accepted: "bg-green-500",
  Transferred: "bg-green-500",
  Closed: "bg-gray-500",
};

interface ApiResponse {
  items?: DevOpsRiskItem[];
  unconfigured?: boolean;
  wit_missing?: boolean;
  error?: string;
}

function shortLevel(l: RiskLevel | null): string {
  if (l === "Low") return "L";
  if (l === "Medium") return "M";
  if (l === "High") return "H";
  return "—";
}

function pixiClass(score: number): string {
  if (score === 0) return "bg-white/10 text-white/60";
  if (score <= 2) return "bg-green-500/30 text-green-200";
  if (score <= 4) return "bg-yellow-500/30 text-yellow-200";
  return "bg-red-500/30 text-red-200";
}

export function RisksTable({ projectId }: { projectId: string }) {
  const [items, setItems] = useState<DevOpsRiskItem[]>([]);
  const [state, setState] = useState<"loading" | "ok" | "unconfigured" | "wit_missing" | "auth" | "error">("loading");
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [selected, setSelected] = useState<DevOpsRiskItem | null>(null);

  const load = useCallback(async () => {
    setState("loading");
    setErrMsg(null);
    try {
      const res = await fetch(`/api/projektplaner/projekte/${projectId}/devops/risks`);
      if (res.status === 401) { setState("auth"); return; }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setErrMsg(body.detail ?? body.error ?? `HTTP ${res.status}`);
        setState("error");
        return;
      }
      const j = (await res.json()) as ApiResponse;
      if (j.unconfigured) { setState("unconfigured"); return; }
      if (j.wit_missing) { setState("wit_missing"); return; }
      setItems(j.items ?? []);
      setState("ok");
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Laden fehlgeschlagen");
      setState("error");
    }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  if (state === "loading") {
    return <div className="text-sm text-white/50 py-4">Lade Risks aus Azure DevOps…</div>;
  }
  if (state === "auth") {
    return (
      <div className="rounded border border-yellow-500/40 bg-yellow-500/10 px-4 py-3 text-sm text-yellow-100">
        Bitte erneut bei Microsoft anmelden, um Risks aus Azure DevOps zu laden.
        <a href="/api/auth/signin" className="underline ml-2">Sign in</a>
      </div>
    );
  }
  if (state === "unconfigured") {
    return (
      <div className="rounded border border-[#2d3136] bg-[#1a1d21] px-4 py-3 text-sm text-white/60">
        Verknüpfe das Projekt mit Azure DevOps in den Settings, um Risks anzuzeigen.
      </div>
    );
  }
  if (state === "wit_missing") {
    return (
      <div className="rounded border border-[#2d3136] bg-[#1a1d21] px-4 py-3 text-sm text-white/70">
        Im verknüpften Azure-DevOps-Projekt existiert kein Work Item Type &quot;Risk&quot;.
        Setup-Anleitung: <code className="text-blue-300">docs/projektplaner-devops-setup.md</code>
      </div>
    );
  }
  if (state === "error") {
    return (
      <div className="rounded border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
        Risks konnten nicht geladen werden: {errMsg ?? "unbekannter Fehler"}
        <button type="button" onClick={load} className="ml-3 underline">Erneut laden</button>
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div className="rounded border border-[#2d3136] bg-[#1a1d21] px-4 py-3 text-sm text-white/60">
        Noch keine Risks im verknüpften DevOps-Projekt.
      </div>
    );
  }

  return (
    <>
      <div className="rounded border border-[#2d3136] bg-[#1a1d21] overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-[#0f1216] text-white/60 text-xs uppercase tracking-wide">
            <tr>
              <th className="text-left px-3 py-2 font-medium w-20">P×I</th>
              <th className="text-left px-3 py-2 font-medium">Titel</th>
              <th className="text-left px-3 py-2 font-medium w-40">Owner</th>
              <th className="text-left px-3 py-2 font-medium w-32">State</th>
              <th className="text-left px-3 py-2 font-medium w-32">Identified</th>
              <th className="text-right px-3 py-2 font-medium w-12"></th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => {
              const score = riskScore(r.probability, r.impact);
              const stateDot = STATE_DOT[r.state] ?? "bg-white/40";
              return (
                <tr
                  key={r.ado_id}
                  className="border-t border-[#2d3136] hover:bg-white/5 cursor-pointer"
                  onClick={() => setSelected(r)}
                >
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className={`px-2 py-0.5 rounded text-xs font-mono font-medium ${pixiClass(score)}`}>
                      {shortLevel(r.probability)}×{shortLevel(r.impact)}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-white">{r.title}</td>
                  <td className="px-3 py-2 text-white/70 whitespace-nowrap">{r.owner_display_name ?? "—"}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className="inline-flex items-center gap-2 text-white/80">
                      <span className={`inline-block w-2 h-2 rounded-full ${stateDot}`} />
                      {r.state}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-white/70 whitespace-nowrap">{r.identified_date ?? "—"}</td>
                  <td className="px-3 py-2 text-right">
                    <a
                      href={r.ado_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-white/40 hover:text-white inline-flex"
                      onClick={(e) => e.stopPropagation()}
                      aria-label="In DevOps öffnen"
                    >
                      <ExternalLink size={14} />
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <RiskDrawer item={selected} onClose={() => setSelected(null)} />
    </>
  );
}
