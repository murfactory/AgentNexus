// app/[locale]/knowledge/customer/[slug]/page.tsx
"use client";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  customerApi,
  type CustomerDetail,
  type SourceRow,
} from "@/features/knowledge/lib/customer-api";
import { CustomerProfileCard } from "@/features/knowledge/components/customer/CustomerProfileCard";
import { CustomerSourcesList } from "@/features/knowledge/components/customer/CustomerSourcesList";
import { CustomerNotesEditor } from "@/features/knowledge/components/customer/CustomerNotesEditor";
import { CustomerQualityScore } from "@/features/knowledge/components/customer/CustomerQualityScore";
import { CustomerChatEmbed } from "@/features/knowledge/components/customer/CustomerChatEmbed";
import { CustomerIntegrationsCard } from "@/features/knowledge/components/customer/CustomerIntegrationsCard";
import { CustomerSettingsDialog } from "@/features/knowledge/components/customer/CustomerSettingsDialog";

export default function CustomerHubPage() {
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

  // Auto-trigger profile regen when >=10 new chunks since last gen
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

  async function deleteCustomerAndReturn() {
    if (!detail) return;
    const confirmMsg =
      `Kunde "${detail.name}" wirklich löschen?\n\n` +
      `Dabei werden DB-Eintrag, alle Notizen, das Profil und der Azure-Search-Index (${detail.primary_index}) ` +
      `unwiderruflich entfernt. Hochgeladene Dateien sind weg.\n\nFortfahren?`;
    if (!confirm(confirmMsg)) return;
    setDeleteBusy(true);
    try {
      await customerApi.remove(detail.slug);
      router.push(`/${locale}/knowledge/customers`);
    } catch (e: any) {
      alert(`Löschen fehlgeschlagen: ${e?.message ?? e}`);
      setDeleteBusy(false);
    }
  }

  if (loading) return <div className="p-6 text-gray-400">Lade Kunden-Hub …</div>;
  if (err || !detail) return <div className="p-6 text-red-400">{err ?? "Kunde nicht gefunden"}</div>;

  return (
    <div className="min-h-screen bg-[#0B1120] p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <nav className="text-xs text-gray-500">
              <Link href={`/${locale}/knowledge/customers`} className="hover:text-gray-300">Knowledge › Kunden</Link> › {detail.name}
            </nav>
            <div className="mt-1 flex items-center gap-3">
              <div className="h-7 w-1 rounded-full" style={{ backgroundColor: detail.color || "#4a5060" }} />
              <h1 className="text-2xl font-semibold text-white">{detail.name}</h1>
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
                onClick={deleteCustomerAndReturn}
                disabled={deleteBusy}
                className="rounded border border-red-800 bg-red-950/40 px-3 py-1.5 text-sm text-red-300 hover:bg-red-900/60 disabled:opacity-50"
                title="Kunde, Notizen, Profil und Azure-Search-Index löschen"
              >
                {deleteBusy ? "Lösche …" : "Kunde löschen"}
              </button>
            )}
          </div>
        </div>

        {/* Profile */}
        <CustomerProfileCard
          profile={detail.profile}
          updatedAt={detail.profile_updated_at}
          busy={profileBusy}
          onRegenerate={regenerateProfile}
        />

        {/* Sources */}
        <CustomerSourcesList
          customerSlug={detail.slug}
          primaryIndex={detail.primary_index}
          sources={sources}
          onChanged={load}
        />

        {/* Integrations */}
        <CustomerIntegrationsCard customerSlug={detail.slug} />

        {/* Notes */}
        <CustomerNotesEditor
          customerSlug={detail.slug}
          initialNotes={detail.notes_markdown}
          onSaved={load}
        />

        {/* Quality Score */}
        <CustomerQualityScore sources={sources} />

        {/* Chat - mittig-links unten, 2/3-Breite */}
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
