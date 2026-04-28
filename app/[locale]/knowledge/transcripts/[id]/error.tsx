"use client";
import { useEffect } from "react";
import { Link } from "@/i18n/navigation";

export default function TranscriptError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error("[transcript-detail-error]", error); }, [error]);
  return (
    <div className="p-6">
      <h1 className="text-xl font-semibold text-white mb-3">Transcript konnte nicht geladen werden</h1>
      <p className="text-sm text-gray-400 mb-4">{error.message}</p>
      <div className="flex gap-2">
        <button onClick={reset} className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-500">
          Erneut versuchen
        </button>
        <Link href="/knowledge/transcripts" className="rounded border border-[#2d3136] px-3 py-1.5 text-sm text-white hover:border-blue-500/40">
          Zurück zur Übersicht
        </Link>
      </div>
    </div>
  );
}
