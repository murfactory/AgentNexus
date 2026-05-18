'use client';
import { useTranslations } from 'next-intl';
import type { Modification } from '../lib/types';
import type { CreateModificationBody, UpdateModificationBody } from '../lib/api-client';
import { ModificationRow } from './modification-row';

interface ModificationsTableProps {
    modifications: Modification[];
    disabled?: boolean;
    onAdd: (input: CreateModificationBody) => void;
    onPatch: (modId: number, patch: UpdateModificationBody) => void;
    onDelete: (modId: number) => void;
}

export function ModificationsTable({
    modifications,
    disabled,
    onAdd,
    onPatch,
    onDelete,
}: ModificationsTableProps) {
    const t = useTranslations('Projektscoping.technical');

    function handleAdd() {
        onAdd({ name: t('defaultName'), type: 'modification', days: 0 });
    }

    return (
        <div className="rounded border border-[#2d3136] bg-[#1a1d21]">
            <table className="w-full table-auto">
                <thead>
                    <tr className="border-b border-[#2d3136] text-xs uppercase text-zinc-500">
                        <th className="px-3 py-2 text-left font-medium">{t('table.name')}</th>
                        <th className="px-3 py-2 text-left font-medium">{t('table.type')}</th>
                        <th className="px-3 py-2 text-right font-medium">{t('table.days')}</th>
                        <th className="px-3 py-2 text-left font-medium">{t('table.description')}</th>
                        <th className="px-3 py-2 text-center font-medium">{t('table.actions')}</th>
                    </tr>
                </thead>
                <tbody className="px-3">
                    {modifications.length === 0 ? (
                        <tr>
                            <td colSpan={5} className="px-3 py-4 text-center text-sm text-zinc-500">
                                {t('empty')}
                            </td>
                        </tr>
                    ) : (
                        modifications.map(mod => (
                            <ModificationRow
                                key={mod.id}
                                modification={mod}
                                disabled={disabled}
                                onPatch={onPatch}
                                onDelete={onDelete}
                            />
                        ))
                    )}
                </tbody>
                <tfoot>
                    <tr className="border-t border-[#2d3136]">
                        <td colSpan={5} className="px-3 py-2">
                            <button
                                onClick={handleAdd}
                                disabled={disabled}
                                className="text-sm text-emerald-400 hover:text-emerald-300 disabled:opacity-50"
                            >
                                {t('addRow')}
                            </button>
                        </td>
                    </tr>
                </tfoot>
            </table>
        </div>
    );
}
