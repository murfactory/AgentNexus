"use client";
import { useEffect, useState } from "react";
import { Plus, Pencil, Trash2, Power, CheckCircle2, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePageTitle } from "@/shared/components/page-title";

type RepoSource = "github" | "devops";
type RepoKind = "customer-app" | "bc-extension";

interface Repo {
    id: string;
    key: string;
    name: string;
    source: RepoSource;
    owner: string;
    repo_name: string;
    default_branch: string;
    kind: RepoKind;
    is_enabled: boolean;
}

type FormState = Omit<Repo, "id"> & { id?: string };

const EMPTY: FormState = {
    key: "",
    name: "",
    source: "github",
    owner: "",
    repo_name: "",
    default_branch: "main",
    kind: "customer-app",
    is_enabled: true,
};

export default function AdminChatReposPage() {
    const t = useTranslations("Chat.admin.repos");
    usePageTitle(t("title"));
    const [repos, setRepos] = useState<Repo[]>([]);
    const [loading, setLoading] = useState(true);
    const [editing, setEditing] = useState<FormState | null>(null);
    const [verifying, setVerifying] = useState<string | null>(null);
    const [verifyResult, setVerifyResult] = useState<Record<string, { ok: boolean; message?: string }>>({});
    const [forbidden, setForbidden] = useState(false);

    const load = async () => {
        setLoading(true);
        const r = await fetch("/api/admin/chat/repos");
        if (r.status === 403) { setForbidden(true); setLoading(false); return; }
        const data = await r.json();
        setRepos(data.repos ?? []);
        setLoading(false);
    };
    useEffect(() => { load(); }, []);

    const save = async () => {
        if (!editing) return;
        if (editing.id) {
            await fetch(`/api/admin/chat/repos/${editing.id}`, {
                method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(editing),
            });
        } else {
            await fetch("/api/admin/chat/repos", {
                method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(editing),
            });
        }
        setEditing(null);
        await load();
    };
    const remove = async (id: string) => {
        if (!confirm("Wirklich löschen?")) return;
        await fetch(`/api/admin/chat/repos/${id}`, { method: "DELETE" });
        await load();
    };
    const toggle = async (r: Repo) => {
        await fetch(`/api/admin/chat/repos/${r.id}`, {
            method: "PATCH", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ is_enabled: !r.is_enabled }),
        });
        await load();
    };
    const verify = async (r: Repo) => {
        setVerifying(r.id);
        const res = await fetch(`/api/admin/chat/repos/${r.id}/verify`, { method: "POST" });
        const data = await res.json();
        setVerifyResult((s) => ({ ...s, [r.id]: data }));
        setVerifying(null);
    };

    if (forbidden) return <div className="p-8 text-center text-sm text-gray-400">Zugriff verweigert.</div>;

    return (
        <div className="min-h-[calc(100vh-3.5rem-2.5rem)] bg-[#0B1120] text-gray-200 p-6">
            <div className="max-w-5xl mx-auto">
                <div className="flex items-center justify-between mb-2">
                    <h1 className="text-2xl font-semibold">{t("title")}</h1>
                    <button onClick={() => setEditing({ ...EMPTY })} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-2 text-sm">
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
                                    <th className="text-left px-3 py-2">Source</th>
                                    <th className="text-left px-3 py-2">Owner/Repo</th>
                                    <th className="text-left px-3 py-2">Branch</th>
                                    <th className="text-left px-3 py-2">Typ</th>
                                    <th className="text-left px-3 py-2">Status</th>
                                    <th className="text-right px-3 py-2">Aktionen</th>
                                </tr>
                            </thead>
                            <tbody>
                                {repos.length === 0 && (
                                    <tr><td colSpan={8} className="px-3 py-6 text-center text-gray-500">Keine Repos.</td></tr>
                                )}
                                {repos.map((r) => (
                                    <tr key={r.id} className="border-t border-[#2d3136]">
                                        <td className="px-3 py-2 font-mono text-xs">{r.key}</td>
                                        <td className="px-3 py-2">{r.name}</td>
                                        <td className="px-3 py-2 text-xs text-gray-400">{r.source}</td>
                                        <td className="px-3 py-2 text-xs text-gray-400">{r.owner}/{r.repo_name}</td>
                                        <td className="px-3 py-2 text-xs text-gray-400">{r.default_branch}</td>
                                        <td className="px-3 py-2 text-xs text-gray-400">{t(`kinds.${r.kind}` as any)}</td>
                                        <td className="px-3 py-2">
                                            <button onClick={() => toggle(r)} className={`text-xs px-2 py-1 rounded ${r.is_enabled ? "bg-green-900/30 text-green-400" : "bg-gray-800 text-gray-500"}`}>
                                                <Power className="w-3 h-3 inline" /> {r.is_enabled ? "an" : "aus"}
                                            </button>
                                        </td>
                                        <td className="px-3 py-2">
                                            <div className="flex items-center justify-end gap-2">
                                                <button onClick={() => verify(r)} disabled={verifying === r.id} className="text-xs text-blue-400 hover:text-blue-300 disabled:opacity-50 inline-flex items-center gap-1">
                                                    {verifying === r.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                                                    {t("actions.verify")}
                                                </button>
                                                <button onClick={() => setEditing(r)} className="text-xs text-gray-400 hover:text-gray-200"><Pencil className="w-3 h-3" /></button>
                                                <button onClick={() => remove(r.id)} className="text-xs text-gray-400 hover:text-red-400"><Trash2 className="w-3 h-3" /></button>
                                            </div>
                                            {verifyResult[r.id] && (
                                                <div className={`mt-1 text-[10px] ${verifyResult[r.id].ok ? "text-green-400" : "text-yellow-400"}`}>
                                                    {verifyResult[r.id].ok ? t("verifyResult.ok") : (verifyResult[r.id].message ?? t("verifyResult.fail"))}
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
                <SelectField label={t("fields.source")} value={value.source} onChange={(v) => onChange({ ...value, source: v as RepoSource })} options={[["github", "GitHub"], ["devops", "Azure DevOps"]]} />
                <Field label={t("fields.owner")} value={value.owner} onChange={(v) => onChange({ ...value, owner: v })} mono />
                <Field label={t("fields.repoName")} value={value.repo_name} onChange={(v) => onChange({ ...value, repo_name: v })} mono />
                <Field label={t("fields.defaultBranch")} value={value.default_branch} onChange={(v) => onChange({ ...value, default_branch: v })} mono />
                <SelectField label={t("fields.kind")} value={value.kind} onChange={(v) => onChange({ ...value, kind: v as RepoKind })} options={[["customer-app", t("kinds.customer-app")], ["bc-extension", t("kinds.bc-extension")]]} />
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

function Field({ label, value, onChange, mono }: { label: string; value: string; onChange: (v: string) => void; mono?: boolean }) {
    return (
        <label className="block">
            <span className="block text-xs text-gray-400 mb-1">{label}</span>
            <input value={value} onChange={(e) => onChange(e.target.value)} className={`w-full bg-[#1a1d21] border border-[#2d3136] rounded px-2 py-1.5 text-sm outline-none focus:border-blue-500 ${mono ? "font-mono" : ""}`} />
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
