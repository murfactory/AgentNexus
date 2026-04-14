"use client";

import { useState, useEffect } from "react";
import { Users, Loader2 } from "lucide-react";

interface UserWithTiles {
    id: number;
    email: string;
    display_name: string;
    role: string;
    is_active: boolean;
    last_login?: string;
    tiles: Record<string, boolean>;
}

const TILE_LABELS: Record<string, string> = {
    workspace: "Workspace",
    chat: "AL-App Factory",
    devops: "DevOps",
    factory: "Swarm Command Center",
    knowledge: "Knowledge Base",
    agents: "Agent Squad",
    "dev-board": "Dev Board",
    "doc-generator": "Doc Generator",
};

export function AdminPanel({ onClose }: { onClose: () => void }) {
    const [users, setUsers] = useState<UserWithTiles[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState<number | null>(null);

    const fetchUsers = async () => {
        try {
            const res = await fetch("/api/workspace/users");
            if (res.ok) setUsers(await res.json());
            else if (res.status === 403) alert("Nur Admins können Benutzer verwalten.");
        } catch (e) { console.error(e); }
        finally { setLoading(false); }
    };

    useEffect(() => { fetchUsers(); }, []);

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

    return (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[100] flex items-center justify-center p-4" onClick={onClose}>
            <div className="bg-[#0F1629] border border-slate-700 rounded-2xl w-full max-w-5xl max-h-[80vh] overflow-hidden shadow-2xl" onClick={e => e.stopPropagation()}>
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
                    <div className="flex items-center gap-3">
                        <Users className="h-5 w-5 text-amber-400" />
                        <h2 className="text-lg font-bold text-white">Benutzerverwaltung</h2>
                        <span className="text-xs bg-amber-500/20 text-amber-400 px-2 py-0.5 rounded-full">Admin</span>
                    </div>
                    <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors text-xl">&times;</button>
                </div>

                {/* Content */}
                <div className="overflow-y-auto max-h-[calc(80vh-64px)] p-6">
                    {loading ? (
                        <div className="flex items-center justify-center py-12 text-slate-500">
                            <Loader2 className="h-6 w-6 animate-spin mr-3" /> Lade Benutzer...
                        </div>
                    ) : users.length === 0 ? (
                        <p className="text-center text-slate-500 py-8">Keine Benutzer gefunden. Benutzer werden automatisch beim ersten Login angelegt.</p>
                    ) : (
                        <div className="space-y-4">
                            {users.map(user => (
                                <div key={user.id} className={`bg-slate-900/60 border rounded-xl p-4 transition-colors ${saving === user.id ? 'border-amber-500/30' : 'border-white/5'}`}>
                                    <div className="flex items-center gap-4 mb-3">
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2">
                                                <span className="text-sm font-bold text-white truncate">{user.display_name || user.email}</span>
                                                {user.role === "admin" && <span className="px-1.5 py-0.5 text-[10px] bg-red-500/20 text-red-400 rounded font-medium">Admin</span>}
                                                {user.role === "manager" && <span className="px-1.5 py-0.5 text-[10px] bg-blue-500/20 text-blue-400 rounded font-medium">Manager</span>}
                                                {user.role === "employee" && <span className="px-1.5 py-0.5 text-[10px] bg-slate-600/30 text-slate-400 rounded font-medium">Mitarbeiter</span>}
                                            </div>
                                            <p className="text-xs text-slate-500 mt-0.5">{user.email}</p>
                                            {user.last_login && (
                                                <p className="text-[10px] text-slate-600 mt-0.5">
                                                    Letzter Login: {new Date(user.last_login).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                                                </p>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <label className="text-xs text-slate-500">Rolle:</label>
                                            <select
                                                value={user.role}
                                                onChange={(e) => changeRole(user.id, e.target.value)}
                                                className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500/50"
                                            >
                                                <option value="admin">Admin</option>
                                                <option value="manager">Manager</option>
                                                <option value="employee">Mitarbeiter</option>
                                            </select>
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {Object.entries(TILE_LABELS).map(([key, label]) => {
                                            const enabled = user.tiles[key] !== false;
                                            return (
                                                <button
                                                    key={key}
                                                    onClick={() => toggleTile(user.id, key, !enabled)}
                                                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                                                        enabled
                                                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25'
                                                            : 'bg-slate-800/50 text-slate-600 border border-slate-700/50 hover:text-slate-400 hover:border-slate-600'
                                                    }`}
                                                >
                                                    {enabled ? '\u2713' : '\u2715'} {label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
