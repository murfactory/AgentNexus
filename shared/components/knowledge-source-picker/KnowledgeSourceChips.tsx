"use client";
import { X } from "lucide-react";
import type { KnowledgeSelection } from "./types";

export interface ChipsProps {
  value: KnowledgeSelection;
  hubNames: Map<string, string>;
  transcriptTitles: Map<string, string>;
  onChange: (next: KnowledgeSelection) => void;
}

export function KnowledgeSourceChips({ value, hubNames, transcriptTitles, onChange }: ChipsProps) {
  const remove = <K extends "customerHubs" | "sharedHubs" | "transcriptIds">(field: K, item: string) => {
    onChange({ ...value, [field]: value[field].filter((x) => x !== item) });
  };
  const removeInline = (name: string) => {
    onChange({ ...value, inlineFiles: value.inlineFiles.filter((f) => f.name !== name) });
  };

  const Chip = ({ label, onRemove, color }: { label: string; onRemove: () => void; color: string }) => (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${color}`}>
      <span className="truncate max-w-[140px]">{label}</span>
      <button onClick={onRemove} className="text-current opacity-60 hover:opacity-100">
        <X className="w-3 h-3" />
      </button>
    </span>
  );

  return (
    <div className="flex flex-wrap gap-1.5">
      {value.customerHubs.map((slug) => (
        <Chip
          key={`c-${slug}`}
          label={hubNames.get(slug) ?? slug}
          onRemove={() => remove("customerHubs", slug)}
          color="border-cyan-500/40 bg-cyan-950/30 text-cyan-300"
        />
      ))}
      {value.sharedHubs.map((slug) => (
        <Chip
          key={`s-${slug}`}
          label={hubNames.get(slug) ?? slug}
          onRemove={() => remove("sharedHubs", slug)}
          color="border-indigo-500/40 bg-indigo-950/30 text-indigo-300"
        />
      ))}
      {value.transcriptIds.map((id) => (
        <Chip
          key={`t-${id}`}
          label={transcriptTitles.get(id) ?? id.slice(0, 8)}
          onRemove={() => remove("transcriptIds", id)}
          color="border-amber-500/40 bg-amber-950/30 text-amber-300"
        />
      ))}
      {value.inlineFiles.map((f) => (
        <Chip
          key={`i-${f.name}`}
          label={`📎 ${f.name}`}
          onRemove={() => removeInline(f.name)}
          color="border-violet-500/40 bg-violet-950/30 text-violet-300"
        />
      ))}
    </div>
  );
}
