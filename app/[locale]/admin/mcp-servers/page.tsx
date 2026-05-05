'use client';

// =============================================
// /admin/mcp-servers — CRUD + Test for SwarmMcpConnections
// =============================================
// Mirrors the dark-theme conventions from /admin/tile-ai-settings
// (auth-check via /api/workspace/me/tiles, usePageTitle hook,
// access-denied screen, full-width content).
// Backed by the M3b-1 admin API at /api/swarm/mcp-connections.
// =============================================

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import {
    Loader2,
    Shield,
    Plug,
    Plus,
    PlayCircle,
    Pencil,
    Trash2,
    X,
    Save,
    CheckCircle2,
    XCircle,
} from 'lucide-react';
import { usePageTitle } from '@/shared/components/page-title';
import type { McpConnection, McpAuthType, McpTransport } from '@/features/swarm/lib/types-v3';

// =============================================
// Types
// =============================================

interface FormState {
    name: string;
    description: string;
    transport: McpTransport;
    endpoint: string;
    command: string;
    auth_type: McpAuthType;
    auth_secret_ref: string;
    icon_emoji: string;
    is_enabled: boolean;
}

interface TestResult {
    ok: boolean;
    toolCount: number;
    tools: string[];
    error?: string;
}

const EMPTY_FORM: FormState = {
    name: '',
    description: '',
    transport: 'http',
    endpoint: '',
    command: '',
    auth_type: 'none',
    auth_secret_ref: '',
    icon_emoji: '',
    is_enabled: true,
};

function connectionToForm(conn: McpConnection): FormState {
    return {
        name: conn.name,
        description: conn.description ?? '',
        transport: conn.transport,
        endpoint: conn.endpoint ?? '',
        command: conn.command ?? '',
        auth_type: conn.auth_type,
        auth_secret_ref: conn.auth_secret_ref ?? '',
        icon_emoji: conn.icon_emoji ?? '',
        is_enabled: conn.is_enabled,
    };
}

// =============================================
// Page
// =============================================

