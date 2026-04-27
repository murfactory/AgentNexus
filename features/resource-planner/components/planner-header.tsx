"use client";
import { useState } from "react";
import { AlertTriangle, Calendar, ChevronLeft, ChevronRight, Plus, RefreshCw } from "lucide-react";
import { addWeeksIso, isoWeekOf, toMondayIso } from "../lib/weeks";
import type { OverbookingEntry } from "../types";
import type { Zoom } from "../lib/use-planner-state";
import { AssignmentDialog } from "./assignment-dialog";

interface Props {
  zoom: Zoom;
  setZoom: (z: Zoom) => void;
  anchor: string;
  setAnchor: (iso: string) => void;
  overbookings: OverbookingEntry[];
  onRefresh: () => void;
}

export function PlannerHeader(props: Props) {
  const [dlgOpen, setDlgOpen] = useState(false);
  const iw = isoWeekOf(props.anchor);

  const shift = (weeks: number) => {
    props.setAnchor(addWeeksIso(props.anchor, weeks));
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 border-b border-white/5 px-6 py-3">
        <div className="flex overflow-hidden rounded-lg border border-white/10">
          <button
            onClick={() => props.setZoom(1)}
            className={`px-3 py-1.5 text-xs ${
              props.zoom === 1 ? "bg-amber-500/20 text-amber-300" : "text-slate-400 hover:bg-white/5"
            }`}
          >
            1W
          </button>
          <button
            onClick={() => props.setZoom(4)}
            className={`px-3 py-1.5 text-xs ${
              props.zoom === 4 ? "bg-amber-500/20 text-amber-300" : "text-slate-400 hover:bg-white/5"
            }`}
          >
            4W
          </button>
          <button
            onClick={() => props.setZoom(12)}
            className={`px-3 py-1.5 text-xs ${
              props.zoom === 12 ? "bg-amber-500/20 text-amber-300" : "text-slate-400 hover:bg-white/5"
            }`}
          >
            12W
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => shift(-props.zoom)}
            className="rounded p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
            aria-label="Zurück"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            onClick={() => props.setAnchor(toMondayIso(new Date()))}
            className="rounded px-2 py-1 text-xs text-slate-300 hover:bg-white/5 hover:text-white"
          >
            Heute
          </button>
          <button
            onClick={() => shift(props.zoom)}
            className="rounded p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
            aria-label="Weiter"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 text-xs text-slate-500">
          <Calendar className="h-3.5 w-3.5" /> ab KW {iw.week} ({props.anchor})
        </div>

        <div className="flex-1" />

        {props.overbookings.length > 0 && (
          <div className="flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-300">
            <AlertTriangle className="h-3.5 w-3.5" />
            {props.overbookings.length} Überbuchung{props.overbookings.length > 1 ? "en" : ""}
          </div>
        )}

        <button
          onClick={props.onRefresh}
          className="rounded p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
          title="Neu laden"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>

        <button
          onClick={() => setDlgOpen(true)}
          className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-black hover:bg-amber-400"
        >
          <Plus className="h-3.5 w-3.5" /> Neue Zuweisung
        </button>
      </div>

      {dlgOpen && (
        <AssignmentDialog
          onClose={() => setDlgOpen(false)}
          onSaved={() => {
            setDlgOpen(false);
            props.onRefresh();
          }}
        />
      )}
    </>
  );
}
