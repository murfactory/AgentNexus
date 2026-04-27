"use client";

import { useEffect } from "react";
import type { DevOpsDecisionItem } from "../types";

const STATE_BG: Record<string, string> = {
  Proposed: "bg-white/10 text-white/90",
  Approved: "bg-green-500/30 text-green-200",
  Rejected: "bg-gray-500/30 text-gray-200",
  Superseded: "bg-gray-500/30 text-gray-200",
};

export function DecisionDrawer({
  item,
  onClose,
}: {
  item: DevOpsDecisionItem | null;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") onClose(); }
    if (item) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, onClose]);

  if (!item) return null;
  const stateBg = STATE_BG[item.state] ?? "bg-white/10 text-white/90";

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="flex-1 bg-black/40" onClick={onClose} />
      <aside className="w-full max-w-xl bg-[#0B1120] border-l border-[#2d3136] shadow-2xl flex flex-col">
        <header className="flex items-center justify-between px-5 py-3 border-b border-[#2d3136] gap-3">
          <div className="min-w-0">
            <div className="text-xs text-blue-300 font-medium">DECISION · #{item.ado_id}</div>
            <div className="text-base font-semibold text-white truncate">{item.title}</div>
          </div>
          <button type="button" onClick={onClose} className="text-white/60 hover:text-white text-xl leading-none px-2" aria-label="Schließen">×</button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-sm text-white/85">
          <div className="flex items-center gap-3 flex-wrap">
            <span className={`px-2 py-0.5 rounded text-xs font-medium ${stateBg}`}>{item.state}</span>
            {item.owner_display_name && (
              <span className="text-white/70">Owner: {item.owner_display_name}</span>
            )}
            {item.decision_date && (
              <span className="text-white/70">Datum: {item.decision_date}</span>
            )}
            {item.tags.length > 0 && (
              <div className="flex gap-1 flex-wrap">
                {item.tags.map((t) => (
                  <span key={t} className="text-xs px-1.5 py-0.5 rounded border border-[#2d3136] text-white/60">{t}</span>
                ))}
              </div>
            )}
          </div>

          {item.description_html ? (
            <div
              className="rounded border border-[#2d3136] bg-[#1a1d21] p-3 prose prose-invert max-w-none text-sm"
              dangerouslySetInnerHTML={{ __html: item.description_html }}
            />
          ) : (
            <div className="text-white/40 italic">Keine Beschreibung in DevOps gepflegt.</div>
          )}
        </div>

        <footer className="px-5 py-3 border-t border-[#2d3136]">
          <a
            href={item.ado_url}
            target="_blank"
            rel="noreferrer"
            className="inline-block text-sm text-blue-400 hover:text-blue-300 underline"
          >
            In Azure DevOps öffnen
          </a>
        </footer>
      </aside>
    </div>
  );
}
