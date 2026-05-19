"use client";
import { useEffect, useState } from "react";
import { Plus, Pencil, Trash2, Power, PlugZap, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePageTitle } from "@/shared/components/page-title";

type Transport = "streamable-http" | "sse" | "stdio";
type AuthType = "bearer" | "api-key" | "none";

interface Server {
    id: string;
    key: string;
    name: string;
    transport: Transport;
    url: string;
    auth_type: AuthType;
    auth_secret_ref: string | null;
    is_enabled: boolean;
    created_at?: string;
    updated_at?: string;
}

type FormState = Omit<Server, "id" | "created_at" | "updated_at"> & { id?: string };

const EMPTY: FormState = {
    key: "",
    name: "",
    transport: "streamable-http",
    url: "",
    auth_type: "none",
    auth_secret_ref: null,
    is_enabled: true,
};

export default function AdminChatMcpServersPage() {
    const t = useTranslations("Chat.admin.mcpServers");
    usePageTitle(t("title"));
    const [servers, setServers] = useState<Server[]>([]);
    const [loading, setLoading] = useState(true);
    const [editing, setEditing] = useState<FormState | null>(null);
    const [testing, setTesting] = useState<string | null>(null);
    const [testResult, setTestResult] = useState<Record<string, { ok: boolean; toolNames?: string[]; error?: string }>>({});
    const [forbidden, setForbidden] = useState(false);

    const load = async () => {
        setLoading(true);
        const r = await fetch("/api/admin/chat/mcp-servers");
        if (r.status === 403) { setForbidden(true); setLoading(false); return; }
        const data = await r.json();
        setServers(data.servers ?? []);
        setLoading(false);
    };
    useEffect(() => { load(); }, []);

    const save = async () => {
        if (!editing) return;
        const body = { ...editing, auth_secret_ref: editing.auth_secret_ref || null };
        if (editing.id) {
            await fetch(`/api/admin/chat/mcp-servers/${editing.id}`, {
                method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
            });
        } else {
            await fetch("/api/admin/chat/mcp-servers", {
                method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
            });
        }
        setEditing(null);
        await load();
    };
    const remove = async (id: string) => {
        if (!confirm("Wirklich löschen?")) return;
        await fetch(`/api/admin/chat/mcp-servers/${id}`, { method: "DELETE" });
        await load();
    };
    const toggle = async (s: Server) => {
        await fetch(`/api/admin/chat/mcp-servers/${s.id}`, {
            method: "PATCH", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ is_enabled: !s.is_enabled }),
        });
        await load();
    };
    const test = async (s: Server) => {
        setTesting(s.id);
        setTestResult((r) => ({ ...r, [s.id]: { ok: false } }));
        const res = await fetch(`/api/admin/chat/mcp-servers/${s.id}/test`, { method: "POST" });
        const data = await res.json();
        setTestResult((r) => ({ ...r, [s.id]: data }));
        setTesting(null);
    };

    if (forbidden) return <div className="p-8 text-center text-sm text-gray-400">Zugriff verweigert.</div>;

    return (
        <div className="min-h-[calc(100vh-3.5rem-2.5rem)] bg-[#0B1120] text-gray-200 p-6">
            <div className="max-w-5xl mx-auto">
                <div className="flex items-center justify-between mb-2">
                    <h1 className="text-2xl font-semibold">{t("title")}</h1>
                    <button
                        onClick={() => setEditing({ ...EMPTY })}
                        className="inline-flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-2 text-sm"
                    >
                        <Plus className="w-4 h-4" />{t("create")}
                    </button>
                </div>
                <p className="text-sm text-gray-400 mb-6">{t("description")}</p>

                {loading ? (
                    <div className="flex items-center gap-2 text-gray-400"><Loader2 className="w-4 h-4 animate-spin" /> Lädt …</div>
                ) : (
                    <div className="overflow-x-auto rounded-lg border border-[#2d3136]">
                        <table className="w-full text-sm">
                            <thead className="bg-[#1a1d21] text-xs uppercase text-gray-400">
                                <tr>
                                    <th className="text-left px-3 py-2">Key</th>
                                    <th className="text-left px-3 py-2">Name</th>
                                    <th className="text-left px-3 py-2">Transport</th>
                                    <th className="text-left px-3 py-2">URL</th>
                                    <th className="text-left px-3 py-2">Auth</th>
                                    <th className="text-left px-3 py-2">Status</th>
                                    <th className="text-right px-3 py-2">Aktionen</th>
                                </tr>
                            </thead>
                            <tbody>
                                {servers.length === 0 && (
                                    <tr><td colSpan={7} className="px-3 py-6 text-center text-gray-500">Keine Server.</td></tr>
                                )}
                                {servers.map((s) => (
                                    <tr key={s.id} className="border-t border-[#2d3136]">
                                        <td className="px-3 py-2 font-mono text-xs">{s.key}</td>
                                        <td className="px-3 py-2">{s.name}</td>
                                        <td className="px-3 py-2 text-xs text-gray-400">{s.transport}</td>
                                        <td className="px-3 py-2 text-xs text-gray-400 truncate max-w-xs">{s.url}</td>
                                        <td className="px-3 py-2 text-xs text-gray-400">{s.auth_type}</td>
                                        <td className="px-3 py-2">
                                            <button onClick={() => toggle(s)} title="Toggle Enabled" className={`text-xs px-2 py-1 rounded ${s.is_enabled ? "bg-green-900/30 text-green-400" : "bg-gray-800 text-gray-500"}`}>
                                                <Power className="w-3 h-3 inline" /> {s.is_enabled ? "an" : "aus"}
                                            </button>
                                        </td>
                                        <td className="px-3 py-2">
                                            <div className="flex items-center justify-end gap-2">
                                                <button onClick={() => test(s)} disabled={testing === s.id} className="text-xs text-blue-400 hover:text-blue-300 disabled:opacity-50 inline-flex items-center gap-1">
                                                    {testing === s.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <PlugZap className="w-3 h-3" />}
                                                    {t("actions.test")}
                                                </button>
                                                <button onClick={() => setEditing({
                                                    id: s.id, key: s.key, name: s.name, transport: s.transport,
                                                    url: s.url, auth_type: s.auth_type, auth_secret_ref: s.auth_secret_ref,
                                                    is_enabled: s.is_enabled,
                                                })} className="text-xs text-gray-400 hover:text-gray-200 inline-flex items-center gap-1"><Pencil className="w-3 h-3" /></button>
                                                <button onClick={() => remove(s.id)} className="text-xs text-gray-400 hover:text-red-400 inline-flex items-center gap-1"><Trash2 className="w-3 h-3" /></button>
                                            </div>
                                            {testResult[s.id] && (
                                                <div className={`mt-1 text-[10px] ${testResult[s.id].ok ? "text-green-400" : "text-red-400"}`}>
                                                    {testResult[s.id].ok
                                                        ? `OK — ${testResult[s.id].toolNames?.length ?? 0} Tools`
                                                        : `Fehler: ${testResult[s.id].error ?? "-"}`}
                                                </div>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {editing && (
                    <FormModal value={editing} onChange={setEditing} onSave={save} onCancel={() => setEditing(null)} t={t} />
                )}
            </div>
        </div>
    );
}

function FormModal({ value, onChange, onSave, onCancel, t }: {
    value: FormState; onChange: (v: FormState) => void; onSave: () => void; onCancel: () => void;
    t: (k: string) => string;
}) {
    return (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
            <div className="w-full max-w-lg rounded-xl border border-[#2d3136] bg-[#0F1419] p-6 space-y-4">
                <h2 className="text-lg font-semibold">{value.id ? t("edit") : t("create")}</h2>
                <Field label={t("fields.key")} value={value.key} onChange={(v) => onChange({ ...value, key: v })} mono />
                <Field label={t("fields.name")} value={value.name} onChange={(v) => onChange({ ...value, name: v })} />
                <SelectField
                    label={t("fields.transport")} value={value.transport}
                    onChange={(v) => onChange({ ...value, transport: v as Transport })}
                    options={[
                        ["streamable-http", "streamable-http"],
                        ["sse", "sse"],
                        ["stdio", "stdio (server-side, command in URL)"],
                    ]}
                />
                <Field label={t("fields.url")} value={value.url} onChange={(v) => onChange({ ...value, url: v })} mono />
                <SelectField
                    label={t("fields.authType")} value={value.auth_type}
                    onChange={(v) => onChange({ ...value, auth_type: v as AuthType })}
                    options={[["none", "none"], ["bearer", "bearer"], ["api-key", "api-key"]]}
                />
                {value.auth_type !== "none" && (
                    <Field
                        label={t("fields.authSecret")} mono
                        value={value.auth_secret_ref ?? ""}
                        onChange={(v) => onChange({ ...value, auth_secret_ref: v || null })}
                        hint={t("fields.authSecretHint") + " Format: <vault-name>/<secret-name>"}
                    />
                )}
                <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={value.is_enabled} onChange={(e) => onChange({ ...value, is_enabled: e.target.checked })} className="accent-blue-500" />
                    {t("fields.isEnabled")}
                </label>
                <div className="flex justify-end gap-2 pt-2">
                    <button onClick={onCancel} className="px-3 py-1.5 text-sm rounded-md border border-[#2d3136] hover:bg-[#1a1d21]">{t("actions.cancel")}</button>
                    <button onClick={onSave} className="px-3 py-1.5 text-sm rounded-md bg-blue-600 hover:bg-blue-700">{t("actions.save")}</button>
                </div>
            </div>
        </div>
    );
}

function Field({ label, value, onChange, mono, hint }: { label: string; value: string; onChange: (v: string) => void; mono?: boolean; hint?: string }) {
    return (
        <label className="block">
            <span className="block text-xs text-gray-400 mb-1">{label}</span>
            <input value={value} onChange={(e) => onChange(e.target.value)} className={`w-full bg-[#1a1d21] border border-[#2d3136] rounded px-2 py-1.5 text-sm outline-none focus:border-blue-500 ${mono ? "font-mono" : ""}`} />
            {hint && <span className="block text-[10px] text-gray-500 mt-1">{hint}</span>}
        </label>
    );
}

function SelectField({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
    return (
        <label className="block">
            <span className="block text-xs text-gray-400 mb-1">{label}</span>
            <select value={value} onChange={(e) => onChange(e.target.value)} className="w-full bg-[#1a1d21] border border-[#2d3136] rounded px-2 py-1.5 text-sm outline-none focus:border-blue-500">
                {options.map(([v, l]) => <option key={v} value={v} className="bg-[#1a1d21]">{l}</option>)}
            </select>
        </label>
    );
}