export default function McpServersAdminPage() {
    usePageTitle('MCP-Server');
    const router = useRouter();

    const [connections, setConnections] = useState<McpConnection[]>([]);
    const [loading, setLoading] = useState(true);
    const [authorized, setAuthorized] = useState(false);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [editing, setEditing] = useState<McpConnection | null>(null);

    // Per-connection ephemeral test results, auto-collapsed after ~5s.
    const [testResults, setTestResults] = useState<Record<string, TestResult>>({});
    const [testing, setTesting] = useState<Record<string, boolean>>({});

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const me = await fetch('/api/workspace/me/tiles').then((r) => (r.ok ? r.json() : null));
                if (cancelled) return;
                if (me?.role !== 'admin') {
                    setAuthorized(false);
                    setLoading(false);
                    return;
                }
                setAuthorized(true);
                await refresh();
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    const refresh = async () => {
        const res = await fetch('/api/swarm/mcp-connections');
        if (!res.ok) return;
        const data = await res.json();
        setConnections((data.connections as McpConnection[]) ?? []);
    };

    const openCreate = () => {
        setEditing(null);
        setDrawerOpen(true);
    };

    const openEdit = (conn: McpConnection) => {
        setEditing(conn);
        setDrawerOpen(true);
    };

    const closeDrawer = () => {
        setDrawerOpen(false);
        setEditing(null);
    };

    const handleSaved = async () => {
        await refresh();
        closeDrawer();
    };

    const handleDelete = async (conn: McpConnection) => {
        if (conn.is_system) return; // UI-side defense, also enforced server-side
        if (!confirm(`Connection "${conn.name}" wirklich löschen?`)) return;
        const res = await fetch(`/api/swarm/mcp-connections/${conn.id}`, { method: 'DELETE' });
        if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            alert(data.error ?? 'Löschen fehlgeschlagen.');
            return;
        }
        await refresh();
    };

    const handleTest = async (conn: McpConnection) => {
        setTesting((prev) => ({ ...prev, [conn.id]: true }));
        try {
            const res = await fetch(`/api/swarm/mcp-connections/${conn.id}/test`, { method: 'POST' });
            const data = await res.json();
            const result: TestResult = {
                ok: !!data.ok,
                toolCount: data.toolCount ?? 0,
                tools: data.tools ?? [],
                error: data.error,
            };
            setTestResults((prev) => ({ ...prev, [conn.id]: result }));
            // Auto-collapse after 5s.
            window.setTimeout(() => {
                setTestResults((prev) => {
                    const next = { ...prev };
                    delete next[conn.id];
                    return next;
                });
            }, 5000);
        } catch (err: any) {
            setTestResults((prev) => ({
                ...prev,
                [conn.id]: { ok: false, toolCount: 0, tools: [], error: err?.message ?? 'Netzwerkfehler.' },
            }));
        } finally {
            setTesting((prev) => ({ ...prev, [conn.id]: false }));
        }
    };

    const handleToggleEnabled = async (conn: McpConnection) => {
        const res = await fetch(`/api/swarm/mcp-connections/${conn.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ is_enabled: !conn.is_enabled }),
        });
        if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            alert(data.error ?? 'Update fehlgeschlagen.');
            return;
        }
        await refresh();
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
                <div className="text-center bg-[#1a1d21] border border-[#2d3136] px-8 py-12 max-w-md rounded-xl">
                    <Shield className="w-12 h-12 mx-auto mb-4 text-slate-600" />
                    <h2 className="text-white font-bold text-lg mb-2">Nur für Admins</h2>
                    <p className="text-slate-400 text-sm mb-6">
                        Du benötigst Admin-Rechte um MCP-Server zu verwalten.
                    </p>
                    <button
                        onClick={() => router.push('/')}
                        className="px-6 py-2 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-medium rounded-lg transition-colors"
                    >
                        Zurück zum Dashboard
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="text-slate-100 p-6">
            <header className="mb-6 flex items-start justify-between gap-4 flex-wrap">
                <div>
                    <div className="flex items-center gap-3 mb-2">
                        <Plug className="h-5 w-5 text-cyan-400" />
                        <h1 className="text-xl font-bold">MCP-Server</h1>
                    </div>
                    <p className="text-sm text-slate-400 max-w-3xl">
                        Verwalte Model-Context-Protocol-Connections für den Swarm. Aktive Connections
                        werden für Rollen und Skills im Editor zur Auswahl angeboten und beim Agent-Run
                        als Tools mit dem Connection-Namen-Prefix exponiert.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={openCreate}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-500 hover:to-cyan-500 text-white text-sm font-medium shadow-lg shadow-purple-900/20 transition-all"
                >
                    <Plus className="w-4 h-4" />
                    Neue Connection
                </button>
            </header>

            {connections.length === 0 ? (
                <div className="bg-[#1a1d21] border border-[#2d3136] rounded-xl p-12 text-center">
                    <Plug className="w-10 h-10 mx-auto mb-3 text-slate-600" />
                    <p className="text-slate-300 font-medium mb-1">Noch keine MCP-Server</p>
                    <p className="text-sm text-slate-500 mb-6">
                        Lege eine Connection an um externe Tools für deine Agenten zu aktivieren.
                    </p>
                    <button
                        type="button"
                        onClick={openCreate}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-medium"
                    >
                        <Plus className="w-4 h-4" />
                        Erste Connection anlegen
                    </button>
                </div>
            ) : (
                <div className="space-y-3">
                    {connections.map((conn) => (
                        <ConnectionCard
                            key={conn.id}
                            conn={conn}
                            testResult={testResults[conn.id]}
                            testing={!!testing[conn.id]}
                            onTest={() => handleTest(conn)}
                            onEdit={() => openEdit(conn)}
                            onDelete={() => handleDelete(conn)}
                            onToggleEnabled={() => handleToggleEnabled(conn)}
                        />
                    ))}
                </div>
            )}

            {drawerOpen && (
                <EditDrawer
                    initial={editing}
                    onClose={closeDrawer}
                    onSaved={handleSaved}
                />
            )}
        </div>
    );
}

// =============================================
// Card
// =============================================

interface CardProps {
    conn: McpConnection;
    testResult: TestResult | undefined;
    testing: boolean;
    onTest: () => void;
    onEdit: () => void;
    onDelete: () => void;
    onToggleEnabled: () => void;
}

function ConnectionCard({
    conn,
    testResult,
    testing,
    onTest,
    onEdit,
    onDelete,
    onToggleEnabled,
}: CardProps) {
    const targetText =
        conn.transport === 'stdio'
            ? conn.command ?? '—'
            : conn.endpoint ?? '—';

    return (
        <div className="bg-[#1a1d21] border border-[#2d3136] rounded-xl p-5">
            <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-[#151921] border border-white/5 flex items-center justify-center text-lg flex-shrink-0">
                        {conn.icon_emoji ?? <Plug className="w-4 h-4 text-slate-500" />}
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="font-semibold text-slate-100 text-sm">{conn.name}</h2>
                            <span className="text-[10px] uppercase tracking-wider text-slate-500 px-1.5 py-0.5 bg-[#151921] rounded">
                                {conn.transport}
                            </span>
                            <span className="text-[10px] uppercase tracking-wider text-slate-500 px-1.5 py-0.5 bg-[#151921] rounded">
                                auth: {conn.auth_type}
                            </span>
                            {conn.is_system && (
                                <span className="text-[10px] uppercase tracking-wider text-amber-400 px-1.5 py-0.5 bg-amber-500/10 border border-amber-500/30 rounded">
                                    System
                                </span>
                            )}
                            {!conn.is_enabled && (
                                <span className="text-[10px] uppercase tracking-wider text-red-400 px-1.5 py-0.5 bg-red-500/10 border border-red-500/30 rounded">
                                    Deaktiviert
                                </span>
                            )}
                        </div>
                        {conn.description && (
                            <p className="text-xs text-slate-500 mt-1 max-w-2xl">{conn.description}</p>
                        )}
                        <code className="text-[11px] text-slate-500 mt-1 block break-all">
                            {targetText}
                        </code>
                    </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                        type="button"
                        onClick={onToggleEnabled}
                        className={`text-[11px] px-3 py-1.5 rounded-lg border transition-colors ${
                            conn.is_enabled
                                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                                : 'bg-[#151921] border-white/10 text-slate-400 hover:text-slate-200'
                        }`}
                    >
                        {conn.is_enabled ? 'Aktiv' : 'Inaktiv'}
                    </button>
                    <button
                        type="button"
                        onClick={onTest}
                        disabled={testing}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50 transition-colors"
                    >
                        {testing ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                            <PlayCircle className="w-3 h-3" />
                        )}
                        Test
                    </button>
                    <button
                        type="button"
                        onClick={onEdit}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] bg-[#151921] border border-white/10 text-slate-300 hover:text-white hover:border-white/20 transition-colors"
                    >
                        <Pencil className="w-3 h-3" />
                        Edit
                    </button>
                    <button
                        type="button"
                        onClick={onDelete}
                        disabled={conn.is_system}
                        title={conn.is_system ? 'System-Connections können nicht gelöscht werden.' : 'Löschen'}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] bg-red-500/10 border border-red-500/30 text-red-300 hover:bg-red-500/20 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    >
                        <Trash2 className="w-3 h-3" />
                    </button>
                </div>
            </div>

            {testResult && (
                <div
                    className={`mt-4 px-3 py-2 rounded-lg text-xs flex items-start gap-2 ${
                        testResult.ok
                            ? 'bg-emerald-500/5 border border-emerald-500/30 text-emerald-300'
                            : 'bg-red-500/5 border border-red-500/30 text-red-300'
                    }`}
                >
                    {testResult.ok ? (
                        <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    ) : (
                        <XCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                        {testResult.ok ? (
                            <>
                                <p className="font-medium">{testResult.toolCount} Tools geladen.</p>
                                {testResult.tools.length > 0 && (
                                    <p className="text-[11px] text-slate-400 mt-1 break-all">
                                        {testResult.tools.slice(0, 8).join(', ')}
                                        {testResult.tools.length > 8 && ` … (+${testResult.tools.length - 8})`}
                                    </p>
                                )}
                            </>
                        ) : (
                            <p>{testResult.error ?? 'Connection fehlgeschlagen.'}</p>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

// =============================================
// Edit Drawer
// =============================================

interface DrawerProps {
    initial: McpConnection | null;
    onClose: () => void;
    onSaved: () => void;
}

function EditDrawer({ initial, onClose, onSaved }: DrawerProps) {
    const isEditing = initial !== null;
    const [form, setForm] = useState<FormState>(() =>
        initial ? connectionToForm(initial) : EMPTY_FORM,
    );
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const needsEndpoint = form.transport === 'http' || form.transport === 'sse';
    const needsCommand = form.transport === 'stdio';
    const needsAuthSecret = form.auth_type === 'bearer' || form.auth_type === 'api_key';

    const validation = useMemo<string | null>(() => {
        if (!form.name.trim()) return 'Name ist erforderlich.';
        if (needsEndpoint && !form.endpoint.trim()) return 'Endpoint ist erforderlich.';
        if (needsCommand && !form.command.trim()) return 'Command ist erforderlich.';
        if (needsAuthSecret && !form.auth_secret_ref.trim())
            return 'auth_secret_ref ist erforderlich.';
        return null;
    }, [form, needsEndpoint, needsCommand, needsAuthSecret]);

    const handleSave = async () => {
        if (validation) {
            setError(validation);
            return;
        }
        setSaving(true);
        setError(null);
        try {
            const body = {
                name: form.name.trim(),
                description: form.description.trim() || null,
                transport: form.transport,
                endpoint: needsEndpoint ? form.endpoint.trim() : null,
                command: needsCommand ? form.command.trim() : null,
                auth_type: form.auth_type,
                auth_secret_ref: needsAuthSecret ? form.auth_secret_ref.trim() : null,
                icon_emoji: form.icon_emoji.trim() || null,
                is_enabled: form.is_enabled,
            };
            const url = isEditing
                ? `/api/swarm/mcp-connections/${initial.id}`
                : '/api/swarm/mcp-connections';
            const method = isEditing ? 'PATCH' : 'POST';
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                setError(data.error ?? `Speichern fehlgeschlagen (${res.status}).`);
                return;
            }
            onSaved();
        } catch (err: any) {
            setError(err?.message ?? 'Netzwerkfehler.');
        } finally {
            setSaving(false);
        }
    };

    const inputClass =
        'w-full bg-[#0B1120] border border-[#2d3136] rounded-lg px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 transition-colors';
    const labelClass = 'block text-xs font-medium text-slate-300 mb-1.5';

    return (
        <div className="fixed inset-0 z-50 flex">
            <div
                className="absolute inset-0 bg-black/60 backdrop-blur-sm"
                onClick={onClose}
            />
            <div className="relative ml-auto h-full w-full max-w-lg bg-[#1a1d21] border-l border-[#2d3136] shadow-2xl flex flex-col">
                <header className="flex items-center justify-between px-5 py-4 border-b border-[#2d3136]">
                    <h2 className="text-base font-semibold text-slate-100">
                        {isEditing ? `Connection bearbeiten: ${initial.name}` : 'Neue Connection'}
                    </h2>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </header>

                <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
                    {isEditing && initial.is_system && (
                        <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 text-xs text-amber-300">
                            System-Connection: Endpoint und Auth dürfen geändert werden, das Löschen
                            ist gesperrt (siehe Migrations-Seeds).
                        </div>
                    )}

                    <div>
                        <label className={labelClass}>Name *</label>
                        <input
                            type="text"
                            value={form.name}
                            onChange={(e) => setForm({ ...form, name: e.target.value })}
                            placeholder="z.B. github"
                            maxLength={100}
                            className={inputClass}
                        />
                    </div>

                    <div>
                        <label className={labelClass}>Beschreibung</label>
                        <textarea
                            value={form.description}
                            onChange={(e) => setForm({ ...form, description: e.target.value })}
                            placeholder="Wofür wird diese Connection genutzt?"
                            rows={2}
                            className={`${inputClass} resize-none`}
                        />
                    </div>

                    <div>
                        <label className={labelClass}>Transport</label>
                        <div className="flex gap-2">
                            {(['http', 'sse', 'stdio'] as McpTransport[]).map((t) => (
                                <button
                                    key={t}
                                    type="button"
                                    onClick={() => setForm({ ...form, transport: t })}
                                    className={`flex-1 px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                                        form.transport === t
                                            ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200'
                                            : 'bg-[#0B1120] border-[#2d3136] text-slate-400 hover:text-slate-200'
                                    }`}
                                >
                                    {t}
                                </button>
                            ))}
                        </div>
                    </div>

                    {needsEndpoint && (
                        <div>
                            <label className={labelClass}>Endpoint *</label>
                            <input
                                type="text"
                                value={form.endpoint}
                                onChange={(e) => setForm({ ...form, endpoint: e.target.value })}
                                placeholder="https://api.example.com/mcp"
                                className={inputClass}
                            />
                        </div>
                    )}

                    {needsCommand && (
                        <div>
                            <label className={labelClass}>Command *</label>
                            <input
                                type="text"
                                value={form.command}
                                onChange={(e) => setForm({ ...form, command: e.target.value })}
                                placeholder="npx -y @modelcontextprotocol/server-github"
                                className={`${inputClass} font-mono`}
                            />
                        </div>
                    )}

                    <div>
                        <label className={labelClass}>Auth-Type</label>
                        <select
                            value={form.auth_type}
                            onChange={(e) =>
                                setForm({ ...form, auth_type: e.target.value as McpAuthType })
                            }
                            className={inputClass}
                        >
                            <option value="none">none</option>
                            <option value="bearer">bearer</option>
                            <option value="api_key">api_key</option>
                            <option value="github_app">github_app</option>
                        </select>
                    </div>

                    {needsAuthSecret && (
                        <div>
                            <label className={labelClass}>auth_secret_ref *</label>
                            <input
                                type="text"
                                value={form.auth_secret_ref}
                                onChange={(e) =>
                                    setForm({ ...form, auth_secret_ref: e.target.value })
                                }
                                placeholder="kv-rsm-solution-nexus/<secret-name>"
                                className={`${inputClass} font-mono`}
                            />
                            <p className="text-[10px] text-slate-500 mt-1">
                                Referenz auf einen Azure-KeyVault-Secret-Eintrag. Format:&nbsp;
                                <code className="text-slate-400">kv-rsm-solution-nexus/&lt;secret-name&gt;</code>
                            </p>
                        </div>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={labelClass}>Icon (Emoji)</label>
                            <input
                                type="text"
                                value={form.icon_emoji}
                                onChange={(e) => setForm({ ...form, icon_emoji: e.target.value })}
                                placeholder="🔌"
                                maxLength={4}
                                className={inputClass}
                            />
                        </div>
                        <div>
                            <label className={labelClass}>Status</label>
                            <button
                                type="button"
                                onClick={() => setForm({ ...form, is_enabled: !form.is_enabled })}
                                className={`w-full px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                                    form.is_enabled
                                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                                        : 'bg-red-500/10 border-red-500/30 text-red-300'
                                }`}
                            >
                                {form.is_enabled ? 'Aktiviert' : 'Deaktiviert'}
                            </button>
                        </div>
                    </div>

                    {error && (
                        <div className="bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2 text-xs text-red-300">
                            {error}
                        </div>
                    )}
                </div>

                <footer className="px-5 py-4 border-t border-[#2d3136] flex items-center justify-end gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-lg text-sm text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
                    >
                        Abbrechen
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={saving || !!validation}
                        className="flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-500 hover:to-cyan-500 text-white text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                    >
                        {saving ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                            <Save className="w-4 h-4" />
                        )}
                        Speichern
                    </button>
                </footer>
            </div>
        </div>
    );
}
