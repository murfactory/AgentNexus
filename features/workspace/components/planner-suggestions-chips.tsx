"use client";
import { useEffect, useState } from "react";
import { Calendar } from "lucide-react";

interface Suggestion {
  id: string;
  name: string;
  color: string | null;
  customer_name: string | null;
}

/**
 * Zeigt die diese Woche geplanten Projekte aus Projektplaner als Referenz
 * ÜBER der Legacy-Projektauswahl im Time-Tracking. Cross-world read only —
 * die eigentliche Zeitbuchung läuft weiter auf Workspace-INT-Projekten.
 * Sobald Legacy → UUID migriert ist, kann hier ein echter Quick-Select rein.
 */
export function PlannerSuggestionsChips() {
  const [items, setItems] = useState<Suggestion[] | null>(null);

  useEffect(() => {
    fetch("/api/workspace/time-tracking-suggestions")
      .then((r) => (r.ok ? r.json() : { suggested: [] }))
      .then((d) => setItems(d.suggested ?? []))
      .catch(() => setItems([]));
  }, []);

  if (!items || items.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/5 bg-slate-900/40 px-3 py-2">
      <Calendar className="h-3.5 w-3.5 text-amber-400" />
      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
        Diese Woche geplant
      </span>
      {items.map((it) => (
        <span
          key={it.id}
          className="flex items-center gap-1 rounded px-2 py-0.5 text-[10px]"
          style={{
            background: `${it.color ?? "#64748b"}22`,
            color: it.color ?? "#cbd5e1",
          }}
          title={it.customer_name ? `${it.name} — ${it.customer_name}` : it.name}
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ background: it.color ?? "#64748b" }}
          />
          {it.name}
        </span>
      ))}
    </div>
  );
}
