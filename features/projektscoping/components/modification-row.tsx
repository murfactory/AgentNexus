'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Modification, ModificationType } from '../lib/types';
import type { UpdateModificationBody } from '../lib/api-client';

const DEBOUNCE_MS = 500;

const MOD_TYPES: ModificationType[] = ['modification', 'integration', 'customization', 'configuration'];

interface ModificationRowProps {
    modification: Modification;
    disabled?: boolean;
    onPatch: (modId: number, patch: UpdateModificationBody) => void;
    onDelete: (modId: number) => void;
}

export function ModificationRow({ modification, disabled, onPatch, onDelete }: ModificationRowProps) {
    const t = useTranslations('Projektscoping.technical');

    // Local state for each debounced field
    const [name, setName] = useState(modification.name);
    const [type, setType] = useState<ModificationType>(modification.type);
    const [daysStr, setDaysStr] = useState(String(modification.days));
    const [description, setDescription] = useState(modification.description ?? '');

    // Stale-sync: reset locals when parent updates (e.g. after server rollback)
    useEffect(() => { setName(modification.name); }, [modification.name]);
    useEffect(() => { setType(modification.type); }, [modification.type]);
    useEffect(() => { setDaysStr(String(modification.days)); }, [modification.days]);
    useEffect(() => { setDescription(modification.description ?? ''); }, [modification.description]);

    // Debounce name
    useEffect(() => {
        const trimmed = name.trim();
        if (trimmed === modification.name) return;
        const timer = setTimeout(() => onPatch(modification.id, { name: trimmed }), DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [name, modification.id, modification.name, onPatch]);

    // Debounce days
    useEffect(() => {
        const parsed = parseFloat(daysStr);
        if (isNaN(parsed) || parsed === modification.days) return;
        const timer = setTimeout(() => onPatch(modification.id, { days: parsed }), DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [daysStr, modification.id, modification.days, onPatch]);

    // Debounce description
    useEffect(() => {
        const trimmed = description.trim();
        const current = modification.description ?? '';
        if (trimmed === current) return;
        const timer = setTimeout(() => onPatch(modification.id, { description: trimmed || null }), DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [description, modification.id, modification.description, onPatch]);

    function handleTypeChange(e: React.ChangeEvent<HTMLSelectElement>) {
        const val = e.target.value as ModificationType;
        setType(val);
        onPatch(modification.id, { type: val });
    }

    function handleDelete() {
        if (!confirm(t('deleteConfirm'))) return;
        onDelete(modification.id);
    }

    return (
        <tr className="border-b border-[#2d3136] text-sm last:border-0">
            {/* Name */}
            <td className="py-1.5 pl-3 pr-2">
                <input
                    type="text"
                    value={name}
                    disabled={disabled}
                    onChange={e => setName(e.target.value)}
                    maxLength={200}
                    className="w-full min-w-0 rounded bg-[#2d3136] px-1.5 py-0.5 text-sm text-zinc-100 disabled:opacity-50"
                />
            </td>

            {/* Type */}
            <td className="py-1.5 pr-2">
                <select
                    value={type}
                    disabled={disabled}
                    onChange={handleTypeChange}
                    className="rounded bg-[#2d3136] px-1.5 py-0.5 text-sm text-zinc-100 disabled:opacity-50"
                >
                    {MOD_TYPES.map(mt => (
                        <option key={mt} value={mt}>
                            {t(`type.${mt}`)}
                        </option>
                    ))}
                </select>
            </td>

            {/* Days */}
            <td className="py-1.5 pr-2">
                <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={daysStr}
                    disabled={disabled}
                    onChange={e => setDaysStr(e.target.value)}
                    data-mod-days
                    className="w-16 rounded bg-[#2d3136] px-1.5 py-0.5 text-right text-sm text-zinc-100 disabled:opacity-50"
                />
            </td>

            {/* Description */}
            <td className="py-1.5 pr-2">
                <input
                    type="text"
                    value={description}
                    disabled={disabled}
                    onChange={e => setDescription(e.target.value)}
                    maxLength={1000}
                    className="w-full min-w-0 rounded bg-[#2d3136] px-1.5 py-0.5 text-sm text-zinc-100 disabled:opacity-50"
                />
            </td>

            {/* Delete */}
            <td className="py-1.5 pr-3 text-center">
                <button
                    onClick={handleDelete}
                    disabled={disabled}
                    title={t('delete')}
                    className="rounded p-1 text-zinc-500 hover:text-red-400 disabled:opacity-50"
                >
                    ⋯
                </button>
            </td>
        </tr>
    );
}
