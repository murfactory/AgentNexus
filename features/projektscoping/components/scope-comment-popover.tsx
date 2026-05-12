'use client';
import { useEffect, useRef, useState } from 'react';
import { MessageSquare, MessageSquareText } from 'lucide-react';
import { useTranslations } from 'next-intl';

export function ScopeCommentPopover({
    value,
    onSave,
}: {
    value: string | null;
    onSave: (v: string | null) => void;
}) {
    const t = useTranslations('Projektscoping.detail');
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState(value ?? '');
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const filled = value !== null && value !== '';

    useEffect(() => {
        setDraft(value ?? '');
    }, [value]);

    useEffect(() => {
        if (!open) return;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => {
            const next = draft.trim() ? draft : null;
            if (next !== value) onSave(next);
        }, 500);
        return () => {
            if (timer.current) clearTimeout(timer.current);
        };
    }, [draft, open, value, onSave]);

    return (
        <div className="relative">
            <button
                onClick={() => setOpen(o => !o)}
                className={`p-1 ${filled ? 'text-emerald-400' : 'text-zinc-500'}`}
            >
                {filled ? <MessageSquareText size={16} /> : <MessageSquare size={16} />}
            </button>
            {open && (
                <div className="absolute right-0 top-7 z-10 w-72 rounded border border-[#2d3136] bg-[#1a1d21] p-3 shadow">
                    <textarea
                        autoFocus
                        rows={4}
                        value={draft}
                        onChange={e => setDraft(e.target.value)}
                        placeholder={t('commentPlaceholder')}
                        onBlur={() => setTimeout(() => setOpen(false), 100)}
                        className="w-full rounded border border-[#2d3136] bg-[#0B1120] p-2 text-sm text-white"
                    />
                </div>
            )}
        </div>
    );
}
