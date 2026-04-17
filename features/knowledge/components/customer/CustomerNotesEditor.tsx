// features/knowledge/components/customer/CustomerNotesEditor.tsx
"use client";
import { useEffect, useState } from "react";
import { customerApi } from "../../lib/customer-api";

interface Props {
  customerSlug: string;
  initialNotes?: string | null;
  onSaved: () => void;
}

export function CustomerNotesEditor({ customerSlug, initialNotes, onSaved }: Props) {
  const [notes, setNotes] = useState(initialNotes ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // Sync when the parent reloads detail (e.g. after another save).
  useEffect(() => {
    if (!busy) setNotes(initialNotes ?? "");
  }, [initialNotes]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    setBusy(true); setMsg(null);
    try {
      const r = await customerApi.saveNotes(customerSlug, notes);
      setMsg(`Gespeichert: ${r.chunks_indexed} Chunks neu, ${r.chunks_deleted} alte entfernt`);
      onSaved();
    } catch (e: any) {
      setMsg(`Fehler: ${e.message ?? e}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-5">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-white">Notizen</h3>
        <p className="text-xs text-gray-500">Dieser Text wird indexiert und erscheint als Quelle „internal-notes" im Kunden-Chat.</p>
      </div>
      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="z.B. Ansprechpartner, Prozess-Eigenheiten, Besonderheiten …"
        className="h-48 w-full resize-y rounded border border-[#2d3136] bg-[#0B1120] p-3 text-sm text-white"
      />
      <div className="mt-3 flex items-center justify-between">
        <span className="text-xs text-gray-500">{notes.length} Zeichen · max. 50.000</span>
        <div className="flex items-center gap-3">
          {msg && <span className="text-xs text-gray-400">{msg}</span>}
          <button
            onClick={save}
            disabled={busy || notes.length > 50_000}
            className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {busy ? "Speichert …" : "Notizen speichern"}
          </button>
        </div>
      </div>
    </div>
  );
}
