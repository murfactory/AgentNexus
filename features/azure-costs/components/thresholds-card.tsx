"use client";

import { useEffect, useState } from "react";
import { Bell, Check, Loader2, AlertTriangle } from "lucide-react";
import type { CostThresholds } from "../lib/thresholds";

interface Props {
    /** Currency code from the cost overview, used to label the EUR field. */
    currencyLabel: string;
}

export function ThresholdsCard({ currencyLabel }: Props) {
    const [t, setT] = useState<CostThresholds | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [savedAt, setSavedAt] = useState<number | null>(null);

    useEffect(() => {
        fetch("/api/azure-costs/thresholds")
            .then((r) => (r.ok ? r.json() : Promise.reject(r)))
            .then((data: CostThresholds) => setT(data))
            .catch(() => setError("Konnte Schwellenwerte nicht laden"))
            .finally(() => setLoading(false));
    }, []);

    async function save() {
        if (!t) return;
        setSaving(true);
        setError(null);
        try {
            const res = await fetch("/api/azure-costs/thresholds", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    eurLimit: t.eurLimit,
                    eurEnabled: t.eurEnabled,
                    deltaPct: t.deltaPct,
                    deltaEnabled: t.deltaEnabled,
                }),
            });
            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                throw new Error(body.error || `HTTP ${res.status}`);
            }
            const updated: CostThresholds = await res.json();
            setT(updated);
            setSavedAt(Date.now());
            setTimeout(() => setSavedAt(null), 2500);
        } catch (err: any) {
            setError(err?.message || "Speichern fehlgeschlagen");
        } finally {
            setSaving(false);
        }
    }

    if (loading) {
        return (
            <div className="border border-slate-800 bg-slate-900/40 p-5 flex items-center gap-2 text-sm text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" /> Schwellenwerte laden…
            </div>
        );
    }

    if (!t) {
        return (
            <div className="border border-rose-900/60 bg-rose-950/30 p-5 flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-rose-400 flex-shrink-0 mt-0.5" />
                <div className="text-sm text-rose-200">{error || "Schwellenwerte nicht verfügbar"}</div>
            </div>
        );
    }

    return (
        <div className="border border-slate-800 bg-slate-900/40 p-5">
            <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                    <Bell className="h-4 w-4 text-[#009cde]" />
                    <h3 className="text-sm font-semibold text-white">Schwellenwerte für Admin-Benachrichtigung</h3>
                </div>
                <div className="flex items-center gap-3">
                    {savedAt && (
                        <span className="flex items-center gap-1 text-xs text-emerald-400">
                            <Check className="h-3.5 w-3.5" /> Gespeichert
                        </span>
                    )}
                    <button
                        onClick={save}
                        disabled={saving}
                        className="px-3 py-1.5 bg-[#009cde] hover:bg-[#007eb4] text-white text-xs font-medium transition-colors disabled:opacity-50"
                    >
                        {saving ? "Speichern…" : "Speichern"}
                    </button>
                </div>
            </div>

            <p className="text-xs text-slate-500 mb-4">
                Alle aktiven Admins erhalten eine Notification (Glocke) wenn eine aktive Schwelle erreicht
                wird. Pro Monat und Schwelle maximal eine Benachrichtigung.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* EUR-Limit */}
                <div className="border border-slate-800 bg-slate-950/40 p-4">
                    <label className="flex items-center gap-2 mb-3 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={t.eurEnabled}
                            onChange={(e) => setT({ ...t, eurEnabled: e.target.checked })}
                            className="h-4 w-4 accent-[#009cde]"
                        />
                        <span className="text-sm font-medium text-white">EUR-Limit (absolut)</span>
                    </label>
                    <div className="flex items-center gap-2">
                        <input
                            type="number"
                            min="0"
                            step="10"
                            value={t.eurLimit ?? ""}
                            onChange={(e) =>
                                setT({
                                    ...t,
                                    eurLimit: e.target.value === "" ? null : Number(e.target.value),
                                })
                            }
                            disabled={!t.eurEnabled}
                            placeholder="z.B. 500"
                            className="flex-1 bg-slate-900 border border-slate-700 px-3 py-1.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-[#009cde] disabled:opacity-50"
                        />
                        <span className="text-sm text-slate-400 w-8">{currencyLabel}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-2">
                        Alarm wenn aktueller Monat (MTD) ≥ Limit
                    </p>
                </div>

                {/* Delta-% */}
                <div className="border border-slate-800 bg-slate-950/40 p-4">
                    <label className="flex items-center gap-2 mb-3 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={t.deltaEnabled}
                            onChange={(e) => setT({ ...t, deltaEnabled: e.target.checked })}
                            className="h-4 w-4 accent-[#009cde]"
                        />
                        <span className="text-sm font-medium text-white">Anstieg ggü. Vormonat</span>
                    </label>
                    <div className="flex items-center gap-2">
                        <input
                            type="number"
                            min="0"
                            step="5"
                            value={t.deltaPct ?? ""}
                            onChange={(e) =>
                                setT({
                                    ...t,
                                    deltaPct: e.target.value === "" ? null : Number(e.target.value),
                                })
                            }
                            disabled={!t.deltaEnabled}
                            placeholder="z.B. 20"
                            className="flex-1 bg-slate-900 border border-slate-700 px-3 py-1.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-[#009cde] disabled:opacity-50"
                        />
                        <span className="text-sm text-slate-400 w-8">%</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-2">
                        Alarm wenn MTD um ≥ X % über Vormonat (nur teurer)
                    </p>
                </div>
            </div>

            {error && (
                <div className="mt-3 text-xs text-rose-400 flex items-center gap-2">
                    <AlertTriangle className="h-3.5 w-3.5" /> {error}
                </div>
            )}

            {t.updatedBy && (
                <p className="mt-4 text-[11px] text-slate-600">
                    Zuletzt geändert: {new Date(t.updatedAt).toLocaleString("de-DE")}
                    {" · "}
                    {t.updatedBy}
                </p>
            )}
        </div>
    );
}
