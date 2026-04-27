"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import type { DevOpsDecisionItem } from "../types";
import { DecisionDrawer } from "./decision-drawer";

const STATE_DOT: Record<string, string> = {
  Proposed: "bg-white/40",
  Approved: "bg-green-500",
  Rejected: "bg-gray-500",
  Superseded: "bg-gray-500",
};

interface ApiResponse {
  items?: DevOpsDecisionItem[];
  unconfigured?: boolean;
  wit_missing?: boolean;
  wit_type?: string;
  error?: string;
}

export function DecisionsTable({ projectId }: { projectId: string }) {
  const [items, setItems] = useState<DevOpsDecisionItem[]>([]);
  const [state, setState] = useState<"loading" | "ok" | "unconfigured" | "wit_missing" | "auth" | "error">("loading");
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [selected, setSelected] = useState<DevOpsDecisionItem | null>(null);

  const load = useCallback(async () => {
    setState("loading");
    setErrMsg(null);
    try {
      const res = await fetch(`/api/projektplaner/projekte/${projectId}/devops/decisions`);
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
    return <div className="text-sm text-white/50 py-4">Lade Decisions aus Azure DevOps…</div>;
  }
  if (state === "auth") {
    return (
      <div className="rounded border border-yellow-500/40 bg-yellow-500/10 px-4 py-3 text-sm text-yellow-100">
        Bitte erneut bei Microsoft anmelden, um Decisions aus Azure DevOps zu laden.
        <a href="/api/auth/signin" className="underline ml-2">Sign in</a>
      </div>
    );
  }
  if (state === "unconfigured") {
    return (
      <div className="rounded border border-[#2d3136] bg-[#1a1d21] px-4 py-3 text-sm text-white/60">
        Verknüpfe das Projekt mit Azure DevOps in den Settings, um Decisions anzuzeigen.
      </div>
    );
  }
  if (state === "wit_missing") {
    return (
      <div className="rounded border border-[#2d3136] bg-[#1a1d21] px-4 py-3 text-sm text-white/70">
        Im verknüpften Azure-DevOps-Projekt existiert kein Work Item Type &quot;Decision&quot;.
        Setup-Anleitung: <code className="text-blue-300">docs/projektplaner-devops-setup.md</code>
      </div>
    );
  }
  if (state === "error") {
    return (
      <div className="rounded border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
        Decisions konnten nicht geladen werden: {errMsg ?? "unbekannter Fehler"}
        <button type="button" onClick={load} className="ml-3 underline">Erneut laden</button>
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div className="rounded border border-[#2d3136] bg-[#1a1d21] px-4 py-3 text-sm text-white/60">
        Noch keine Decisions im verknüpften DevOps-Projekt.
      </div>
    );
  }

  return (
    <>
      <div className="rounded border border-[#2d3136] bg-[#1a1d21] overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-[#0f1216] text-white/60 text-xs uppercase tracking-wide">
            <tr>
              <th className="text-left px-3 py-2 font-medium w-32">Datum</th>
              <th className="text-left px-3 py-2 font-medium">Titel</th>
              <th className="text-left px-3 py-2 font-medium w-40">Owner</th>
              <th className="text-left px-3 py-2 font-medium w-32">State</th>
              <th className="text-right px-3 py-2 font-medium w-12"></th>
            </tr>
          </thead>
          <tbody>
            {items.map((d) => {
              const dot = STATE_DOT[d.state] ?? "bg-white/40";
              return (
                <tr
                  key={d.ado_id}
                  className="border-t border-[#2d3136] hover:bg-white/5 cursor-pointer"
                  onClick={() => setSelected(d)}
                >
                  <td className="px-3 py-2 text-white/70 whitespace-nowrap">{d.decision_date ?? "—"}</td>
                  <td className="px-3 py-2 text-white">{d.title}</td>
                  <td className="px-3 py-2 text-white/70 whitespace-nowrap">{d.owner_display_name ?? "—"}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className="inline-flex items-center gap-2 text-white/80">
                      <span className={`inline-block w-2 h-2 rounded-full ${dot}`} />
                      {d.state}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <a
                      href={d.ado_url}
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
      <DecisionDrawer item={selected} onClose={() => setSelected(null)} />
    </>
  );
}
