'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

const DEBOUNCE_MS = 500;

export function SectionAdjustmentInput({
    sectionId,
    initialValue,
    disabled,
    onCommit,
}: {
    sectionId: number;
    initialValue: number;
    disabled?: boolean;
    onCommit: (sectionId: number, value: number) => void;
}) {
    const t = useTranslations('Projektscoping.budget');
    const [value, setValue] = useState(initialValue.toString());

    // Sync local input back to initialValue when parent resets state (e.g. on failed PATCH → load()).
    // Without this, a server rollback leaves the stale typed value visible to the user.
    useEffect(() => {
        setValue(initialValue.toString());
    }, [initialValue]);

    // Debounced commit
    useEffect(() => {
        const parsed = parseFloat(value);
        if (isNaN(parsed) || parsed === initialValue) return;
        const timer = setTimeout(() => onCommit(sectionId, parsed), DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [value, sectionId, initialValue, onCommit]);

    return (
        <label className="inline-flex items-center gap-1 text-xs text-zinc-400" title={t('adjustmentLabel')}>
            {t('adjustment')}:
            <input
                type="number"
                step="0.5"
                value={value}
                disabled={disabled}
                onChange={e => setValue(e.target.value)}
                onClick={e => e.stopPropagation()}
                className="w-12 rounded bg-[#2d3136] px-1.5 py-0.5 text-right text-zinc-100 disabled:opacity-50"
            />
        </label>
    );
}
