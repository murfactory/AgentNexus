'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, ChevronDown } from 'lucide-react';
import type { PickerValue } from '@/features/swarm/lib/types-v3';

export interface PickerComboboxProps {
    /** Backend URL the combobox lazy-fetches on first focus. */
    url: string;
    /** Top-level array key in the JSON response (`customers`, `repos`, …). */
    responseKey: string;
    /** Field on each row to use as the human-readable label. */
    labelKey: string;
    /** Field on each row used as the stable identity. Defaults to `id`. */
    valueKey?: string;
    /** Currently selected value (or undefined for empty). */
    value: PickerValue | undefined;
    /** Fired with the picked row (object) or undefined when cleared. */
    onChange: (next: PickerValue | undefined) => void;
    placeholder?: string;
    /** DOM id propagated to the underlying button + combobox. */
    id?: string;
}

/**
 * Generic async-combobox for picker-typed input fields. Lazy-fetches the
 * candidate list on first focus, caches it per component instance, and runs
 * client-side substring filtering on the configured `labelKey`.
 *
 * Important controlled-input invariant: the internal `query` state lives
 * inside this component — typing into the search box does NOT call `onChange`
 * on the form-level. Only an explicit row-click fires onChange. This prevents
 * the form-level setField from being trampled while the user types.
 */
