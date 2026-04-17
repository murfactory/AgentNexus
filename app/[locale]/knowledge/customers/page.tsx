// app/[locale]/knowledge/customers/page.tsx
"use client";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { customerApi, type CustomerSummary, type CustomerIndexLimit } from "@/features/knowledge/lib/customer-api";
import { CustomerCard } from "@/features/knowledge/components/customer/CustomerCard";
import { CustomerSettingsDialog } from "@/features/knowledge/components/customer/CustomerSettingsDialog";

export default function CustomersOverviewPage() {
  const params = useParams<{ locale: string }>();
  const locale = params?.locale ?? "de";

  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [limit, setLimit] = useState<CustomerIndexLimit | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);

  async function load() {
    setLoading(true); setErr(null);
    try {
      const r = await customerApi.list();
      setCustomers(r.customers);
      setLimit(r.limit ?? null);
    } catch (e: any) {
      setErr(e.message ?? "Fehler beim Laden");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) =>
      c.name.toLowerCase().includes(q) ||
      c.slug.toLowerCase().includes(q) ||
      (c.bc_version?.toLowerCase().includes(q) ?? false),
    );
  }, [customers, search]);

  // Limit evaluation: soft warning at >=80%, hard stop at >=100%.
  const atLimit = !!limit && limit.current >= limit.max;
  const nearLimit = !!limit && !atLimit && limit.current >= Math.floor(limit.max * 0.8);

  return (
    <div className="min-h-screen bg-[#0B1120] p-6">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex items-center justify-between gap-3">
          <div>
            <nav className="text-xs text-gray-500">Knowledge › Kunden</nav>
            <h1 className="mt-1 text-2xl font-semibold text-white">Kunden</h1>
          </div>
          <button
            onClick={() => setDialogOpen(true)}
            disabled={atLimit}
            title={atLimit ? `Limit erreicht: ${limit?.max} Kunden-Indices` : undefined}
            className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            + Neuer Kunde
          </button>
        </div>

        {limit && atLimit && (
          <div className="mb-4 rounded border border-red-700 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            Limit erreicht: {limit.current} von {limit.max} Kunden-Indices belegt.
            Neue Kunden können erst angelegt werden, wenn das Azure-Search-Tier erhöht
            oder ein vorhandener Kunde gelöscht wurde.
          </div>
        )}
        {limit && nearLimit && (
          <div className="mb-4 rounded border border-orange-700 bg-orange-950/30 px-4 py-3 text-sm text-orange-200">
            ⚠️ {limit.current} von {limit.max} Kunden-Indices belegt.
            Bei Erreichen des Limits können keine neuen Kunden angelegt werden.
          </div>
        )}

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Kunde suchen …"
          className="mb-4 w-full max-w-md rounded border border-[#2d3136] bg-[#1a1d21] px-3 py-2 text-sm text-white"
        />

        {loading && <p className="text-sm text-gray-400">Lade Kunden …</p>}
        {err && <p className="text-sm text-red-400">{err}</p>}
        {!loading && !err && filtered.length === 0 && (
          <div className="rounded border border-dashed border-[#2d3136] p-8 text-center">
            <p className="text-sm text-gray-400">
              Noch keine Kunden. Die ersten werden automatisch aus Dev-Board-Konfigurationen übernommen,
              oder klick oben auf „Neuer Kunde".
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((c) => <CustomerCard key={c.id} customer={c} locale={locale} />)}
        </div>

        <CustomerSettingsDialog
          open={dialogOpen}
          mode="create"
          onClose={() => setDialogOpen(false)}
          onSaved={() => { setDialogOpen(false); void load(); }}
        />
      </div>
    </div>
  );
}
