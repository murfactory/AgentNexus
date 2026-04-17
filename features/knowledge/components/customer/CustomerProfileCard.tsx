// features/knowledge/components/customer/CustomerProfileCard.tsx
"use client";
import type { CustomerProfile } from "../../lib/customer-api";
import { MermaidRenderer } from "./MermaidRenderer";

interface Props {
  profile: CustomerProfile | null;
  updatedAt: string | null;
  busy: boolean;
  onRegenerate: () => void;
}

export function CustomerProfileCard({ profile, updatedAt, busy, onRegenerate }: Props) {
  if (!profile) {
    return (
      <div className="rounded-lg border border-dashed border-[#2d3136] bg-[#1a1d21] p-6 text-center">
        <p className="text-sm text-gray-400">
          Noch kein Profil vorhanden. Lade Quellen hoch oder verknüpfe ein Dev-Board-Projekt, dann klick auf „Profil generieren".
        </p>
        <button
          onClick={onRegenerate}
          disabled={busy}
          className="mt-3 rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-500 disabled:opacity-50"
        >
          {busy ? "Generiere …" : "Profil jetzt generieren"}
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-5">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {profile.overview && (
            <Section title="Überblick"><p className="whitespace-pre-wrap text-gray-200">{profile.overview}</p></Section>
          )}
          {profile.bc_setup && (
            <Section title="BC Setup"><p className="whitespace-pre-wrap text-gray-200">{profile.bc_setup}</p></Section>
          )}
          {profile.integrations && (
            <Section title="Integrationen"><p className="whitespace-pre-wrap text-gray-200">{profile.integrations}</p></Section>
          )}
          {profile.specialties.length > 0 && (
            <Section title="Besonderheiten">
              <ul className="list-disc space-y-1 pl-5 text-gray-200">
                {profile.specialties.map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </Section>
          )}
        </div>
        <div>
          <Section title="Prozess-Übersicht">
            {profile.mermaid
              ? <MermaidRenderer source={profile.mermaid} />
              : <p className="text-sm text-gray-500">Noch nicht genug Material für ein Prozess-Diagramm.</p>}
          </Section>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between text-xs text-gray-500">
        <span>{updatedAt ? `Zuletzt aktualisiert: ${formatRel(updatedAt)}` : ""}</span>
        <button onClick={onRegenerate} disabled={busy} className="text-blue-400 hover:underline disabled:opacity-50">
          {busy ? "Wird aktualisiert …" : "neu generieren"}
        </button>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="mb-1 text-xs uppercase tracking-wider text-gray-500">{title}</h4>
      {children}
    </div>
  );
}

function formatRel(iso: string): string {
  const h = (Date.now() - new Date(iso).getTime()) / 3_600_000;
  if (h < 1) return "gerade eben";
  if (h < 24) return `vor ${Math.floor(h)} Stunden`;
  return `vor ${Math.floor(h / 24)} Tagen`;
}
