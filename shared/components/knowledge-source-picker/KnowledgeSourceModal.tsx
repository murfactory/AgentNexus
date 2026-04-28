"use client";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { customerApi, type CustomerSummary } from "@/features/knowledge/lib/customer-api";
import { transcriptsApi, type MeetingTranscript } from "@/features/knowledge/lib/transcripts-api";
import type { KnowledgeSelection } from "./types";

interface Props {
  open: boolean;
  onClose: () => void;
  initial: KnowledgeSelection;
  onApply: (next: KnowledgeSelection) => void;
}

function ListItem({
  label, sublabel, checked, onToggle,
}: { label: string; sublabel?: string; checked: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      className={`w-full text-left px-3 py-2 rounded border transition-colors ${
        checked
          ? "bg-blue-950/40 border-blue-500/50 text-white"
          : "bg-[#0B1120] border-[#2d3136] text-gray-300 hover:border-blue-500/30"
      }`}
    >
      <div className="text-sm truncate">{label}</div>
      {sublabel && <div className="text-[10px] text-gray-500 truncate mt-0.5">{sublabel}</div>}
    </button>
  );
}

export function KnowledgeSourceModal({ open, onClose, initial, onApply }: Props) {
  const [selection, setSelection] = useState<KnowledgeSelection>(initial);
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [shared, setShared] = useState<CustomerSummary[]>([]);
  const [transcripts, setTranscripts] = useState<MeetingTranscript[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState({ customers: "", shared: "", transcripts: "" });

  useEffect(() => {
    if (!open) return;
    setSelection(initial);
    setLoading(true);
    Promise.all([
      customerApi.list("customers").then((r) => setCustomers(r.customers)).catch(() => {}),
      customerApi.list("shared").then((r) => setShared(r.customers)).catch(() => {}),
      transcriptsApi.list({ limit: 100 }).then((r) => setTranscripts(r.transcripts)).catch(() => {}),
    ]).finally(() => setLoading(false));
  }, [open]);

  const toggle = (field: "customerHubs" | "sharedHubs" | "transcriptIds", item: string) => {
    setSelection((prev) => {
      const has = prev[field].includes(item);
      return { ...prev, [field]: has ? prev[field].filter((x) => x !== item) : [...prev[field], item] };
    });
  };

  const filtered = {
    customers: customers.filter((c) => c.name.toLowerCase().includes(search.customers.toLowerCase())),
    shared: shared.filter((c) => c.name.toLowerCase().includes(search.shared.toLowerCase())),
    transcripts: transcripts.filter((t) => t.title.toLowerCase().includes(search.transcripts.toLowerCase())),
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="bg-[#1a1d21] border-[#2d3136] text-white max-w-4xl">
        <DialogHeader>
          <DialogTitle>Wissensquellen wählen</DialogTitle>
        </DialogHeader>

        {loading ? (
          <p className="text-sm text-gray-400 py-12 text-center">Lade Quellen …</p>
        ) : (
          <Tabs defaultValue="customers" className="mt-2">
            <TabsList>
              <TabsTrigger value="customers">Kunden ({filtered.customers.length})</TabsTrigger>
              <TabsTrigger value="shared">Shared Hubs ({filtered.shared.length})</TabsTrigger>
              <TabsTrigger value="transcripts">Transcripts ({filtered.transcripts.length})</TabsTrigger>
            </TabsList>

            <TabsContent value="customers" className="space-y-2 mt-3 max-h-[420px] overflow-y-auto">
              <Input value={search.customers} onChange={(e) => setSearch({ ...search, customers: e.target.value })} placeholder="Kunden filtern…" className="mb-2" />
              {filtered.customers.map((c) => (
                <ListItem
                  key={c.slug}
                  label={c.name}
                  sublabel={`${c.chunk_count} chunks${c.bc_version ? ` · BC ${c.bc_version}` : ""}`}
                  checked={selection.customerHubs.includes(c.slug)}
                  onToggle={() => toggle("customerHubs", c.slug)}
                />
              ))}
              {filtered.customers.length === 0 && <p className="text-xs text-gray-500 italic py-4 text-center">Keine Kunden gefunden.</p>}
            </TabsContent>

            <TabsContent value="shared" className="space-y-2 mt-3 max-h-[420px] overflow-y-auto">
              <Input value={search.shared} onChange={(e) => setSearch({ ...search, shared: e.target.value })} placeholder="Shared Hubs filtern…" className="mb-2" />
              {filtered.shared.map((c) => (
                <ListItem
                  key={c.slug}
                  label={c.name}
                  sublabel={`${c.chunk_count} chunks`}
                  checked={selection.sharedHubs.includes(c.slug)}
                  onToggle={() => toggle("sharedHubs", c.slug)}
                />
              ))}
            </TabsContent>

            <TabsContent value="transcripts" className="space-y-2 mt-3 max-h-[420px] overflow-y-auto">
              <Input value={search.transcripts} onChange={(e) => setSearch({ ...search, transcripts: e.target.value })} placeholder="Im Transcript-Titel suchen…" className="mb-2" />
              {filtered.transcripts.map((t) => {
                const date = t.occurred_at ? new Date(t.occurred_at).toLocaleDateString("de-DE") : "—";
                const customer = t.customer_slug ? customers.find((c) => c.slug === t.customer_slug)?.name ?? t.customer_slug : "kein Kunde";
                return (
                  <ListItem
                    key={t.id}
                    label={t.title}
                    sublabel={`${customer} · ${date} · ${t.chunk_count} chunks · ${t.index_status}`}
                    checked={selection.transcriptIds.includes(t.id)}
                    onToggle={() => toggle("transcriptIds", t.id)}
                  />
                );
              })}
              {filtered.transcripts.length === 0 && <p className="text-xs text-gray-500 italic py-4 text-center">Keine Transcripte gefunden.</p>}
            </TabsContent>
          </Tabs>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Abbrechen</Button>
          <Button onClick={() => { onApply(selection); onClose(); }}>Übernehmen</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
