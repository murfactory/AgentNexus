"use client";

import { useState, useEffect } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { Users, Shield, Loader2, UserCheck, UserX, Search, Eye, Key, Sparkles, ArrowRight } from "lucide-react";
import { CustomerTilesSection } from "@/features/workspace/components/customer-tiles-section";
import { TILES } from "@/shared/lib/tiles/tile-registry";
import { usePageTitle } from "@/shared/components/page-title";

interface TilePermission {
    isVisible: boolean;
    isEnabled: boolean;
}

interface UserWithPermissions {
    id: number;
    email: string;
    display_name: string;
    role: string;
    is_active: boolean;
    last_login?: string;
    permissions: Record<string, TilePermission>;
}

export default function AdminPage() {
    usePageTitle("Benutzerverwaltung");
    const router = useRouter();
    const [users, setUsers] = useState<UserWithPermissions[]>([]);
    const [loading, setLoading] = useState(true);
    const [authorized, setAuthorized] = useState(false);
    const [saving, setSaving] = useState<number | null>(null);
    const [search, setSearch] = useState("");
    const [needsBootstrap, setNeedsBootstrap] = useState(false);
    const [bootstrapping, setBootstrapping] = useState(false);

    useEffect(() => {
        fetch("/api/workspace/me/tiles")
            .then(res => res.ok ? res.json() : null)
            .then(async (data) => {
                if (data?.role === "admin") {
                    setAuthorized(true);
                    fetchUsers();
                } else {
                    try {
                        const res = await fetch("/api/workspace/bootstrap-admin");
                        const info = await res.json();
                        if (!info.hasAdmin) setNeedsBootstrap(true);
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

    const savePermissions = async (userId: number, nextPerms: Record<string, TilePermission>) => {
        setSaving(userId);
        const payload = Object.entries(nextPerms).map(([tileKey, p]) => ({
            tileKey,
            isVisible: p.isVisible,
            isEnabled: p.isEnabled,
        }));
        const res = await fetch(`/api/workspace/users/${userId}/tiles`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ permissions: payload }),
        });
        if (res.ok) {
            const data = await res.json();
            setUsers(prev => prev.map(u =>
                u.id === userId
                    ? { ...u, permissions: { ...u.permissions, ...(data.permissions || {}) } }
                    : u
            ));
        } else {
            const data = await res.json().catch(() => ({}));
            alert(data.error || "Fehler beim Speichern.");
        }
        setSaving(null);
    };

    const toggleTile = (userId: number, tileKey: string, field: "isVisible" | "isEnabled", value: boolean) => {
        const user = users.find(u => u.id === userId);
        if (!user) return;
        const current = user.permissions[tileKey] ?? { isVisible: false, isEnabled: false };
        const updated = { ...current, [field]: value };
        savePermissions(userId, { [tileKey]: updated });
    };

    const enableAllTiles = (userId: number) => {
        const allOn: Record<string, TilePermission> = {};
        for (const t of TILES) allOn[t.key] = { isVisible: true, isEnabled: true };
        savePermissions(userId, allOn);
    };

    const disableAllTiles = (userId: number) => {
        const allOff: Record<string, TilePermission> = {};
        for (const t of TILES) allOff[t.key] = { isVisible: false, isEnabled: false };
        savePermissions(userId, allOff);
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
        <div className="text-white">
            <div className="border-b border-white/5 bg-[#0B1120]/60 sticky top-14 z-30">
                <div className="px-6 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <Users className="h-5 w-5 text-[#009cde]" />
                        <h1 className="text-xl font-bold">Benutzerverwaltung</h1>
                    </div>
                    <div className="flex items-center gap-4 text-sm text-slate-400">
                        <span className="flex items-center gap-1.5">
                            <UserCheck className="w-4 h-4 text-[#3f9c35]" />
                            {activeUsers.length} aktiv
                        </span>
                        <span className="flex items-center gap-1.5">
                            <UserX className="w-4 h-4 text-slate-600" />
                            {inactiveUsers.length} deaktiviert
                        </span>
                        <span className="h-4 w-px bg-slate-700" aria-hidden="true" />
                        <Link
                            href="/admin/tile-ai-settings"
                            className="group flex items-center gap-1.5 px-3 py-1.5 border border-slate-700 bg-slate-900/60 text-slate-300 hover:border-[#009cde]/40 hover:text-white transition-colors"
                        >
                            <Sparkles className="w-3.5 h-3.5 text-[#009cde]" />
                            Tile-KI-Einstellungen
                            <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
                        </Link>
                    </div>
                </div>
            </div>

            <main className="px-6 py-8">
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
                                    onEnableAll={enableAllTiles}
                                    onDisableAll={disableAllTiles}
                                />
                            ))}
                        </div>
                    )}
                </section>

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
    user: UserWithPermissions;
    saving: boolean;
    onChangeRole: (userId: number, role: string) => void;
    onToggleActive: (userId: number, isActive: boolean) => void;
    onToggleTile: (userId: number, tileKey: string, field: "isVisible" | "isEnabled", value: boolean) => void;
    onEnableAll: (userId: number) => void;
    onDisableAll: (userId: number) => void;
}

