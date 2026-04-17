// features/knowledge/components/customer/CustomerSourcesList.tsx
"use client";
import type { SourceRow } from "../../lib/customer-api";

interface Props {
  customerSlug: string;
  primaryIndex: string;
  sources: SourceRow[];
  onChanged: () => void;
}

export function CustomerSourcesList({ primaryIndex, sources, onChanged }: Props) {
  async function deleteSource(filename: string) {
    if (!confirm(`"${filename}" wirklich entfernen?`)) return;
    const url = `/api/knowledge-base?filename=${encodeURIComponent(filename)}&indexName=${encodeURIComponent(primaryIndex)}`;
    const r = await fetch(url, { method: "DELETE" });
    if (!r.ok) { alert("Löschen fehlgeschlagen"); return; }
    onChanged();
  }

  return (
    <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white">Quellen ({sources.length})</h3>
        {/* TODO: Upload-Zone in Folge-Feature (Universal Dropzone) eingebaut */}
      </div>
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
