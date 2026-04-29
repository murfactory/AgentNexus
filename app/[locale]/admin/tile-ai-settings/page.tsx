"use client";

import { useEffect, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { Loader2, Shield, Sparkles, Save, RotateCcw, Power } from "lucide-react";
import { usePageTitle } from "@/shared/components/page-title";
import { AVAILABLE_MODELS } from "@/shared/config/models";
import type { TileDefinition } from "@/shared/lib/tiles/tile-registry";

interface SettingsRow {
    tile_key: string;
    model: string | null;
    system_prompt: string | null;
    temperature: number | null;
    knowledge_index: string | null;
    config_json: string | null;
    enabled: boolean;
    updated_by: string;
    updated_at: string;
}

interface TileItem extends TileDefinition {
    settings: SettingsRow | null;
}

const TEMP_MIN = 0;
const TEMP_MAX = 1.5;
const MAX_PROMPT_LEN = 50_000;

export default function TileAiSettingsPage() {
    usePageTitle("Tile-KI-Einstellungen");
    const router = useRouter();
    const [items, setItems] = useState<TileItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [authorized, setAuthorized] = useState(false);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const me = await fetch("/api/workspace/me/tiles").then((r) => (r.ok ? r.json() : null));
                if (cancelled) return;
                if (me?.role !== "admin") {
                    setAuthorized(false);
                    setLoading(false);
                    return;
                }
                setAuthorized(true);
                const res = await fetch("/api/admin/tile-ai-settings");
                if (res.ok) {
                    const data = await res.json();
                    if (!cancelled) setItems(data.items ?? []);
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, []);

    const replaceItem = (tileKey: string, settings: SettingsRow | null) => {
        setItems((prev) => prev.map((it) => (it.key === tileKey ? { ...it, settings } : it)));
    };

    if (loading) {
        return (
            <div className="min-h-[calc(100vh-3.5rem-2.5rem)] flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-slate-500" />
            </div>
        );
    }

    if (!authorized) {
        return (
            <div className="min-h-[calc(100vh-3.5rem-2.5rem)] flex items-center justify-center px-4">
                <div className="text-center bg-slate-900/50 border border-slate-800 px-8 py-12 max-w-md">
                    <Shield className="w-12 h-12 mx-auto mb-4 text-slate-600" />
                    <h2 className="text-white font-bold text-lg mb-2">Nur für Admins</h2>
                    <p className="text-slate-400 text-sm mb-6">
                        Du benötigst Admin-Rechte um Tile-KI-Einstellungen zu öffnen.
                    </p>
                    <button
                        onClick={() => router.push("/")}
                        className="px-6 py-2 bg-[#009cde] text-white text-sm font-medium hover:bg-[#007eb4] transition-colors"
                    >
                        Zurück zum Dashboard
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="text-white p-6">
            <header className="mb-6">
                <div className="flex items-center gap-3 mb-2">
                    <Sparkles className="h-5 w-5 text-[#009cde]" />
                    <h1 className="text-xl font-bold">Tile-KI-Einstellungen</h1>
                </div>
                <p className="text-sm text-slate-400 max-w-3xl">
                    Pro Tile lassen sich Modell, System-Prompt, Temperature und ein optionaler Knowledge-Index
                    konfigurieren. Felder, die leer bleiben, fallen auf die Code-Defaults aus
                    <code className="text-slate-300 mx-1">shared/config/defaults.ts</code>
                    zurück. Änderungen wirken erst dort, wo das jeweilige Tile den Resolver bereits aufruft —
                    aktuell ist das in keinem Tile der Fall (Phase C).
                </p>
            </header>

            <div className="space-y-4">
                {items.map((item) => (
                    <TileAiCard key={item.key} item={item} onChange={replaceItem} />
                ))}
            </div>
        </div>
    );
}

// ============================================================
// Tile Card
// ============================================================

interface TileCardProps {
    item: TileItem;
    onChange: (tileKey: string, settings: SettingsRow | null) => void;
}

interface FormState {
    model: string;          // empty string = use code default
    systemPrompt: string;   // empty = use tile-internal default
    temperature: string;    // empty = use code default; otherwise stringified number
    knowledgeIndex: string; // empty = none
    configJson: string;     // empty = none
    enabled: boolean;
    // AL App Factory structured extras (rendered instead of free-form JSON for that tile)
    alTemplate: string;
    alContext: string;
    alSkills: string;
}

function safeParseExtras(raw: string | null | undefined): Record<string, unknown> {
    if (!raw) return {};
    try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : {};
    } catch {
        return {};
    }
}

function settingsToForm(s: SettingsRow | null): FormState {
    const extras = safeParseExtras(s?.config_json ?? null);
    return {
        model: s?.model ?? "",
        systemPrompt: s?.system_prompt ?? "",
        temperature: s?.temperature !== undefined && s?.temperature !== null ? String(s.temperature) : "",
        knowledgeIndex: s?.knowledge_index ?? "",
        configJson: s?.config_json ?? "",
        enabled: s?.enabled ?? true,
        alTemplate: typeof extras.template === "string" ? extras.template : "",
        alContext: typeof extras.context === "string" ? extras.context : "",
        alSkills: typeof extras.skills === "string" ? extras.skills : "",
    };
}

function TileAiCard({ item, onChange }: TileCardProps) {
    const [form, setForm] = useState<FormState>(() => settingsToForm(item.settings));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Re-sync form when parent refreshes the row (after save / reset).
    useEffect(() => {
        setForm(settingsToForm(item.settings));
    }, [item.settings]);

    const isConfigured = item.settings !== null;
    const promptLen = form.systemPrompt.length;
    const promptOver = promptLen > MAX_PROMPT_LEN;

    const tempNum = form.temperature.trim() === "" ? null : Number(form.temperature);
    const tempInvalid =
        tempNum !== null && (Number.isNaN(tempNum) || tempNum < TEMP_MIN || tempNum > TEMP_MAX);

    const configJsonInvalid = (() => {
        // For al-app-factory the JSON field isn't shown — we synthesize the JSON
        // ourselves from the AL-* form fields, so it's always valid.
        if (item.key === "al-app-factory") return false;
        if (!form.configJson.trim()) return false;
        try {
            JSON.parse(form.configJson);
            return false;
        } catch {
            return true;
        }
    })();

    const canSave = !saving && !promptOver && !tempInvalid && !configJsonInvalid;

    const save = async () => {
        setSaving(true);
        setError(null);
        try {
            // For al-app-factory, derive config_json from the structured AL fields
            // so the JSON shape stays canonical even when the admin only edits the
            // dedicated inputs.
            let serializedConfigJson: string | null;
            if (item.key === "al-app-factory") {
                const alExtras: Record<string, string> = {};
                if (form.alTemplate.trim()) alExtras.template = form.alTemplate;
                if (form.alContext.trim()) alExtras.context = form.alContext;
                if (form.alSkills.trim()) alExtras.skills = form.alSkills;
                serializedConfigJson = Object.keys(alExtras).length > 0 ? JSON.stringify(alExtras) : null;
            } else {
                serializedConfigJson = form.configJson.trim() === "" ? null : form.configJson;
            }

            const body = {
                model: form.model.trim() === "" ? null : form.model,
                system_prompt: form.systemPrompt === "" ? null : form.systemPrompt,
                temperature: tempNum,
                knowledge_index: form.knowledgeIndex.trim() === "" ? null : form.knowledgeIndex,
                config_json: serializedConfigJson,
                enabled: form.enabled,
            };
            const res = await fetch(`/api/admin/tile-ai-settings/${item.key}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
            });
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                setError(data.error ?? "Fehler beim Speichern.");
                return;
            }
            const data = await res.json();
            onChange(item.key, data.settings);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Netzwerkfehler.");
        } finally {
            setSaving(false);
        }
    };

    const reset = async () => {
        if (!isConfigured) return;
        if (!confirm(`Tile "${item.label}" auf Code-Default zurücksetzen?`)) return;
        setSaving(true);
        setError(null);
        try {
            const res = await fetch(`/api/admin/tile-ai-settings/${item.key}`, { method: "DELETE" });
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                setError(data.error ?? "Fehler beim Zurücksetzen.");
                return;
            }
            onChange(item.key, null);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Netzwerkfehler.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className={`bg-slate-900/40 border ${saving ? "border-[#009cde]/30" : "border-white/5"} p-5`}>
            <div className="flex items-start justify-between mb-4 gap-3">
                <div>
                    <div className="flex items-center gap-2">
                        <h2 className="font-bold text-white text-base">{item.label}</h2>
                        <code className="text-[10px] text-slate-500 px-1.5 py-0.5 bg-slate-800/60 rounded">{item.key}</code>
                        {!item.hasLlm && (
                            <span className="text-[10px] text-slate-500 px-1.5 py-0.5 bg-slate-800/60">Aktuell ohne LLM-Call</span>
                        )}
                        {isConfigured ? (
                            <span className="text-[10px] text-[#3f9c35] px-1.5 py-0.5 bg-[#3f9c35]/10">konfiguriert</span>
                        ) : (
                            <span className="text-[10px] text-slate-500 px-1.5 py-0.5 bg-slate-800/60">Code-Default</span>
                        )}
                    </div>
                    {item.settings && (
                        <p className="text-[10px] text-slate-500 mt-1">
                            Zuletzt geändert von <span className="text-slate-400">{item.settings.updated_by}</span> ·{" "}
                            {new Date(item.settings.updated_at).toLocaleString("de-DE")}
                        </p>
                    )}
                </div>
                <button
                    type="button"
                    onClick={() => setForm({ ...form, enabled: !form.enabled })}
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border ${
                        form.enabled
                            ? "bg-[#3f9c35]/10 text-[#3f9c35] border-[#3f9c35]/30"
                            : "bg-[#e40046]/10 text-[#e40046] border-[#e40046]/30"
                    }`}
                    title={form.enabled ? "Tile-LLM-Calls aktiv" : "Notbremse aktiviert"}
                >
                    <Power className="w-3 h-3" />
                    {form.enabled ? "Aktiv" : "Deaktiviert"}
                </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                    <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1.5">Modell</label>
                    <select
                        value={form.model}
                        onChange={(e) => setForm({ ...form, model: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#009cde]"
                    >
                        <option value="">— Code-Default —</option>
                        {AVAILABLE_MODELS.map((m) => (
                            <option key={m.value} value={m.value}>
                                {m.label}
                            </option>
                        ))}
                    </select>
                </div>

                <div>
                    <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1.5">
                        Temperature ({TEMP_MIN.toFixed(1)} – {TEMP_MAX.toFixed(1)})
                    </label>
                    <input
                        type="number"
                        step="0.1"
                        min={TEMP_MIN}
                        max={TEMP_MAX}
                        value={form.temperature}
                        onChange={(e) => setForm({ ...form, temperature: e.target.value })}
                        placeholder="leer = Code-Default"
                        className={`w-full bg-slate-800 border px-3 py-2 text-sm text-white focus:outline-none ${
                            tempInvalid ? "border-[#e40046]" : "border-slate-700 focus:border-[#009cde]"
                        }`}
                    />
                    {tempInvalid && (
                        <p className="text-[10px] text-[#e40046] mt-1">Wert muss zwischen {TEMP_MIN} und {TEMP_MAX} liegen.</p>
                    )}
                </div>

                <div className="md:col-span-2">
                    <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1.5">
                        System-Prompt — ersetzt den Tile-internen Default
                    </label>
                    <textarea
                        value={form.systemPrompt}
                        onChange={(e) => setForm({ ...form, systemPrompt: e.target.value })}
                        placeholder="leer = Tile-interner Default verwenden"
                        rows={4}
                        className={`w-full bg-slate-800 border px-3 py-2 text-sm text-white font-mono focus:outline-none ${
                            promptOver ? "border-[#e40046]" : "border-slate-700 focus:border-[#009cde]"
                        }`}
                    />
                    <div className="flex items-center justify-between mt-1">
                        <span className="text-[10px] text-slate-500">
                            {promptLen.toLocaleString("de-DE")} / {MAX_PROMPT_LEN.toLocaleString("de-DE")} Zeichen
                        </span>
                        {promptOver && (
                            <span className="text-[10px] text-[#e40046]">
                                Prompt zu lang.
                            </span>
                        )}
                    </div>
                </div>

                <div>
                    <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1.5">
                        Knowledge-Index <span className="normal-case text-slate-500">(optional)</span>
                    </label>
                    <input
                        type="text"
                        value={form.knowledgeIndex}
                        onChange={(e) => setForm({ ...form, knowledgeIndex: e.target.value })}
                        placeholder="z.B. customer-acme-prod"
                        maxLength={120}
                        className="w-full bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#009cde]"
                    />
                </div>

                {item.key !== "al-app-factory" && (
                    <div>
                        <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1.5">
                            Tile-spezifische Extras (JSON, optional)
                        </label>
                        <input
                            type="text"
                            value={form.configJson}
                            onChange={(e) => setForm({ ...form, configJson: e.target.value })}
                            placeholder='{"key":"value"}'
                            className={`w-full bg-slate-800 border px-3 py-2 text-sm text-white font-mono focus:outline-none ${
                                configJsonInvalid ? "border-[#e40046]" : "border-slate-700 focus:border-[#009cde]"
                            }`}
                        />
                        {configJsonInvalid && (
                            <p className="text-[10px] text-[#e40046] mt-1">Ungültiges JSON.</p>
                        )}
                    </div>
                )}
            </div>

            {item.key === "al-app-factory" && (
                <div className="mt-4 border-t border-slate-800 pt-4 space-y-4">
                    <p className="text-[10px] text-slate-500 uppercase tracking-wider">
                        AL App Factory — Defaults für neue Sessions
                    </p>
                    <div>
                        <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1.5">
                            Default Template-Repo
                        </label>
                        <input
                            type="text"
                            value={form.alTemplate}
                            onChange={(e) => setForm({ ...form, alTemplate: e.target.value })}
                            placeholder="z.B. Start-Digital-Solutions/AL-Go-App-Template"
                            className="w-full bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#009cde]"
                        />
                        <p className="text-[10px] text-slate-500 mt-1">
                            GitHub-Template-Repository, von dem neue AL-Apps abgeleitet werden.
                        </p>
                    </div>
                    <div>
                        <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1.5">
                            Default Context-Rules
                        </label>
                        <textarea
                            value={form.alContext}
                            onChange={(e) => setForm({ ...form, alContext: e.target.value })}
                            placeholder='z.B. "Always use the check-then-act pattern. Prefix variables with l..."'
                            rows={4}
                            className="w-full bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-[#009cde]"
                        />
                        <p className="text-[10px] text-slate-500 mt-1">
                            Globale Anweisungen, die in den AI-Kontext jeder neuen Session eingespeist werden.
                        </p>
                    </div>
                    <div>
                        <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1.5">
                            Default Skills
                        </label>
                        <textarea
                            value={form.alSkills}
                            onChange={(e) => setForm({ ...form, alSkills: e.target.value })}
                            placeholder="CI/CD, Testing, Report Layouts"
                            rows={3}
                            className="w-full bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-[#009cde]"
                        />
                        <p className="text-[10px] text-slate-500 mt-1">
                            Komma-separierte Capabilities oder ausführliche Skill-Anweisungen.
                        </p>
                    </div>
                </div>
            )}

            {error && (
                <p className="mt-3 text-xs text-[#e40046] bg-[#e40046]/10 border border-[#e40046]/30 px-3 py-2">
                    {error}
                </p>
            )}

            <div className="flex items-center gap-3 mt-4">
                <button
                    type="button"
                    onClick={save}
                    disabled={!canSave}
                    className="flex items-center gap-1.5 px-4 py-2 bg-[#009cde] text-white text-sm font-medium hover:bg-[#007eb4] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    Speichern
                </button>
                <button
                    type="button"
                    onClick={reset}
                    disabled={saving || !isConfigured}
                    className="flex items-center gap-1.5 px-4 py-2 bg-slate-800 text-slate-300 text-sm font-medium hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    title={isConfigured ? "Auf Code-Default zurücksetzen" : "Bereits Code-Default"}
                >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Auf Code-Default zurücksetzen
                </button>
            </div>
        </div>
    );
}