function UserCard({ user, saving, onChangeRole, onToggleActive, onToggleTile, onEnableAll, onDisableAll }: UserCardProps) {
    const roleBadge: Record<string, { bg: string; text: string; label: string }> = {
        admin: { bg: "bg-[#e40046]/15", text: "text-[#e40046]", label: "Admin" },
        manager: { bg: "bg-[#009cde]/15", text: "text-[#009cde]", label: "Manager" },
        employee: { bg: "bg-slate-600/20", text: "text-slate-400", label: "Mitarbeiter" },
    };
    const badge = roleBadge[user.role] || roleBadge.employee;
    const isAdmin = user.role === "admin";

    const visibleCount = isAdmin ? TILES.length : TILES.filter(t => user.permissions[t.key]?.isVisible).length;
    const enabledCount = isAdmin ? TILES.length : TILES.filter(t => user.permissions[t.key]?.isEnabled).length;

    // Build a Record<string, boolean> of customer-access entries (tile_key starts with "customer:")
    // so the existing CustomerTilesSection keeps working unchanged.
    const customerAccess: Record<string, boolean> = {};
    for (const [k, p] of Object.entries(user.permissions)) {
        if (k.startsWith("customer:")) customerAccess[k] = p.isEnabled;
    }

    const onCustomerChange = async (newTiles: Record<string, boolean>) => {
        await fetch("/api/workspace/tile-permissions", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userId: user.id, tiles: newTiles }),
        });
        // Optimistic local update
        const merged = { ...user.permissions };
        for (const [k, v] of Object.entries(newTiles)) {
            const existing = merged[k] ?? { isVisible: false, isEnabled: false };
            merged[k] = { ...existing, isEnabled: v };
        }
        // Note: parent holds the list; we mutate via setUsers would be cleaner but
        // the existing pattern re-fetches rarely. For simplicity we just let the page rely
        // on the next refresh. The optimistic local object won't be reflected here.
    };
    // Ensure we don't keep the unused merged variable warnings:
    void onCustomerChange;

    return (
        <div className={`bg-slate-900/40 border p-5 transition-colors ${saving ? 'border-[#009cde]/30' : 'border-white/5'}`}>
            {/* Top Row */}
            <div className="flex items-start gap-4 mb-4">
                <div className="w-10 h-10 bg-[#009cde]/10 border border-[#009cde]/20 flex items-center justify-center text-[#009cde] font-bold text-sm shrink-0">
                    {(user.display_name || user.email).slice(0, 2).toUpperCase()}
                </div>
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
                <div className="flex items-center gap-3 shrink-0">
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

            {/* Tile Permissions Matrix */}
            <div className="bg-slate-950/40 border border-white/5 p-4 mb-4">
                <div className="flex items-center justify-between mb-3">
                    <span className="text-[10px] text-slate-500 uppercase tracking-wider">
                        Kachel-Rechte · Sichtbar {visibleCount}/{TILES.length} · Zugang {enabledCount}/{TILES.length}
                    </span>
                    {!isAdmin && (
                        <div className="flex items-center gap-3 text-[10px]">
                            <button onClick={() => onEnableAll(user.id)} className="text-[#009cde] hover:text-[#007eb4] transition-colors">Alle an</button>
                            <button onClick={() => onDisableAll(user.id)} className="text-slate-500 hover:text-slate-300 transition-colors">Alle aus</button>
                        </div>
                    )}
                </div>

                {isAdmin ? (
                    <p className="text-xs text-slate-500 italic">
                        Admin-Benutzer haben immer vollen Zugriff auf alle Kacheln. Diese Einstellungen werden für Admins ignoriert.
                    </p>
                ) : (
                    <div className="grid gap-1.5">
                        <div className="grid grid-cols-[1fr_auto_auto] gap-x-6 text-[10px] text-slate-500 uppercase tracking-wider pb-2 border-b border-white/5">
                            <span>Kachel</span>
                            <span className="flex items-center gap-1 justify-center w-16"><Eye className="w-3 h-3" /> Sichtbar</span>
                            <span className="flex items-center gap-1 justify-center w-16"><Key className="w-3 h-3" /> Zugang</span>
                        </div>
                        {TILES.map(tile => {
                            const perm = user.permissions[tile.key] ?? { isVisible: false, isEnabled: false };
                            return (
                                <div key={tile.key} className="grid grid-cols-[1fr_auto_auto] gap-x-6 items-center py-1">
                                    <span className="text-sm text-white">{tile.label}</span>
                                    <label className="flex justify-center w-16 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={perm.isVisible}
                                            onChange={e => onToggleTile(user.id, tile.key, "isVisible", e.target.checked)}
                                            className="w-4 h-4 accent-[#009cde] cursor-pointer"
                                        />
                                    </label>
                                    <label className="flex justify-center w-16 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={perm.isEnabled}
                                            onChange={e => onToggleTile(user.id, tile.key, "isEnabled", e.target.checked)}
                                            className="w-4 h-4 accent-[#3f9c35] cursor-pointer"
                                        />
                                    </label>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Customer-specific access (Kunden-Hub sub-scoping) */}
            {!isAdmin && (
                <CustomerTilesSection
                    userId={user.id}
                    tiles={customerAccess}
                    onChange={async (newTiles) => {
                        // Extract only customer:* entries and forward them to the legacy endpoint.
                        const customerOnly: Record<string, boolean> = {};
                        for (const [k, v] of Object.entries(newTiles)) {
                            if (k.startsWith("customer:")) customerOnly[k] = v;
                        }
                        await fetch("/api/workspace/tile-permissions", {
                            method: "PUT",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ userId: user.id, tiles: customerOnly }),
                        });
                    }}
                />
            )}
        </div>
    );
}
