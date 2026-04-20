// features/workspace/components/customer-tiles-section.tsx
"use client";
import { useEffect, useState } from "react";

interface Customer {
    slug: string;
    name: string;
    bc_version: string | null;
}

interface Props {
    userId: number;
    tiles: Record<string, boolean>;
    onChange: (newTiles: Record<string, boolean>) => void;
}

export function CustomerTilesSection({ userId: _userId, tiles, onChange }: Props) {
    const [customers, setCustomers] = useState<Customer[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetch("/api/knowledge-base/customers")
            .then((r) => r.json())
            .then((d) => {
                setCustomers(d.customers ?? []);
            })
            .catch(() => {})
            .finally(() => setLoading(false));
    }, []);

    function toggle(key: string, enabled: boolean) {
        onChange({ ...tiles, [key]: enabled });
    }

    const wildcardEnabled = tiles["customer:*"] === true;

    return (
        <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4">
            <h3 className="mb-1 text-sm font-semibold text-white">Kunden-Zugriff</h3>
            <p className="mb-3 text-xs text-gray-500">
                Wenn mindestens ein Kunde angehakt ist, sieht der User <em>nur</em> diese Kunden. Ohne Haken: alle Kunden sichtbar.
            </p>

            <label className="mb-3 flex items-center gap-2 border-b border-[#2d3136] pb-3 text-sm text-gray-200">
                <input
                    type="checkbox"
                    checked={wildcardEnabled}
                    onChange={(e) => toggle("customer:*", e.target.checked)}
                />
                <span className="font-medium">Alle Kunden (Wildcard)</span>
            </label>

            {loading && <p className="text-sm text-gray-500">Lade Kunden …</p>}

            {!loading && customers.length === 0 && (
                <p className="text-sm text-gray-500">Keine Kunden vorhanden.</p>
            )}

            <div className="grid gap-2 sm:grid-cols-2">
                {customers.map((c) => {
                    const key = `customer:${c.slug}`;
                    const checked = tiles[key] === true;
                    return (
                        <label
                            key={c.slug}
                            className="flex items-center gap-2 text-sm text-gray-200"
                        >
                            <input
                                type="checkbox"
                                checked={checked}
                                disabled={wildcardEnabled}
                                onChange={(e) => toggle(key, e.target.checked)}
                            />
                            <span>{c.name}</span>
                            {c.bc_version && (
                                <span className="text-xs text-gray-500">BC {c.bc_version}</span>
                            )}
                        </label>
                    );
                })}
            </div>
        </div>
    );
}
