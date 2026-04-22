"use client";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  customerApi,
  type CustomerDetail,
  type SourceRow,
} from "../../lib/customer-api";
import { usePageTitle } from "@/shared/components/page-title";
import { CustomerProfileCard } from "./CustomerProfileCard";
import { CustomerSourcesList } from "./CustomerSourcesList";
import { CustomerNotesEditor } from "./CustomerNotesEditor";
import { CustomerQualityScore } from "./CustomerQualityScore";
import { CustomerChatEmbed } from "./CustomerChatEmbed";
import { CustomerIntegrationsCard } from "./CustomerIntegrationsCard";
import { CustomerSettingsDialog } from "./CustomerSettingsDialog";

interface Props {
  /** "customers" or "shared" — controls the back-redirect target after delete
   *  plus button wording ("Kunde löschen" vs "Bereich löschen"). */
  scope: "customers" | "shared";
}

export function CustomerHubDetail({ scope }: Props) {
  const params = useParams<{ locale: string; slug: string }>();
  const router = useRouter();
  const locale = params?.locale ?? "de";
  const slug = params?.slug ?? "";

  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [sources, setSources] = useState<SourceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  usePageTitle(detail?.name ?? (scope === "shared" ? "Wissensbereich" : "Kunde"));

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const [d, s] = await Promise.all([customerApi.get(slug), customerApi.sources(slug)]);
      setDetail(d.customer); setSources(s.sources);
    } catch (e: any) {
      setErr(e.message ?? "Fehler");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => { if (slug) void load(); }, [slug, load]);

  useEffect(() => {
    if (!detail) return;
    const chunkCount = sources.reduce((sum, s) => sum + s.chunkCount, 0);
    const last = detail.profile_chunk_count_at_last_gen ?? 0;
    if (chunkCount - last >= 10 && !profileBusy) {
      void regenerateProfile();
    }
  }, [detail?.id, sources]); // eslint-disable-line

  async function regenerateProfile() {
    if (!slug) return;
    setProfileBusy(true);
    try {
      await customerApi.regenerateProfile(slug);
      await load();
    } catch (e) {
      console.error("Profile regeneration failed:", e);
    } finally {
      setProfileBusy(false);
    }
  }

  async function deleteAndReturn() {
    if (!detail) return;
    const kind = detail.is_shared ? "Bereich" : "Kunde";
    const confirmMsg =
      `${kind} "${detail.name}" wirklich löschen?\n\n` +
      `Dabei werden DB-Eintrag, alle Notizen, das Profil und der Azure-Search-Index (${detail.primary_index}) ` +
      `unwiderruflich entfernt. Hochgeladene Dateien sind weg.\n\nFortfahren?`;
    if (!confirm(confirmMsg)) return;
    setDeleteBusy(true);
    try {
      await customerApi.remove(detail.slug);
      router.push(`/${locale}/knowledge/${scope}`);
    } catch (e: any) {
      alert(`Löschen fehlgeschlagen: ${e?.message ?? e}`);
      setDeleteBusy(false);
    }
  }

  if (loading) return <div className="p-6 text-gray-400">Lade …</div>;
  if (err || !detail) return <div className="p-6 text-red-400">{err ?? "Nicht gefunden"}</div>;

  const deleteLabel = detail.is_shared ? "Bereich löschen" : "Kunde löschen";
  const deleteTitle = detail.is_shared
    ? "Bereich, Notizen, Profil und Azure-Search-Index löschen"
    : "Kunde, Notizen, Profil und Azure-Search-Index löschen";

  return (
    <div className="p-6">
      <div className="space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <div className="h-7 w-1 rounded-full" style={{ backgroundColor: detail.color || "#4a5060" }} />
              <h1 className="text-2xl font-semibold text-white">{detail.name}</h1>
              {detail.is_shared && (
                <span className="rounded bg-blue-950/60 border border-blue-800 px-2 py-0.5 text-xs text-blue-300">
                  Geteilt
                </span>
              )}
              {detail.bc_version && (
                <span className="rounded bg-[#2d3136] px-2 py-0.5 text-xs text-gray-300">BC {detail.bc_version}</span>
              )}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={regenerateProfile}
              disabled={profileBusy}
              className="rounded border border-[#2d3136] px-3 py-1.5 text-sm text-gray-200 hover:bg-[#2d3136] disabled:opacity-50"
            >
              {profileBusy ? "Generiere …" : "Profil neu generieren"}
            </button>
            <button
              onClick={() => setSettingsOpen(true)}
              className="rounded border border-[#2d3136] px-3 py-1.5 text-sm text-gray-200 hover:bg-[#2d3136]"
            >
              Einstellungen
            </button>
            {detail.can_delete && (
              <button
                onClick={deleteAndReturn}
                disabled={deleteBusy}
                className="rounded border border-red-800 bg-red-950/40 px-3 py-1.5 text-sm text-red-300 hover:bg-red-900/60 disabled:opacity-50"
                title={deleteTitle}
              >
                {deleteBusy ? "Lösche …" : deleteLabel}
              </button>
            )}
          </div>
        </div>

        <CustomerProfileCard
          profile={detail.profile}
          updatedAt={detail.profile_updated_at}
          busy={profileBusy}
          onRegenerate={regenerateProfile}
        />

        <CustomerSourcesList
          customerSlug={detail.slug}
          primaryIndex={detail.primary_index}
          sources={sources}
          onChanged={load}
        />

        <CustomerIntegrationsCard customerSlug={detail.slug} />

        <CustomerNotesEditor
          customerSlug={detail.slug}
          initialNotes={detail.notes_markdown}
          onSaved={load}
        />

        <CustomerQualityScore sources={sources} />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <CustomerChatEmbed customerSlug={detail.slug} customerName={detail.name} />
          </div>
        </div>

        <CustomerSettingsDialog
          open={settingsOpen}
          mode="edit"
          initial={detail}
          onClose={() => setSettingsOpen(false)}
          onSaved={() => { setSettingsOpen(false); void load(); }}
        />
      </div>
    </div>
  );
}
