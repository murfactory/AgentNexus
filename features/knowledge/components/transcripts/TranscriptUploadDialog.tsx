"use client";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Label } from "@/shared/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { customerApi, type CustomerSummary } from "../../lib/customer-api";
import { transcriptsApi, type TranscriptSourceType } from "../../lib/transcripts-api";

interface Props {
  open: boolean;
  onClose: () => void;
  onUploaded: (result: { id: string }) => void;
  /** Pre-select a customer slug (e.g. when opened from a customer-hub page). */
  defaultCustomerSlug?: string | null;
}

const ACCEPT = ".vtt,.docx,.md,.txt";

function detectSourceType(filename: string): TranscriptSourceType {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".vtt")) return "vtt";
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".md")) return "md";
  return "paste"; // .txt and unknown fall back to plain
}

export function TranscriptUploadDialog({ open, onClose, onUploaded, defaultCustomerSlug = null }: Props) {
  const [tab, setTab] = useState<"file" | "paste">("file");
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [shared, setShared] = useState<CustomerSummary[]>([]);
  const [title, setTitle] = useState("");
  const [customerSlug, setCustomerSlug] = useState<string | null>(defaultCustomerSlug);
  const [occurredAt, setOccurredAt] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [pasteSourceType, setPasteSourceType] = useState<TranscriptSourceType>("paste");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load customers when dialog opens
  useEffect(() => {
    if (!open) return;
    void customerApi.list("customers").then((r) => setCustomers(r.customers)).catch(() => {});
    void customerApi.list("shared").then((r) => setShared(r.customers)).catch(() => {});
  }, [open]);

  const reset = () => {
    setTitle(""); setOccurredAt(""); setFile(null); setPasteText("");
    setPasteSourceType("paste"); setError(null); setTab("file");
    setCustomerSlug(defaultCustomerSlug);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    setFile(f);
    if (f && !title) setTitle(f.name.replace(/\.[^/.]+$/, ""));
  };

  const handleSubmit = async () => {
    setSubmitting(true); setError(null);
    try {
      if (tab === "file") {
        if (!file) throw new Error("Bitte eine Datei wählen");
        if (!title.trim()) throw new Error("Titel ist erforderlich");
        const result = await transcriptsApi.createFromFile({
          file,
          title: title.trim(),
          customer_slug: customerSlug,
          occurred_at: occurredAt || null,
          source_type: detectSourceType(file.name),
        });
        onUploaded(result);
      } else {
        if (!pasteText.trim()) throw new Error("Bitte Text einfügen");
        if (!title.trim()) throw new Error("Titel ist erforderlich");
        const result = await transcriptsApi.create({
          title: title.trim(),
          customer_slug: customerSlug,
          occurred_at: occurredAt || null,
          source_type: pasteSourceType,
          raw_text: pasteText,
        });
        onUploaded(result);
      }
      reset();
      onClose();
    } catch (e: any) {
      setError(e.message ?? "Upload fehlgeschlagen");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { reset(); onClose(); } }}>
      <DialogContent className="bg-[#1a1d21] border-[#2d3136] text-white max-w-2xl">
        <DialogHeader>
          <DialogTitle>Neues Meeting-Transcript</DialogTitle>
          <DialogDescription className="text-gray-400">
            Lade ein VTT/DOCX/Markdown-File hoch oder füge Klartext ein. Das Transcript wird im Hintergrund indexiert und steht danach im Picker zur Verfügung.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={(v) => setTab(v as "file" | "paste")} className="mt-2">
          <TabsList>
            <TabsTrigger value="file">Datei hochladen</TabsTrigger>
            <TabsTrigger value="paste">Text einfügen</TabsTrigger>
          </TabsList>
          <TabsContent value="file" className="space-y-3 mt-3">
            <Input type="file" accept={ACCEPT} onChange={handleFileChange} />
            {file && <p className="text-xs text-gray-400">Erkannt als: <span className="text-white">{detectSourceType(file.name)}</span></p>}
          </TabsContent>
          <TabsContent value="paste" className="space-y-3 mt-3">
            <div className="flex items-center gap-2">
              <Label className="text-xs text-gray-400">Format:</Label>
              <select
                value={pasteSourceType}
                onChange={(e) => setPasteSourceType(e.target.value as TranscriptSourceType)}
                className="rounded border border-[#2d3136] bg-[#0B1120] px-2 py-1 text-sm"
              >
                <option value="paste">Plain (paste)</option>
                <option value="md">Markdown</option>
                <option value="vtt">VTT</option>
              </select>
            </div>
            <Textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="Transkript-Text einfügen…"
              className="min-h-[200px] bg-[#0B1120] border-[#2d3136]"
            />
          </TabsContent>
        </Tabs>

        <div className="space-y-3 mt-4">
          <div>
            <Label className="text-xs text-gray-400">Titel</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="z.B. Kickoff Mustermann 2026-04-28" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-gray-400">Kunde (optional)</Label>
              <select
                value={customerSlug ?? ""}
                onChange={(e) => setCustomerSlug(e.target.value || null)}
                className="w-full rounded border border-[#2d3136] bg-[#0B1120] px-2 py-2 text-sm"
              >
                <option value="">— Kein Kunde —</option>
                {customers.length > 0 && (
                  <optgroup label="Kunden">
                    {customers.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
                  </optgroup>
                )}
                {shared.length > 0 && (
                  <optgroup label="Shared Hubs">
                    {shared.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
                  </optgroup>
                )}
              </select>
            </div>
            <div>
              <Label className="text-xs text-gray-400">Meeting-Datum (optional)</Label>
              <Input type="date" value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} />
            </div>
          </div>
        </div>

        {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

        <DialogFooter>
          <Button variant="ghost" onClick={() => { reset(); onClose(); }}>Abbrechen</Button>
          <Button onClick={handleSubmit} disabled={submitting}>
            {submitting ? "Lade hoch…" : "Hochladen"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
