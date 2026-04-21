"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  customerApi,
  type ConnectorMeta,
  type ConnectorType,
  type IntegrationSource,
} from "../../lib/customer-api";

interface Props {
  customerSlug: string;
}

const INTERVAL_OPTIONS = [15, 30, 60, 180, 360, 720, 1440];

export function CustomerIntegrationsCard({ customerSlug }: Props) {
  const [sources, setSources] = useState<IntegrationSource[]>([]);
  const [connectors, setConnectors] = useState<ConnectorMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const r = await customerApi.integrations.list(customerSlug);
      setSources(r.sources);
      setConnectors(r.connectors);
    } catch (e: any) {
      setErr(e.message ?? "Fehler beim Laden");
    } finally {
      setLoading(false);
    }
  }, [customerSlug]);

  useEffect(() => { void load(); }, [load]);

  async function triggerSync(id: string) {
    setSyncingId(id);
    try {
      await customerApi.integrations.sync(customerSlug, id);
    } catch (e: any) {
      alert(e.message ?? "Sync fehlgeschlagen");
    } finally {
      setSyncingId(null);
      void load();
    }
  }

  async function toggleEnabled(src: IntegrationSource) {
    try {
      await customerApi.integrations.patch(customerSlug, src.id, { enabled: !src.enabled });
      void load();
    } catch (e: any) {
      alert(e.message ?? "Fehler");
    }
  }

  async function remove(src: IntegrationSource) {
    if (!confirm(`Integration "${src.display_name || src.source_ref}" entfernen?`)) return;
    try {
      await customerApi.integrations.remove(customerSlug, src.id);
      void load();
    } catch (e: any) {
      alert(e.message ?? "Fehler");
    }
  }

  const connectorByType = useMemo(
    () => Object.fromEntries(connectors.map((c) => [c.type, c])) as Record<ConnectorType, ConnectorMeta>,
    [connectors],
  );

  return (
    <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white">Integrationen</h3>
          <p className="text-xs text-gray-500">Externe Quellen, die automatisch in den Kunden-Index synchronisiert werden.</p>
        </div>
        <button
          onClick={() => setAddOpen(true)}
          className="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
        >
          + Integration hinzufügen
        </button>
      </div>

      {err && <p className="mb-3 text-xs text-red-400">{err}</p>}
      {loading && <p className="text-xs text-gray-400">Lade …</p>}

      {!loading && sources.length === 0 && (
        <p className="text-xs text-gray-500">
          Noch keine Integrationen. Füge z.B. eine SharePoint-Site oder einen DevOps-Projekt-Link hinzu,
          damit sich der Kunden-Index automatisch aktualisiert.
        </p>
      )}

      {!loading && sources.length > 0 && (
        <div className="space-y-2">
          {sources.map((s) => {
            const meta = connectorByType[s.connector_type];
            return (
              <div key={s.id} className="rounded border border-[#2d3136] bg-[#0B1120] p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-[#2d3136] px-2 py-0.5 text-[10px] uppercase text-gray-300">
                        {meta?.label ?? s.connector_type}
                      </span>
                      <span className="truncate text-sm text-white" title={s.source_ref}>
                        {s.display_name || s.source_ref}
                      </span>
                      {!meta?.implemented && (
                        <span className="rounded border border-orange-700 bg-orange-950/40 px-1.5 py-0.5 text-[10px] text-orange-300">
                          In Entwicklung
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-[11px] text-gray-500" title={s.source_ref}>
                      {s.source_ref}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-gray-400">
                      <SyncStatusPill source={s} />
                      <span>Intervall: {formatInterval(s.sync_interval_minutes)}</span>
                      {s.last_sync_at && (
                        <span title={new Date(s.last_sync_at).toLocaleString("de-DE")}>
                          Zuletzt: {relativeTime(s.last_sync_at)}
                        </span>
                      )}
                    </div>
                    {s.last_sync_error && (
                      <p className="mt-2 text-[11px] text-red-400" title={s.last_sync_error}>
                        {truncate(s.last_sync_error, 180)}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <button
                      onClick={() => triggerSync(s.id)}
                      disabled={syncingId === s.id || !meta?.implemented}
                      className="rounded border border-[#2d3136] px-2 py-1 text-[11px] text-gray-200 hover:bg-[#2d3136] disabled:opacity-40"
                      title={meta?.implemented ? "Jetzt synchronisieren" : "Connector noch nicht implementiert"}
                    >
                      {syncingId === s.id ? "Sync …" : "Jetzt syncen"}
                    </button>
                    <button
                      onClick={() => toggleEnabled(s)}
                      className="rounded border border-[#2d3136] px-2 py-1 text-[11px] text-gray-300 hover:bg-[#2d3136]"
                    >
                      {s.enabled ? "Deaktivieren" : "Aktivieren"}
                    </button>
                    <button
                      onClick={() => remove(s)}
                      className="rounded px-2 py-1 text-[11px] text-red-400 hover:underline"
                    >
                      Entfernen
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {addOpen && (
        <AddIntegrationDialog
          customerSlug={customerSlug}
          connectors={connectors}
          onClose={() => setAddOpen(false)}
          onSaved={() => { setAddOpen(false); void load(); }}
        />
      )}
    </div>
  );
}

function SyncStatusPill({ source }: { source: IntegrationSource }) {
  if (!source.enabled) {
    return <span className="rounded border border-gray-700 px-1.5 py-0.5 text-[10px] text-gray-500">Deaktiviert</span>;
  }
  const status = source.last_sync_status;
  if (!status) return <span className="rounded border border-gray-700 px-1.5 py-0.5 text-[10px] text-gray-400">Noch nie</span>;
  const map: Record<string, string> = {
    success: "border-green-700 text-green-400",
    error: "border-red-700 text-red-400",
    running: "border-blue-700 text-blue-400",
    skipped: "border-gray-700 text-gray-400",
  };
  return <span className={`rounded border px-1.5 py-0.5 text-[10px] ${map[status] ?? ""}`}>{status}</span>;
}

function formatInterval(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = minutes / 60;
  if (hours < 24) return `${hours} h`;
  return `${hours / 24} Tage`;
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "gerade eben";
  if (min < 60) return `vor ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `vor ${h} h`;
  const d = Math.floor(h / 24);
  return `vor ${d} Tagen`;
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + "…" : s;
}

interface AddDialogProps {
  customerSlug: string;
  connectors: ConnectorMeta[];
  onClose: () => void;
  onSaved: () => void;
}

function AddIntegrationDialog({ customerSlug, connectors, onClose, onSaved }: AddDialogProps) {
  const available = connectors.filter((c) => c.type !== "manual");
  const [type, setType] = useState<ConnectorType>(available[0]?.type ?? "sharepoint");
  const [sourceRef, setSourceRef] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [interval, setInterval] = useState(60);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const selected = connectors.find((c) => c.type === type);

  async function submit() {
    setBusy(true); setErr(null);
    try {
      await customerApi.integrations.create(customerSlug, {
        connectorType: type,
        sourceRef: sourceRef.trim(),
        displayName: displayName.trim() || undefined,
        syncIntervalMinutes: interval,
        enabled: true,
      });
      onSaved();
    } catch (e: any) {
      setErr(e.message ?? "Fehler");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-lg border border-[#2d3136] bg-[#1a1d21] p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 text-lg font-semibold text-white">Integration hinzufügen</h2>

        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs text-gray-400">Typ</span>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as ConnectorType)}
              className="w-full rounded border border-[#2d3136] bg-[#0B1120] px-2 py-1.5 text-sm text-white"
            >
              {available.map((c) => (
                <option key={c.type} value={c.type}>
                  {c.label}{c.implemented ? "" : " (in Entwicklung)"}
                </option>
              ))}
            </select>
            {selected && <p className="mt-1 text-[11px] text-gray-500">{selected.description}</p>}
          </label>

          <label className="block">
            <span className="mb-1 block text-xs text-gray-400">Quell-Referenz</span>
            <input
              value={sourceRef}
              onChange={(e) => setSourceRef(e.target.value)}
              placeholder={placeholderFor(type)}
              className="w-full rounded border border-[#2d3136] bg-[#0B1120] px-2 py-1.5 text-sm text-white"
            />
            <p className="mt-1 text-[11px] text-gray-500">{hintFor(type)}</p>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs text-gray-400">Anzeigename (optional)</span>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded border border-[#2d3136] bg-[#0B1120] px-2 py-1.5 text-sm text-white"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs text-gray-400">Sync-Intervall</span>
            <select
              value={interval}
              onChange={(e) => setInterval(Number(e.target.value))}
              className="w-full rounded border border-[#2d3136] bg-[#0B1120] px-2 py-1.5 text-sm text-white"
            >
              {INTERVAL_OPTIONS.map((m) => (
                <option key={m} value={m}>{formatInterval(m)}</option>
              ))}
            </select>
          </label>

          {err && <p className="text-sm text-red-400">{err}</p>}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onClose}
            disabled={busy}
            className="rounded border border-[#2d3136] px-3 py-1.5 text-sm text-gray-300 hover:bg-[#2d3136]"
          >
            Abbrechen
          </button>
          <button
            onClick={submit}
            disabled={busy || !sourceRef.trim()}
            className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {busy ? "Speichert …" : "Speichern"}
          </button>
        </div>
      </div>
    </div>
  );
}

function placeholderFor(type: ConnectorType): string {
  switch (type) {
    case "sharepoint": return "https://contoso.sharepoint.com/sites/kunde";
    case "teams":      return "19:abc...@thread.tacv2";
    case "devops":     return "https://dev.azure.com/org/project";
    case "github":     return "github.com/org/repo";
    default:           return "";
  }
}

function hintFor(type: ConnectorType): string {
  switch (type) {
    case "sharepoint": return "URL der Site oder einer Dokumentbibliothek. Greift via Microsoft Graph zu.";
    case "teams":      return "Channel-ID des Teams-Kanals.";
    case "devops":     return "Azure DevOps Projekt-URL. Syncht Work Items und Wiki.";
    case "github":     return "GitHub-Repo im Format org/repo.";
    default:           return "";
  }
}
