"use client";
import { useEffect } from "react";
import Link from "next/link";

export default function CustomerHubError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Kundenhub render error:", error);
  }, [error]);

  return (
    <div className="min-h-screen bg-[#0B1120] p-6">
      <div className="mx-auto max-w-2xl space-y-4">
        <nav className="text-xs text-gray-500">
          <Link href="/de/knowledge/customers" className="hover:text-gray-300">
            Knowledge › Kunden
          </Link>
        </nav>
        <h1 className="text-xl font-semibold text-red-300">
          Fehler beim Laden des Kunden-Hubs
        </h1>
        <p className="text-sm text-gray-300">
          Eine Komponente konnte nicht gerendert werden. Details siehst du in der
          Browser-Konsole (F12).
        </p>
        <pre className="overflow-auto rounded border border-red-900 bg-red-950/30 p-3 text-xs text-red-200">
          {error.message}
          {error.digest ? `\n\ndigest: ${error.digest}` : ""}
        </pre>
        <div className="flex gap-2">
          <button
            onClick={reset}
            className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-500"
          >
            Neu versuchen
          </button>
          <Link
            href="/de/knowledge/customers"
            className="rounded border border-[#2d3136] px-3 py-1.5 text-sm text-gray-200 hover:bg-[#2d3136]"
          >
            Zurück zur Kundenliste
          </Link>
        </div>
      </div>
    </div>
  );
}