export function PickerCombobox({
    url,
    responseKey,
    labelKey,
    valueKey = 'id',
    value,
    onChange,
    placeholder = 'Suchen…',
    id,
}: PickerComboboxProps) {
    const [open, setOpen] = useState(false);
    const [items, setItems] = useState<PickerValue[] | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const containerRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    // Lazy-fetch candidates on first open; cache forever per instance.
    //
    // CRITICAL: do NOT include `loading` in the deps. Calling setLoading(true)
    // would re-run the effect, fire the cleanup with `cancelled=true`, and the
    // in-flight promise would never call setItems. Result: items stays null
    // forever, picker shows "Keine Treffer" permanently.
    useEffect(() => {
        if (!open || items !== null) return;

        let cancelled = false;
        setLoading(true);
        setError(null);

        fetch(url)
            .then(async (res) => {
                if (!res.ok) {
                    let bodyError: string | undefined;
                    try {
                        const body = await res.json();
                        bodyError = typeof body?.error === 'string' ? body.error : undefined;
                    } catch { /* ignore */ }
                    throw new Error(bodyError ? `${res.status} — ${bodyError}` : `HTTP ${res.status}`);
                }
                return res.json();
            })
            .then((data) => {
                if (cancelled) return;
                // Server-side soft-fail (200 + {error, items:[]}) — surface the
                // message so the user knows why the list is empty.
                if (typeof data?.error === 'string' && data.error.length > 0) {
                    setError(data.error);
                }
                const raw = data?.[responseKey];
                const rows: PickerValue[] = Array.isArray(raw)
                    ? raw.map((r: Record<string, unknown>) => normalize(r, valueKey, labelKey))
                    : [];
                setItems(rows);
            })
            .catch((err) => {
                if (cancelled) return;
                setError(err instanceof Error ? err.message : 'Failed to load options');
                setItems([]);
            })
            .finally(() => {
                if (cancelled) return;
                setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [open, items, url, responseKey, valueKey, labelKey]);

    // Auto-focus the search input once the dropdown opens.
    useEffect(() => {
        if (open) {
            // microtask so the input is mounted before focus()
            setTimeout(() => inputRef.current?.focus(), 0);
        } else {
            setQuery('');
        }
    }, [open]);

    // Click-outside to close.
    useEffect(() => {
        if (!open) return;
        const handler = (e: MouseEvent) => {
            if (
                containerRef.current &&
                !containerRef.current.contains(e.target as Node)
            ) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [open]);

    const filtered = useMemo(() => {
        const list = items ?? [];
        const q = query.trim().toLowerCase();
        if (!q) return list;
        return list.filter((row) => {
            const lbl = String(row[labelKey] ?? row.name ?? '').toLowerCase();
            return lbl.includes(q);
        });
    }, [items, query, labelKey]);

    const buttonClass =
        'w-full px-3 py-2 rounded-lg text-sm bg-[#0B1120] border border-[#2d3136] ' +
        'text-slate-100 placeholder-slate-500 ' +
        'focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/30 ' +
        'flex items-center gap-2 text-left';

    const displayLabel = value ? String(value[labelKey] ?? value.name ?? '') : '';

    return (
        <div ref={containerRef} className="relative">
            <button
                type="button"
                id={id}
                onClick={() => setOpen((o) => !o)}
                className={buttonClass}
                aria-haspopup="listbox"
                aria-expanded={open}
            >
                {value ? (
                    <>
                        <span className="flex-1 truncate text-slate-100">{displayLabel}</span>
                        <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                                e.stopPropagation();
                                onChange(undefined);
                            }}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.stopPropagation();
                                    e.preventDefault();
                                    onChange(undefined);
                                }
                            }}
                            className="text-slate-400 hover:text-slate-200 cursor-pointer"
                            title="Auswahl löschen"
                            aria-label="Auswahl löschen"
                        >
                            <X className="w-4 h-4" />
                        </span>
                    </>
                ) : (
                    <span className="flex-1 truncate text-slate-500">{placeholder}</span>
                )}
                <ChevronDown
                    className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
                />
            </button>

            {open && (
                <div
                    className="absolute z-30 mt-1 left-0 right-0 rounded-lg border border-[#2d3136] bg-[#1a1d21]
                        shadow-2xl shadow-black/40 max-h-72 overflow-hidden flex flex-col"
                >
                    <div className="p-2 border-b border-[#2d3136] bg-[#0B1120]">
                        <input
                            ref={inputRef}
                            type="text"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Filtern…"
                            className="w-full px-2 py-1.5 rounded text-sm bg-[#0B1120] border border-[#2d3136]
                                text-slate-100 placeholder-slate-500
                                focus:outline-none focus:border-cyan-500/50"
                        />
                    </div>

                    <div className="overflow-y-auto custom-scrollbar flex-1">
                        {loading && (
                            <div className="p-3 space-y-2">
                                {[0, 1, 2].map((i) => (
                                    <div
                                        key={i}
                                        className="h-6 bg-white/5 rounded animate-pulse"
                                    />
                                ))}
                            </div>
                        )}

                        {!loading && error && (
                            <div className="p-3 text-xs text-red-400">
                                Liste konnte nicht geladen werden: {error}
                            </div>
                        )}

                        {!loading && !error && filtered.length === 0 && (
                            <div className="p-3 text-xs text-slate-500 italic">
                                {items && items.length === 0 ? 'Keine Einträge verfügbar.' : 'Keine Treffer.'}
                            </div>
                        )}

                        {!loading && !error && filtered.length > 0 && (
                            <ul role="listbox" className="py-1">
                                {filtered.map((row) => {
                                    const rowId = String(row[valueKey] ?? row.id ?? '');
                                    const rowLabel = String(row[labelKey] ?? row.name ?? '');
                                    const selected = !!value && String(value[valueKey] ?? value.id) === rowId;
                                    return (
                                        <li key={rowId}>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    onChange(row);
                                                    setOpen(false);
                                                }}
                                                className={`w-full text-left px-3 py-1.5 text-sm
                                                    text-slate-200 hover:bg-cyan-500/10 hover:text-cyan-100
                                                    ${selected ? 'bg-cyan-500/15 text-cyan-100' : ''}`}
                                                role="option"
                                                aria-selected={selected}
                                            >
                                                {rowLabel}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

/**
 * Coerce an API row into a PickerValue. Guarantees `id` + `name` exist by
 * back-filling from the configured value/label keys when a row uses
 * domain-specific names (e.g. repos use `fullName` instead of `name`).
 */
function normalize(
    row: Record<string, unknown>,
    valueKey: string,
    labelKey: string,
): PickerValue {
    const id = row[valueKey] ?? row.id ?? row.fullName ?? '';
    const name = row[labelKey] ?? row.name ?? row.fullName ?? '';
    return {
        ...row,
        id: String(id),
        name: String(name),
    };
}
