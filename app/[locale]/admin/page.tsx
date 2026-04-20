"use client";

import { useState, useEffect } from "react";
import { useRouter } from "@/i18n/navigation";
import { ArrowLeft, Users, Shield, Loader2, UserCheck, UserX, Search } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { CustomerTilesSection } from "@/features/workspace/components/customer-tiles-section";

interface UserWithTiles {
    id: number;
    email: string;
    display_name: string;
    role: string;
    is_active: boolean;
    last_login?: string;
    tiles: Record<string, boolean>;
}

const ALL_TILE_KEYS = [
    { key: "workspace", label: "Workspace", icon: "📋" },
    { key: "al-app-factory", label: "AL-App Factory", icon: "🏭" },
    { key: "devops", label: "DevOps & Project", icon: "🚀" },
    { key: "factory", label: "Swarm Command Center", icon: "⚡" },
    { key: "knowledge", label: "Knowledge Base", icon: "📚" },
    { key: "agents", label: "Agent Squad", icon: "🧠" },
    { key: "dev-board", label: "Dev Board", icon: "🎯" },
    { key: "doc-generator", label: "Doc Generator", icon: "📄" },
];

export default function AdminPage() {
    const router = useRouter();
    const [users, setUsers] = useState<UserWithTiles[]>([]);
    const [loading, setLoading] = useState(true);
    const [authorized, setAuthorized] = useState(false);
    const [saving, setSaving] = useState<number | null>(null);
    const [search, setSearch] = useState("");
    const [needsBootstrap, setNeedsBootstrap] = useState(false);
    const [bootstrapping, setBootstrapping] = useState(false);

    useEffect(() => {
        // Check if user is admin
        fetch("/api/workspace/tile-permissions")
            .then(res => res.ok ? res.json() : null)
            .then(async (data) => {
                if (data?.role === "admin") {
                    setAuthorized(true);
                    fetchUsers();
                } else {
                    // Check if system has no admin yet → offer bootstrap
                    try {
                        const res = await fetch("/api/workspace/bootstrap-admin");
                        const info = await res.json();
                        if (!info.hasAdmin) {
                            setNeedsBootstrap(true);
                        }
                    } catch {}
                    setAuthorized(false);
                    setLoading(false);
                }
            })
            .catch(() => { setAuthorized(false); setLoading(false); });
    }, []);

    const claimAdmin = async () => {
        setBootstrapping(true);
        try {
            const res = await fetch("/api/workspace/bootstrap-admin", { method: "POST" });
            if (res.ok) {
                // Reload to pick up new role
                window.location.reload();
            } else {
                const data = await res.json();
                alert(data.error || "Fehler beim Einrichten.");
            }
        } catch { alert("Netzwerkfehler."); }
        finally { setBootstrapping(false); }
    };

    const fetchUsers = async () => {
        try {
            const res = await fetch("/api/workspace/users");
            if (res.ok) setUsers(await res.json());
        } catch (e) { console.error(e); }
        finally { setLoading(false); }
    };

    const changeRole = async (userId: number, role: string) => {
        setSaving(userId);
        const res = await fetch("/api/workspace/users", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userId, role }),
        });
        if (res.ok) {
            setUsers(prev => prev.map(u => u.id === userId ? { ...u, role } : u));
        } else {
            const data = await res.json().catch(() => ({}));
            alert(data.error || "Fehler beim Ändern der Rolle.");
        }
        setSaving(null);
    };

    const toggleActive = async (userId: number, isActive: boolean) => {
        setSaving(userId);
        const res = await fetch("/api/workspace/users", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userId, is_active: isActive }),
        });
        if (res.ok) {
            setUsers(prev => prev.map(u => u.id === userId ? { ...u, is_active: isActive } : u));
        } else {
            const data = await res.json().catch(() => ({}));
            alert(data.error || "Fehler beim Ändern des Status.");
        }
        setSaving(null);
    };

    const toggleTile = async (userId: number, tileKey: string, enabled: boolean) => {
        setSaving(userId);
        const user = users.find(u => u.id === userId);
        if (!user) return;

        const updatedTiles = { ...user.tiles, [tileKey]: enabled };
        await fetch("/api/workspace/tile-permissions", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userId, tiles: updatedTiles }),
        });
        setUsers(prev => prev.map(u => u.id === userId ? { ...u, tiles: updatedTiles } : u));
        setSaving(null);
    };

    const setTiles = async (userId: number, newTiles: Record<string, boolean>) => {
        setSaving(userId);
        await fetch("/api/workspace/tile-permissions", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userId, tiles: newTiles }),
        });
        setUsers(prev => prev.map(u => u.id === userId ? { ...u, tiles: newTiles } : u));
        setSaving(null);
    };

    const enableAllTiles = async (userId: number) => {
        setSaving(userId);
        const allTiles: Record<string, boolean> = {};
        ALL_TILE_KEYS.forEach(t => allTiles[t.key] = true);
        await fetch("/api/workspace/tile-permissions", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userId, tiles: allTiles }),
        });
        setUsers(prev => prev.map(u => u.id === userId ? { ...u, tiles: allTiles } : u));
        setSaving(null);
    };

    const disableAllTiles = async (userId: number) => {
        setSaving(userId);
        const noTiles: Record<string, boolean> = {};
        ALL_TILE_KEYS.forEach(t => noTiles[t.key] = false);
        await fetch("/api/workspace/tile-permissions", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userId, tiles: noTiles }),
        });
        setUsers(prev => prev.map(u => u.id === userId ? { ...u, tiles: noTiles } : u));
        setSaving(null);
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-[#0B1120] flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-slate-500" />
            </div>
        );
    }

    if (!authorized) {
        return (
            <div className="min-h-screen bg-[#0B1120] flex items-center justify-center px-4">
                <div className="text-center bg-slate-900/50 border border-slate-800 px-8 py-12 max-w-md">
                    <Shield className="w-12 h-12 mx-auto mb-4 text-slate-600" />
                    {needsBootstrap ? (
                        <>
                            <h2 className="text-white font-bold text-lg mb-2">Ersteinrichtung</h2>
                            <p className="text-slate-400 text-sm mb-6">
                                Es gibt noch keinen Admin. Klicke unten um dich selbst als ersten Admin einzurichten.
                            </p>
                            <button
                                onClick={claimAdmin}
                                disabled={bootstrapping}
                                className="px-6 py-2.5 bg-[#3f9c35] text-white text-sm font-medium hover:bg-[#367d2e] transition-colors disabled:opacity-50"
                            >
                                {bootstrapping ? <><Loader2 className="w-4 h-4 inline animate-spin mr-2" />Einrichten...</> : "Ich bin der Admin"}
                            </button>
                        </>
                    ) : (
                        <>
                            <h2 className="text-white font-bold text-lg mb-2">Nur für Admins</h2>
                            <p className="text-slate-400 text-sm mb-6">
                                Du benötigst Admin-Rechte um die Benutzerverwaltung zu öffnen.
                            </p>
                        </>
                    )}
                    <button
                        onClick={() => router.push("/")}
                        className="mt-4 px-6 py-2 bg-[#009cde] text-white text-sm font-medium hover:bg-[#007eb4] transition-colors"
                    >
                        Zurück zum Dashboard
                    </button>
                </div>
            </div>
        );
    }

    const activeUsers = users.filter(u => u.is_active);
    const inactiveUsers = users.filter(u => !u.is_active);
    const filteredActive = search
        ? activeUsers.filter(u => u.email.toLowerCase().includes(search.toLowerCase()) || u.display_name?.toLowerCase().includes(search.toLowerCase()))
        : activeUsers;
    const filteredInactive = search
        ? inactiveUsers.filter(u => u.email.toLowerCase().includes(search.toLowerCase()) || u.display_name?.toLowerCase().includes(search.toLowerCase()))
        : inactiveUsers;

    return (
        <div className="min-h-screen bg-[#0B1120] text-white">
            {/* Header */}
            <div className="border-b border-white/5 bg-[#0B1120]/80 backdrop-blur-md sticky top-0 z-50">
                <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <Link href="/" className="flex items-center gap-2 p-2 bg-slate-900/80 border border-white/10 text-slate-400 hover:text-white hover:bg-slate-800 transition-colors">
                            <ArrowLeft className="h-4 w-4" />
                        </Link>
                        <div className="flex items-center gap-3">
                            <Users className="h-5 w-5 text-[#009cde]" />
                            <h1 className="text-xl font-bold">Benutzerverwaltung</h1>
                        </div>
                    </div>
                    <div className="flex items-center gap-3 text-sm text-slate-400">
                        <span className="flex items-center gap-1.5">
                            <UserCheck className="w-4 h-4 text-[#3f9c35]" />
                            {activeUsers.length} aktiv
                        </span>
                        <span className="flex items-center gap-1.5">
                            <UserX className="w-4 h-4 text-slate-600" />
                            {inactiveUsers.length} deaktiviert
                        </span>
                    </div>
                </div>
            </div>

            <main className="max-w-7xl mx-auto px-6 py-8">
                {/* Search */}
                <div className="relative mb-8">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                    <input
                        type="text"
                        placeholder="Benutzer suchen..."
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        className="w-full max-w-md pl-10 pr-4 py-2.5 bg-slate-900/60 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#009cde]"
                    />
                </div>

                {/* Active Users */}
                <section className="mb-12">
                    <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4 flex items-center gap-2">
                        <UserCheck className="w-4 h-4 text-[#3f9c35]" />
                        Aktive Benutzer ({filteredActive.length})
                    </h2>
                    {filteredActive.length === 0 ? (
                        <p className="text-slate-600 text-sm py-4">Keine aktiven Benutzer gefunden.</p>
                    ) : (
                        <div className="space-y-3">
                            {filteredActive.map(user => (
                                <UserCard
                                    key={user.id}
                                    user={user}
                                    saving={saving === user.id}
                                    onChangeRole={changeRole}
                                    onToggleActive={toggleActive}
                                    onToggleTile={toggleTile}
                                    onSetTiles={setTiles}
                                    onEnableAll={enableAllTiles}
                                    onDisableAll={disableAllTiles}
                                />
                            ))}
                        </div>
                    )}
                </section>

                {/* Inactive Users */}
                {filteredInactive.length > 0 && (
                    <section>
                        <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4 flex items-center gap-2">
                            <UserX className="w-4 h-4 text-slate-600" />
                            Deaktivierte Benutzer ({filteredInactive.length})
                        </h2>
                        <div className="space-y-3 opacity-60">
                            {filteredInactive.map(user => (
                                <UserCard
                                    key={user.id}
                                    user={user}
                                    saving={saving === user.id}
                                    onChangeRole={changeRole}
                                    onToggleActive={toggleActive}
                                    onToggleTile={toggleTile}
                                    onSetTiles={setTiles}
                                    onEnableAll={enableAllTiles}
                                    onDisableAll={disableAllTiles}
                                />
                            ))}
                        </div>
                    </section>
                )}

                <p className="mt-12 text-slate-600 text-xs">
                    Benutzer werden automatisch beim ersten Login angelegt. Setze <code className="text-slate-500">ADMIN_EMAILS</code> in der .env um Admins automatisch zu befördern.
                </p>
            </main>
        </div>
    );
}

