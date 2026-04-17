// features/knowledge/components/customer/CustomerSettingsDialog.tsx
"use client";
import { useEffect, useState } from "react";
import { customerApi, type CustomerDetail, type CustomerSummary } from "../../lib/customer-api";

interface Props {
  open: boolean;
  mode: "create" | "edit";
  initial?: CustomerDetail | CustomerSummary;
  onClose: () => void;
  onSaved: (c: CustomerSummary) => void;
}

export function CustomerSettingsDialog({ open, mode, initial, onClose, onSaved }: Props) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [primaryIndex, setPrimaryIndex] = useState("");
  const [bcVersion, setBcVersion] = useState("");
  const [color, setColor] = useState("#4a5060");
  const [sharepointUrl, setSharepointUrl] = useState("");
  const [teamsChannelId, setTeamsChannelId] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (initial) {
      setName(initial.name);
      setSlug(initial.slug);
      setPrimaryIndex(initial.primary_index);
      setBcVersion(initial.bc_version ?? "");
      setColor(initial.color ?? "#4a5060");
      setSharepointUrl(initial.sharepoint_url ?? "");
      setTeamsChannelId(initial.teams_channel_id ?? "");
    } else {
      setName(""); setSlug(""); setPrimaryIndex("");
      setBcVersion(""); setColor("#4a5060");
      setSharepointUrl(""); setTeamsChannelId("");
    }
    setErr(null);
  }, [initial, open]);

  async function submit() {
    setBusy(true); setErr(null);
    try {
      if (mode === "create") {
        const res = await customerApi.create({
          name, slug: slug || undefined, primaryIndex: primaryIndex || undefined,
          bcVersion: bcVersion || undefined, color: color || undefined,
          sharepointUrl: sharepointUrl || undefined, teamsChannelId: teamsChannelId || undefined,
        });
        onSaved(res.customer);
      } else if (initial) {
        const res = await customerApi.patch(initial.slug, {
          name, color, bcVersion: bcVersion || undefined,
          sharepointUrl: sharepointUrl || undefined, teamsChannelId: teamsChannelId || undefined,
        });
        onSaved(res.customer);
      }
      onClose();
    } catch (e: any) {
      setErr(e.message || "Fehler beim Speichern");
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-lg border border-[#2d3136] bg-[#1a1d21] p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 text-lg font-semibold text-white">
          {mode === "create" ? "Neuer Kunde" : "Kunde bearbeiten"}
        </h2>

        <div className="space-y-3">
          <Field label="Name">
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
          </Field>

          {mode === "create" && (
            <>
              <Field label="Slug (optional, sonst aus Namen abgeleitet)">
                <input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="fischer-gmbh" className={inputCls} />
              </Field>
              <Field label="Primary Index (optional, Default: customer-<slug>)">
                <input value={primaryIndex} onChange={(e) => setPrimaryIndex(e.target.value)} placeholder="customer-fischer-gmbh" className={inputCls} />
              </Field>
            </>
          )}

          <Field label="BC-Version">
            <input value={bcVersion} onChange={(e) => setBcVersion(e.target.value)} placeholder="24.3" className={inputCls} />
          </Field>

          <Field label="Farbe">
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-9 w-full cursor-pointer rounded border border-[#2d3136] bg-[#0B1120]" />
          </Field>

          <Field label="SharePoint URL (optional)">
            <input value={sharepointUrl} onChange={(e) => setSharepointUrl(e.target.value)} className={inputCls} />
          </Field>

          <Field label="Teams Channel ID (optional)">
            <input value={teamsChannelId} onChange={(e) => setTeamsChannelId(e.target.value)} className={inputCls} />
          </Field>

          {err && <p className="text-sm text-red-400">{err}</p>}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} disabled={busy} className="rounded border border-[#2d3136] px-3 py-1.5 text-sm text-gray-300 hover:bg-[#2d3136]">Abbrechen</button>
          <button onClick={submit} disabled={busy || !name.trim()} className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-500 disabled:opacity-50">
            {busy ? "Speichert…" : "Speichern"}
          </button>
        </div>
      </div>
    </div>
  );
}

const inputCls = "w-full rounded border border-[#2d3136] bg-[#0B1120] px-2 py-1.5 text-sm text-white";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-gray-400">{label}</span>
      {children}
    </label>
  );
}
