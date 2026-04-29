'use client';

import React from 'react';
import { CRON_DAILY_8, CRON_WEEKLY_MON_8, validateCron } from '@/features/swarm/lib/cron';

export type RunMode = 'once' | 'daily' | 'weekly' | 'custom';

export interface RunModeSelectorProps {
    value: RunMode;
    /** Called with the new mode + the resolved cron expression (undefined for `once`). */
    onChange: (mode: RunMode, cron?: string) => void;
    /** Custom-cron input value (controlled by parent). */
    customCron: string;
    onCustomCronChange: (cron: string) => void;
}

const MODES: { mode: RunMode; label: string; description: string }[] = [
    { mode: 'once', label: 'Einmalig', description: 'Sofort starten' },
    { mode: 'daily', label: 'Täglich 8 Uhr', description: 'Jeden Tag um 08:00 UTC' },
    { mode: 'weekly', label: 'Wöchentlich Mo 8 Uhr', description: 'Jeden Montag um 08:00 UTC' },
    { mode: 'custom', label: 'Eigener Cron', description: 'Power-User: cron expression' },
];

/** Maps the chosen preset to a cron string (or undefined for `once`). */
export function resolveCronForMode(mode: RunMode, customCron: string): string | undefined {
    switch (mode) {
        case 'once': return undefined;
        case 'daily': return CRON_DAILY_8;
        case 'weekly': return CRON_WEEKLY_MON_8;
        case 'custom': return customCron;
    }
}

export function RunModeSelector({
    value,
    onChange,
    customCron,
    onCustomCronChange,
}: RunModeSelectorProps) {
    const customCheck = value === 'custom' ? validateCron(customCron) : { ok: true as const };

    return (
        <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-widest text-slate-400">
                Ausführungsmodus
            </div>
            <div className="grid grid-cols-2 gap-1.5">
                {MODES.map(({ mode, label, description }) => {
                    const active = value === mode;
                    return (
                        <button
                            key={mode}
                            type="button"
                            onClick={() => {
                                const cron = resolveCronForMode(mode, customCron);
                                onChange(mode, cron);
                            }}
                            className={`text-left px-3 py-2 rounded-lg text-xs border transition-colors ${
                                active
                                    ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-100'
                                    : 'bg-[#0B1120] border-[#2d3136] text-slate-300 hover:border-[#3d4146]'
                            }`}
                        >
                            <div className="font-semibold">{label}</div>
                            <div className="text-[10px] text-slate-500 mt-0.5">{description}</div>
                        </button>
                    );
                })}
            </div>

            {value === 'custom' && (
                <div className="space-y-1">
                    <input
                        type="text"
                        value={customCron}
                        onChange={(e) => onCustomCronChange(e.target.value)}
                        placeholder="0 8 * * MON"
                        spellCheck={false}
                        className="w-full px-3 py-2 rounded-lg text-sm font-mono bg-[#0B1120] border border-[#2d3136]
                            text-slate-100 placeholder-slate-500
                            focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/30"
                    />
                    {!customCheck.ok && customCron.trim().length > 0 && (
                        <div className="text-[11px] text-red-400">
                            {customCheck.error}
                        </div>
                    )}
                    {customCheck.ok && customCron.trim().length > 0 && (
                        <div className="text-[11px] text-emerald-400">
                            Cron-Ausdruck gültig
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
