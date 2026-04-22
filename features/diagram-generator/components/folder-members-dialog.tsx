"use client";

import { useEffect, useState } from "react";
import { X, UserPlus, Trash2, Loader2, Users } from "lucide-react";
import type { DiagramFolder, DiagramFolderMember } from "../lib/types";

interface Props {
    folder: DiagramFolder;
    currentUserId: number | null;
    onClose: () => void;
}

export function FolderMembersDialog({ folder, currentUserId, onClose }: Props) {
    const [members, setMembers] = useState<DiagramFolderMember[]>([]);
    const [loading, setLoading] = useState(true);
    const [email, setEmail] = useState("");
    const [adding, setAdding] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const isOwner = currentUserId != null && folder.owner_user_id === currentUserId;

    useEffect(() => {
        fetch(`/api/diagram-generator/folders/${folder.id}/members`)
            .then((r) => r.json())
            .then((d) => setMembers(d.members ?? []))
            .finally(() => setLoading(false));
    }, [folder.id]);

    async function onAdd(e: React.FormEvent) {
        e.preventDefault();
        if (!email.trim() || adding) return;
        setAdding(true);
        setError(null);
        try {
            const res = await fetch(`/api/diagram-generator/folders/${folder.id}/members`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: email.trim() }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.error || `HTTP ${res.status}`);
            } else {
                setMembers(data.members ?? []);
                setEmail("");
            }
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setAdding(false);
        }
    }

    async function onRemove(userId: number) {
        if (!confirm("Mitglied aus Ordner entfernen?")) return;
        const res = await fetch(`/api/diagram-generator/folders/${folder.id}/members/${userId}`, {
            method: "DELETE",
        });
        if (res.ok) {
            setMembers((prev) => prev.filter((m) => m.user_id !== userId));
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/60" onClick={onClose} />
            <div className="relative z-10 w-full max-w-lg rounded-lg border border-[#2d3136] bg-[#0F1629] p-6 text-white shadow-2xl">
                <div className="mb-4 flex items-start justify-between">
                    <div>
                        <h2 className="flex items-center gap-2 text-lg font-semibold">
                            <Users className="h-5 w-5 text-cyan-400" />
                            Ordner teilen — {folder.name}
                        </h2>
                        <p className="mt-1 text-xs text-slate-400">
                            Mitglieder sehen alle Diagramme im Ordner (read-only). Nur der Owner kann hinzufügen/entfernen und den Ordner löschen.
                        </p>
                    </div>
                    <button onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-[#111827] hover:text-white">
                        <X className="h-4 w-4" />
                    </button>
                </div>

                {isOwner && (
                    <form onSubmit={onAdd} className="mb-4 flex gap-2">
                        <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="nutzer@rsm.de"
                            disabled={adding}
                            className="flex-1 rounded-md border border-[#2d3136] bg-[#111827] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none disabled:opacity-50"
                        />
                        <button
                            type="submit"
                            disabled={!email.trim() || adding}
                            className="flex items-center gap-1.5 rounded-md bg-cyan-600 px-3 py-2 text-sm font-medium text-white hover:bg-cyan-500 disabled:opacity-50"
                        >
                            {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                            Hinzufügen
                        </button>
                    </form>
                )}
                {error && <div className="mb-3 rounded border border-red-500/40 bg-red-500/10 p-2 text-xs text-red-300">{error}</div>}

                <div className="max-h-64 overflow-y-auto rounded-md border border-[#2d3136] bg-[#0B1120]">
                    {loading ? (
                        <div className="flex items-center gap-2 p-4 text-sm text-slate-400">
                            <Loader2 className="h-4 w-4 animate-spin" /> Lade Mitglieder…
                        </div>
                    ) : members.length === 0 ? (
                        <div className="p-4 text-sm text-slate-500">
                            Noch keine Mitglieder — {isOwner ? "füge oben per E-Mail hinzu." : "nur der Owner kann welche hinzufügen."}
                        </div>
                    ) : (
                        <ul className="divide-y divide-[#2d3136]">
                            {members.map((m) => (
                                <li key={m.user_id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                                    <div className="min-w-0 flex-1">
                                        <div className="truncate text-white">{m.user_name || m.user_email}</div>
                                        {m.user_name && <div className="truncate text-xs text-slate-500">{m.user_email}</div>}
                                    </div>
                                    {(isOwner || m.user_id === currentUserId) && (
                                        <button
                                            onClick={() => onRemove(m.user_id)}
                                            className="rounded p-1.5 text-slate-400 hover:bg-red-900/50 hover:text-red-300"
                                            title={m.user_id === currentUserId ? "Ordner verlassen" : "Mitglied entfernen"}
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>
        </div>
    );
}
