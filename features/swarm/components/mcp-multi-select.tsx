'use client';

// =============================================
// McpMultiSelect — generic pill-style combobox
// =============================================
// Shared by role-editor (mcp_connection_ids) and skill-editor
// (additional_mcp_ids). Loads enabled MCP-connections from
// /api/swarm/mcp-connections and lets the caller toggle ids.
// =============================================

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Plug, ExternalLink } from 'lucide-react';
import type { McpConnection } from '@/features/swarm/lib/types-v3';

interface McpMultiSelectProps {
    value: string[];
    onChange: (next: string[]) => void;
    disabled?: boolean;
}

export function McpMultiSelect({ value, onChange, disabled = false }: McpMultiSelectProps) {
    const [connections, setConnections] = useState<McpConnection[] | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await fetch('/api/swarm/mcp-connections');
                if (!res.ok) {
                    if (!cancelled) setError(`Konnte MCP-Connections nicht laden (${res.status}).`);
                    return;
                }
                const data = await res.json();
                if (cancelled) return;
                const enabled = (data.connections as McpConnection[]).filter((c) => c.is_enabled);
                setConnections(enabled);
            } catch (err: any) {
                if (!cancelled) setError(err?.message ?? 'Netzwerkfehler.');
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    const toggle = (id: string) => {
        if (disabled) return;
        if (value.includes(id)) onChange(value.filter((v) => v !== id));
        else onChange([...value, id]);
    };

    if (loading) {
        return (
            <div className="flex flex-wrap gap-2">
                {[0, 1, 2].map((i) => (
                    <div
                        key={i}
                        className="h-8 w-32 rounded-full bg-[#151921] border border-white/5 animate-pulse"
                    />
                ))}
            </div>
        );
    }

    if (error) {
        return (
            <div className="text-xs text-red-400 bg-red-500/5 border border-red-500/20 rounded-lg px-3 py-2 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5" />
                {error}
            </div>
        );
    }

    if (!connections || connections.length === 0) {
        return (
            <div className="text-xs text-slate-400 bg-[#151921] border border-white/5 rounded-lg px-4 py-3 flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                    <Plug className="w-3.5 h-3.5 text-slate-500" />
                    Keine MCP-Connections konfiguriert.
                </span>
                <Link
                    href="/admin/mcp-servers"
                    className="text-cyan-400 hover:text-cyan-300 transition-colors flex items-center gap-1 text-[11px]"
                >
                    Anlegen
                    <ExternalLink className="w-3 h-3" />
                </Link>
            </div>
        );
    }

    return (
        <div className="flex flex-wrap gap-2">
            {connections.map((c) => {
                const selected = value.includes(c.id);
                return (
                    <button
                        key={c.id}
                        type="button"
                        onClick={() => toggle(c.id)}
                        disabled={disabled}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all
                            ${selected
                                ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200'
                                : 'bg-[#151921] border-white/5 text-slate-400 hover:border-white/15 hover:text-slate-300'
                            }
                            disabled:cursor-not-allowed disabled:opacity-50`}
                        title={c.description ?? c.name}
                    >
                        {c.icon_emoji ? (
                            <span className="text-sm leading-none">{c.icon_emoji}</span>
                        ) : (
                            <Plug className="w-3 h-3" />
                        )}
                        <span>{c.name}</span>
                        {c.is_system && (
                            <span className="text-[9px] uppercase tracking-wider text-slate-500 ml-1">
                                Sys
                            </span>
                        )}
                    </button>
                );
            })}
        </div>
    );
}
