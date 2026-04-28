"use client";
import { useEffect, useMemo, useState, useRef } from "react";
import { transcriptsApi, type MeetingTranscript } from "../../lib/transcripts-api";
import { customerApi, type CustomerSummary } from "../../lib/customer-api";
import { TranscriptCard } from "./TranscriptCard";
import { TranscriptUploadDialog } from "./TranscriptUploadDialog";

export function TranscriptsOverview() {
  const [transcripts, setTranscripts] = useState<MeetingTranscript[]>([]);
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [shared, setShared] = useState<CustomerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [customerFilter, setCustomerFilter] = useState<string>(""); // "", "__none__", or slug
  const [dialogOpen, setDialogOpen] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const customerNameMap = useMemo(() => {
    const m = new Map<string, string>();
    [...customers, ...shared].forEach((c) => m.set(c.slug, c.name));
    return m;
  }, [customers, shared]);

  async function load() {
    setError(null);
    try {
      const r = await transcriptsApi.list({
        customer: customerFilter || undefined,
        q: search.trim() || undefined,
      });
      setTranscripts(r.transcripts);
    } catch (e: any) {
      setError(e.message ?? "Fehler beim Laden");
    } finally {
      setLoading(false);
    }
  }

  // Initial load + customer-list once
  useEffect(() => {
    setLoading(true);
    void load();
    void customerApi.list("customers").then((r) => setCustomers(r.customers)).catch(() => {});
    void customerApi.list("shared").then((r) => setShared(r.customers)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-load on filter change
  useEffect(() => {
    setLoading(true);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerFilter, search]);

  // Poll while any transcript is still indexing
  useEffect(() => {
    const anyIndexing = transcripts.some((t) => t.index_status === "indexing" || t.index_status === "pending");
    if (anyIndexing && !pollRef.current) {
      pollRef.current = setInterval(() => { void load(); }, 5000);
    } else if (!anyIndexing && pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    return () => {
      if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transcripts]);

  const handleDelete = async (id: string) => {
    if (!confirm("Transcript wirklich löschen?")) return;
    try {
      await transcriptsApi.delete(id);
      setTranscripts((prev) => prev.filter((t) => t.id !== id));
    } catch (e: any) {
      alert(`Löschen fehlgeschlagen: ${e.message}`);
    }
  };

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-white">Meeting-Transcripte</h1>
        <button
          onClick={() => setDialogOpen(true)}
          className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-500"
        >
          + Neues Transcript
        </button>
      </div>

      <div className="mb-4 flex flex-wrap gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Im Titel suchen…"
          className="w-64 rounded border border-[#2d3136] bg-[#1a1d21] px-3 py-2 text-sm text-white"
        />
        <select
          value={customerFilter}
          onChange={(e) => setCustomerFilter(e.target.value)}
          className="rounded border border-[#2d3136] bg-[#1a1d21] px-3 py-2 text-sm text-white"
        >
          <option value="">Alle</option>
          <option value="__none__">— Kein Kunde —</option>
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

      {loading && <p className="text-sm text-gray-400">Lade Transcripte …</p>}
      {error && <p className="text-sm text-red-400">{error}</p>}
      {!loading && !error && transcripts.length === 0 && (
        <div className="rounded border border-dashed border-[#2d3136] p-8 text-center">
          <p className="text-sm text-gray-400">
            Noch keine Transcripte. Klick oben auf „+ Neues Transcript", um eines hochzuladen.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3">
        {transcripts.map((t) => (
          <TranscriptCard
            key={t.id}
            transcript={t}
            customerName={t.customer_slug ? customerNameMap.get(t.customer_slug) : null}
            onDelete={() => handleDelete(t.id)}
          />
        ))}
      </div>

      <TranscriptUploadDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onUploaded={() => { setDialogOpen(false); void load(); }}
      />
    </div>
  );
}
