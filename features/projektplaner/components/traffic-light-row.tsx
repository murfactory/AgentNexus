"use client";

import type { TrafficLight } from "../types";

const COLORS: Record<TrafficLight, { active: string; border: string }> = {
  green: { active: "bg-emerald-500", border: "border-emerald-500" },
  yellow: { active: "bg-yellow-400", border: "border-yellow-400" },
  red: { active: "bg-red-500", border: "border-red-500" },
};

const ORDER: TrafficLight[] = ["green", "yellow", "red"];

export function TrafficLightRow({
  label,
  status,
  note,
  onChange,
}: {
  label: string;
  status: TrafficLight;
  note: string | null;
  onChange: (status: TrafficLight, note: string | null) => void;
}) {
  return (
    <div className="flex items-start gap-3 py-2">
      <div className="w-[120px] shrink-0 pt-2 text-base font-semibold text-white">
        {label}
      </div>
      <div className="flex items-center gap-2 shrink-0 pt-1.5">
        {ORDER.map((s) => {
          const active = s === status;
          const c = COLORS[s];
          return (
            <button
              key={s}
              type="button"
              onClick={() => onChange(s, note)}
              aria-label={`${label}: ${s}`}
              title={s}
              className={`w-6 h-6 rounded-full border-2 transition ${c.border} ${
                active ? c.active : "bg-transparent hover:bg-white/5"
              }`}
            />
          );
        })}
      </div>
      <textarea
        value={note ?? ""}
        onChange={(e) => onChange(status, e.target.value === "" ? null : e.target.value)}
        rows={2}
        placeholder="Kommentar…"
        className="flex-1 min-w-0 px-3 py-1.5 text-base bg-[#0B1120] border border-[#2d3136] rounded text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500 resize-none"
      />
    </div>
  );
}
