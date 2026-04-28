"use client";
import { useEffect, useState, useRef } from "react";
import { useRouter } from "@/i18n/navigation";
import { transcriptsApi, type MeetingTranscript } from "../../lib/transcripts-api";
import { customerApi, type CustomerSummary } from "../../lib/customer-api";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Label } from "@/shared/components/ui/label";
import { Loader2, RefreshCw, Save, Trash2 } from "lucide-react";

interface Props { id: string }

export function TranscriptDetail({ id }: Props) {
  const router = useRouter();
  const [transcript, setTranscript] = useState<MeetingTranscript | null>(null);
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [shared, setShared] = useState<CustomerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // editable fields
  const [title, setTitle] = useState("");
  const [customerSlug, setCustomerSlug] = useState<string | null>(null);
  const [occurredAt, setOccurredAt] = useState("");
  const [rawText, setRawText] = useState("");
  const [editingRawText, setEditingRawText] = useState(false);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  async function load() {
    try {
      const r = await transcriptsApi.get(id);
      setTranscript(r.transcript);
      setTitle(r.transcript.title);
      setCustomerSlug(r.transcript.customer_slug);
      setOccurredAt(r.transcript.occurred_at ? r.transcript.occurred_at.slice(0, 10) : "");
      setRawText(r.transcript.raw_text);
      setError(null);
    } catch (e: any) {
      setError(e.message ?? "Fehler beim Laden");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    void load();
    void customerApi.list("customers").then((r) => setCustomers(r.customers)).catch(() => {});
    void customerApi.list("shared").then((r) => setShared(r.customers)).catch(() => {});
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Poll while indexing
  useEffect(() => {
    const isIndexing = transcript?.index_status === "indexing" || transcript?.index_status === "pending";
    if (isIndexing && !pollRef.current) {
      pollRef.current = setInterval(() => { void load(); }, 3000);
    } else if (!isIndexing && pollRef.current) {
      clearInterval(pollRef.current); pollRef.current = null;
    }
    return () => { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; } };
  }, [transcript?.index_status]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSave = async () => {
    if (!transcript) return;
    setSaving(true);
    try {
      await transcriptsApi.patch(id, {
        title: title !== transcript.title ? title : undefined,
        customer_slug: customerSlug !== transcript.customer_slug ? customerSlug : undefined,
        occurred_at: (occurredAt || null) !== transcript.occurred_at ? (occurredAt || null) : undefined,
        raw_text: editingRawText && rawText !== transcript.raw_text ? rawText : undefined,
      });
      setEditingRawText(false);
      await load();
    } catch (e: any) {
      alert(`Speichern fehlgeschlagen: ${e.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleReindex = async () => {
    try {
      await transcriptsApi.reindex(id);
      await load();
    } catch (e: any) {
      alert(`Reindex fehlgeschlagen: ${e.message}`);
    }
  };

  const handleDelete = async () => {
    if (!confirm("Transcript endgültig löschen?")) return;
    try {
      await transcriptsApi.delete(id);
      router.push("/knowledge/transcripts");
    } catch (e: any) {
      alert(`Löschen fehlgeschlagen: ${e.message}`);
    }
  };

  if (loading) return <p className="text-sm text-gray-400">Lade Transcript …</p>;
  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!transcript) return <p className="text-sm text-gray-400">Nicht gefunden.</p>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-white">{transcript.title}</h1>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={handleReindex} disabled={transcript.index_status === "indexing"}>
            {transcript.index_status === "indexing" ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-1" />}
            Reindex
          </Button>
          <Button variant="ghost" onClick={handleDelete} className="text-red-400 hover:text-red-300">
            <Trash2 className="w-4 h-4 mr-1" /> Löschen
          </Button>
        </div>
      </div>

      <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-xs text-gray-400">Titel</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs text-gray-400">Meeting-Datum</Label>
            <Input type="date" value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} />
          </div>
          <div className="col-span-2">
            <Label className="text-xs text-gray-400">Kunde</Label>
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
        </div>

        <div className="flex justify-end">
          <Button onClick={handleSave} disabled={saving}>
            <Save className="w-4 h-4 mr-1" /> Speichern
          </Button>
        </div>
      </div>

      <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Status</h3>
          <span className="text-xs text-gray-400">
            {transcript.index_status} · {transcript.chunk_count} chunks
            {transcript.indexed_at && ` · indexed ${new Date(transcript.indexed_at).toLocaleString("de-DE")}`}
          </span>
        </div>
        {transcript.index_error && (
          <pre className="mt-2 text-xs text-red-300 whitespace-pre-wrap bg-[#0B1120] p-2 rounded">{transcript.index_error}</pre>
        )}
      </div>

      {transcript.summary && (
        <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4">
          <h3 className="text-sm font-semibold text-white mb-2">Zusammenfassung</h3>
          <p className="text-sm text-gray-200 whitespace-pre-wrap">{transcript.summary}</p>
        </div>
      )}

      <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold text-white">Rohtext ({transcript.raw_text.length.toLocaleString("de-DE")} Zeichen)</h3>
          <Button variant="ghost" size="sm" onClick={() => setEditingRawText((v) => !v)}>
            {editingRawText ? "Abbrechen" : "Bearbeiten"}
          </Button>
        </div>
        {editingRawText ? (
          <Textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            className="min-h-[400px] font-mono text-xs bg-[#0B1120] border-[#2d3136]"
          />
        ) : (
          <pre className="text-xs text-gray-300 whitespace-pre-wrap max-h-[400px] overflow-y-auto bg-[#0B1120] p-3 rounded">{transcript.raw_text}</pre>
        )}
      </div>
    </div>
  );
}