// ============================================================
// User Card Component
// ============================================================

interface UserCardProps {
    user: UserWithTiles;
    saving: boolean;
    onChangeRole: (userId: number, role: string) => void;
    onToggleActive: (userId: number, isActive: boolean) => void;
    onToggleTile: (userId: number, tileKey: string, enabled: boolean) => void;
    onSetTiles: (userId: number, newTiles: Record<string, boolean>) => void;
    onEnableAll: (userId: number) => void;
    onDisableAll: (userId: number) => void;
}

function UserCard({ user, saving, onChangeRole, onToggleActive, onToggleTile, onSetTiles, onEnableAll, onDisableAll }: UserCardProps) {
    const roleBadge: Record<string, { bg: string; text: string; label: string }> = {
        admin: { bg: "bg-[#e40046]/15", text: "text-[#e40046]", label: "Admin" },
        manager: { bg: "bg-[#009cde]/15", text: "text-[#009cde]", label: "Manager" },
        employee: { bg: "bg-slate-600/20", text: "text-slate-400", label: "Mitarbeiter" },
    };
    const badge = roleBadge[user.role] || roleBadge.employee;

    const enabledCount = ALL_TILE_KEYS.filter(t => user.tiles[t.key] === true).length;

    return (
        <div className={`bg-slate-900/40 border p-5 transition-colors ${saving ? 'border-[#009cde]/30' : 'border-white/5'}`}>
            {/* Top Row: User Info + Controls */}
            <div className="flex items-start gap-4 mb-4">
                {/* Avatar */}
                <div className="w-10 h-10 bg-[#009cde]/10 border border-[#009cde]/20 flex items-center justify-center text-[#009cde] font-bold text-sm shrink-0">
                    {(user.display_name || user.email).slice(0, 2).toUpperCase()}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                        <span className="font-bold text-white truncate">{user.display_name || user.email}</span>
                        <span className={`px-1.5 py-0.5 text-[10px] ${badge.bg} ${badge.text} font-medium`}>{badge.label}</span>
                        {!user.is_active && <span className="px-1.5 py-0.5 text-[10px] bg-slate-700/50 text-slate-500 font-medium">Deaktiviert</span>}
                    </div>
                    <p className="text-xs text-slate-500">{user.email}</p>
                    {user.last_login && (
                        <p className="text-[10px] text-slate-600 mt-0.5">
                            Letzter Login: {new Date(user.last_login).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </p>
                    )}
                </div>

                {/* Controls */}
                <div className="flex items-center gap-3 shrink-0">
                    {/* Role */}
                    <div className="flex items-center gap-2">
                        <label className="text-xs text-slate-500">Rolle:</label>
                        <select
                            value={user.role}
                            onChange={e => onChangeRole(user.id, e.target.value)}
                            className="bg-slate-800 border border-slate-700 px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#009cde]"
                        >
                            <option value="admin">Admin</option>
                            <option value="manager">Manager</option>
                            <option value="employee">Mitarbeiter</option>
                        </select>
                    </div>

                    {/* Active Toggle */}
                    <button
                        onClick={() => onToggleActive(user.id, !user.is_active)}
                        className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                            user.is_active
                                ? 'bg-[#3f9c35]/10 text-[#3f9c35] border border-[#3f9c35]/30 hover:bg-[#e40046]/10 hover:text-[#e40046] hover:border-[#e40046]/30'
                                : 'bg-slate-800 text-slate-500 border border-slate-700 hover:bg-[#3f9c35]/10 hover:text-[#3f9c35] hover:border-[#3f9c35]/30'
                        }`}
                        title={user.is_active ? 'Benutzer deaktivieren' : 'Benutzer aktivieren'}
                    >
                        {user.is_active ? <><UserCheck className="w-3 h-3 inline mr-1" />Aktiv</> : <><UserX className="w-3 h-3 inline mr-1" />Inaktiv</>}
                    </button>
                </div>
            </div>

            {/* Tile Permissions */}
            <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] text-slate-600 uppercase tracking-wider mr-1">Module ({enabledCount}/{ALL_TILE_KEYS.length}):</span>
                {ALL_TILE_KEYS.map(tile => {
                    const enabled = user.tiles[tile.key] === true;
                    return (
                        <button
                            key={tile.key}
                            onClick={() => onToggleTile(user.id, tile.key, !enabled)}
                            className={`px-2.5 py-1 text-xs font-medium transition-all ${
                                enabled
                                    ? 'bg-[#3f9c35]/10 text-[#3f9c35] border border-[#3f9c35]/20 hover:bg-[#3f9c35]/20'
                                    : 'bg-slate-800/40 text-slate-600 border border-slate-700/40 hover:text-slate-400 hover:border-slate-600'
                            }`}
                        >
                            {tile.icon} {tile.label}
                        </button>
                    );
                })}
                <span className="text-slate-700 mx-1">|</span>
                <button onClick={() => onEnableAll(user.id)} className="text-[10px] text-[#009cde] hover:text-[#007eb4] transition-colors">Alle an</button>
                <button onClick={() => onDisableAll(user.id)} className="text-[10px] text-slate-500 hover:text-slate-300 transition-colors">Alle aus</button>
            </div>

            {/* Customer-specific tile access (for knowledge / MCP) */}
            <div className="mt-4">
                <CustomerTilesSection
                    userId={user.id}
                    tiles={user.tiles}
                    onChange={(newTiles) => onSetTiles(user.id, newTiles)}
                />
            </div>
        </div>
    );
}
