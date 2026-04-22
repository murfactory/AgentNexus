// features/knowledge/components/customer/CustomerCard.tsx
"use client";
import Link from "next/link";
import type { CustomerSummary } from "../../lib/customer-api";

export function CustomerCard({
  customer,
  locale,
  scope = "customers",
}: {
  customer: CustomerSummary;
  locale: string;
  scope?: "customers" | "shared";
}) {
  return (
    <Link
      href={`/${locale}/knowledge/${scope}/${customer.slug}`}
      className="group block rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4 transition hover:border-[#3d424a]"
    >
      <div className="flex items-start gap-3">
        <div
          className="mt-1 h-12 w-1 rounded-full"
          style={{ backgroundColor: customer.color || "#4a5060" }}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-base font-semibold text-white">{customer.name}</h3>
            {customer.bc_version && (
              <span className="rounded bg-[#2d3136] px-1.5 py-0.5 text-xs text-gray-300">
                BC {customer.bc_version}
              </span>
            )}
          </div>
          <div className="mt-2 flex items-center gap-4 text-xs text-gray-400">
            <span>{customer.chunk_count} Chunks</span>
            {customer.profile_updated_at && (
              <span>Profil: {formatRelative(customer.profile_updated_at)}</span>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}

function formatRelative(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days === 0) return "heute";
  if (days === 1) return "gestern";
  if (days < 30) return `vor ${days} Tagen`;
  if (days < 365) return `vor ${Math.floor(days / 30)} Monaten`;
  return `vor ${Math.floor(days / 365)} Jahren`;
}
