"use client";

import { useEffect, useState } from "react";
import { Loader2, Plug } from "lucide-react";
import { Switch } from "@/shared/components/ui/switch";

export function McpAccessToggle() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/mcp/settings")
      .then((r) => r.json())
      .then((d: { enabled?: boolean }) => setEnabled(d.enabled ?? false))
      .catch(() => setEnabled(false));
  }, []);

  async function toggle(value: boolean) {
    const prev = enabled;
    setSaving(true);
    setError(null);
    setEnabled(value);
    try {
      const res = await fetch("/api/mcp/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: value }),
      });
      if (!res.ok) throw new Error("Speichern fehlgeschlagen.");
    } catch (err: unknown) {
      setEnabled(prev);
      setError(err instanceof Error ? err.message : "Unbekannter Fehler.");
    } finally {
      setSaving(false);
    }
  }

  if (enabled === null) {
    return (
      <div className="flex items-center gap-2 p-4 text-sm text-gray-400">
        <Loader2 className="h-4 w-4 animate-spin" />
        Lade…
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-4 p-4 rounded border border-[#2d3136] bg-[#1a1d21]">
        <div className="flex items-start gap-3 min-w-0">
          <Plug className="h-4 w-4 text-cyan-400 mt-0.5 flex-shrink-0" />
          <div>
            <div className="font-medium text-sm text-slate-100">MCP-Zugriff</div>
            <div className="text-sm text-gray-400 mt-1">
              Externen Zugriff auf RSM Nexus über MCP-Clients aktivieren (z.B.{" "}
              <span className="text-slate-300">Claude Desktop</span>). Benötigt
              einen separaten Entra-Token. Mehr Infos in der internen Dokumentation.
            </div>
          </div>
        </div>
        <Switch
          checked={enabled}
          onCheckedChange={toggle}
          disabled={saving}
          aria-label="MCP-Zugriff aktivieren"
          className="flex-shrink-0"
        />
      </div>

      {error && (
        <div className="px-3 py-2 rounded text-xs text-red-300 bg-red-500/5 border border-red-500/20">
          {error}
        </div>
      )}
    </div>
  );
}
