// features/knowledge/components/customer/CustomerSourcesList.tsx
"use client";
import { useRef, useState } from "react";
import type { SourceRow } from "../../lib/customer-api";

interface Props {
  customerSlug: string;
  primaryIndex: string;
  sources: SourceRow[];
  onChanged: () => void;
}

const ACCEPTED_EXTENSIONS =
  ".al,.md,.txt,.json,.xml,.ts,.js,.html,.css,.yaml,.yml,.pdf,.zip,.xlsx,.xlsm,.csv,.docx,.png,.jpg,.jpeg,.tiff,.tif,.bmp";

export function CustomerSourcesList({ primaryIndex, sources, onChanged }: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function deleteSource(filename: string) {
    if (!confirm(`"${filename}" wirklich entfernen?`)) return;
    const url = `/api/knowledge-base?filename=${encodeURIComponent(filename)}&indexName=${encodeURIComponent(primaryIndex)}`;
    const r = await fetch(url, { method: "DELETE" });
    if (!r.ok) { alert("Löschen fehlgeschlagen"); return; }
    onChanged();
  }

  async function uploadOne(file: File): Promise<void> {
    const formData = new FormData();
    formData.append("file", file);
    // POST reads targetIndex from the FormData body (not query), see app/api/knowledge-base/route.ts.
    formData.append("targetIndex", primaryIndex);
    // Stream the SSE response so the request finishes only when indexing is complete,
    // matching the behavior of the global Knowledge-Base upload flow.
    const res = await fetch(`/api/knowledge-base`, {
      method: "POST",
      body: formData,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(text || `Upload fehlgeschlagen (${res.status})`);
    }
    const reader = res.body?.getReader();
    if (!reader) return;
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value);
      for (const line of chunk.split("\n\n")) {
        if (!line.startsWith("data: ")) continue;
        try {
          const data = JSON.parse(line.slice("data: ".length));
          if (data.status === "error") {
            throw new Error(data.message || data.log || "Upload fehlgeschlagen");
          }
        } catch (e: any) {
          // Non-JSON SSE payloads are ignored; only bubble up real errors.
          if (e instanceof Error && e.message && !e.message.startsWith("Unexpected")) {
            throw e;
          }
        }
      }
    }
  }

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);
    setUploading(true);
    const list = Array.from(files);
    setProgress({ current: 0, total: list.length });
    try {
      for (let i = 0; i < list.length; i++) {
        setProgress({ current: i + 1, total: list.length });
        await uploadOne(list[i]);
      }
      setProgress(null);
      onChanged();
    } catch (e: any) {
      setError(e?.message ?? "Upload fehlgeschlagen");
      setProgress(null);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-white">Quellen ({sources.length})</h3>
        <div className="flex items-center gap-3">
          {uploading && progress && (
            <span className="text-xs text-gray-400">Lade {progress.current}/{progress.total} hoch …</span>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            + Quelle hochladen
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_EXTENSIONS}
            onChange={(e) => void handleFiles(e.target.files)}
            className="hidden"
          />
        </div>
      </div>

      {error && (
        <div className="mb-3 rounded border border-red-800 bg-red-950/40 px-3 py-2 text-xs text-red-300">
          {error}
        </div>
      )}

      {sources.length === 0 ? (
        <p className="text-sm text-gray-500">Noch keine Quellen für diesen Kunden.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-gray-500">
              <tr>
                <th className="py-2 pr-3">Quelle</th>
                <th className="py-2 pr-3">Typ</th>
                <th className="py-2 pr-3">Chunks</th>
                <th className="py-2 pr-3">Freshness</th>
                <th className="py-2 pr-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2d3136]">
              {sources.map((s) => (
                <tr key={s.source} className="text-gray-200">
                  <td className="max-w-[360px] truncate py-2 pr-3" title={s.source}>{s.source}</td>
                  <td className="py-2 pr-3 text-gray-400">{s.metadataType ?? "–"}</td>
                  <td className="py-2 pr-3">{s.chunkCount}</td>
                  <td className="py-2 pr-3"><FreshnessAmpel f={s.freshness} ts={s.latestIndexedAt} /></td>
                  <td className="py-2 pr-3 text-right">
                    <button onClick={() => deleteSource(s.source)} className="text-xs text-red-400 hover:underline">löschen</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function FreshnessAmpel({ f, ts }: { f: SourceRow["freshness"]; ts: string | null }) {
  const color = f === "green" ? "bg-green-500" : f === "yellow" ? "bg-yellow-500" : f === "red" ? "bg-red-500" : "bg-gray-500";
  const label = f === "green" ? "frisch" : f === "yellow" ? "in Ordnung" : f === "red" ? "veraltet" : "unbekannt";
  const hover = ts ? new Date(ts).toLocaleString("de-DE") : "kein Timestamp";
  return (
    <span className="inline-flex items-center gap-2" title={hover}>
      <span className={`h-2.5 w-2.5 rounded-full ${color}`} />
      <span className="text-xs text-gray-400">{label}</span>
    </span>
  );
}
