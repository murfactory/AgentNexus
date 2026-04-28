"use client";
import { useEffect, useState, useMemo } from "react";
import { Button } from "@/shared/components/ui/button";
import { customerApi, type CustomerSummary } from "@/features/knowledge/lib/customer-api";
import { transcriptsApi, type MeetingTranscript } from "@/features/knowledge/lib/transcripts-api";
import { KnowledgeSourceChips } from "./KnowledgeSourceChips";
import { KnowledgeSourceModal } from "./KnowledgeSourceModal";
import type { KnowledgeSelection } from "./types";

interface Props {
  value: KnowledgeSelection;
  onChange: (next: KnowledgeSelection) => void;
  topK?: number;
}

const AVG_CHUNK_TOKENS = 500;

export function KnowledgeSourcePicker({ value, onChange, topK = 5 }: Props) {
  const [open, setOpen] = useState(false);
  const [hubs, setHubs] = useState<CustomerSummary[]>([]);
  const [transcripts, setTranscripts] = useState<MeetingTranscript[]>([]);

  useEffect(() => {
    Promise.all([
      customerApi.list("customers").then((r) => r.customers).catch(() => []),
      customerApi.list("shared").then((r) => r.customers).catch(() => []),
    ]).then(([c, s]) => setHubs([...c, ...s]));
    transcriptsApi.list({ limit: 100 }).then((r) => setTranscripts(r.transcripts)).catch(() => {});
  }, []);

  const hubNames = useMemo(() => {
    const m = new Map<string, string>();
    hubs.forEach((h) => m.set(h.slug, h.name));
    return m;
  }, [hubs]);

  const transcriptTitles = useMemo(() => {
    const m = new Map<string, string>();
    transcripts.forEach((t) => m.set(t.id, t.title));
    return m;
  }, [transcripts]);

  const totalChips = value.customerHubs.length + value.sharedHubs.length + value.transcriptIds.length + value.inlineFiles.length;

  // Token-Schätzung
  const estimatedTokens =
    (value.customerHubs.length + value.sharedHubs.length + value.transcriptIds.length) * topK * AVG_CHUNK_TOKENS +
    value.inlineFiles.reduce((s, f) => s + f.tokens, 0);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-300">🧠 Knowledge Base {totalChips > 0 && <span className="ml-1 text-[10px] text-slate-500">({totalChips})</span>}</span>
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)} className="h-7 text-xs">
          Quellen wählen…
        </Button>
      </div>

      {totalChips > 0 && (
        <KnowledgeSourceChips
          value={value}
          hubNames={hubNames}
          transcriptTitles={transcriptTitles}
          onChange={onChange}
        />
      )}

      {totalChips > 0 && (
        <p className={`text-[10px] ${estimatedTokens > 50000 ? "text-red-400" : estimatedTokens > 30000 ? "text-amber-400" : "text-slate-500"}`}>
          ~{estimatedTokens.toLocaleString("de-DE")} Tokens (Schätzung)
        </p>
      )}

      <KnowledgeSourceModal
        open={open}
        onClose={() => setOpen(false)}
        initial={value}
        onApply={onChange}
      />
    </div>
  );
}
