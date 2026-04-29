'use client';

import React from 'react';
import type { InputField, InputSchema, InputValues } from '@/features/swarm/lib/types-v3';

export interface InputFormProps {
    schema: InputSchema;
    values: InputValues;
    onChange: (next: InputValues) => void;
}

/**
 * Generic schema-driven form renderer used by the team-library detail-drawer.
 * Fully controlled: holds no internal state.
 *
 * Field types in M2b-1:
 *   - text          → single-line <input type="text">
 *   - long_string   → multi-line <textarea>
 *   - date          → native <input type="date"> (YYYY-MM-DD)
 *   - enum          → <select> with options
 *
 * Picker types (customer/repo/project/...) land in M2b-2.
 */
export function InputForm({ schema, values, onChange }: InputFormProps) {
    const setField = (key: string, value: string) => {
        onChange({ ...values, [key]: value });
    };

    return (
        <div className="space-y-4">
            {schema.map((field) => (
                <FieldRenderer
                    key={field.key}
                    field={field}
                    value={values[field.key] ?? ''}
                    onChange={(v) => setField(field.key, v)}
                />
            ))}
        </div>
    );
}

interface FieldRendererProps {
    field: InputField;
    value: string;
    onChange: (next: string) => void;
}

function FieldRenderer({ field, value, onChange }: FieldRendererProps) {
    const labelEl = (
        <label
            htmlFor={`input-form-${field.key}`}
            className="block text-xs font-bold uppercase tracking-widest text-slate-400 mb-1.5"
        >
            {field.required && (
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-red-400 mr-1.5 align-middle" />
            )}
            {field.label}
        </label>
    );

    const descEl = field.description ? (
        <p className="text-[11px] text-slate-500 mt-1">{field.description}</p>
    ) : null;

    const baseInputClass =
        'w-full px-3 py-2 rounded-lg text-sm bg-[#0B1120] border border-[#2d3136] ' +
        'text-slate-100 placeholder-slate-500 ' +
        'focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/30';

    if (field.type === 'long_string') {
        return (
            <div>
                {labelEl}
                <textarea
                    id={`input-form-${field.key}`}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    rows={3}
                    placeholder={field.placeholder}
                    className={`${baseInputClass} resize-none`}
                />
                {descEl}
            </div>
        );
    }

    if (field.type === 'date') {
        return (
            <div>
                {labelEl}
                <input
                    id={`input-form-${field.key}`}
                    type="date"
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    className={baseInputClass}
                />
                {descEl}
            </div>
        );
    }

    if (field.type === 'enum') {
        // Initialize from `default` once if value is empty.
        // (Parent owns state; we just emit the default on first render.)
        const effectiveValue = value || field.default || '';
        return (
            <div>
                {labelEl}
                <select
                    id={`input-form-${field.key}`}
                    value={effectiveValue}
                    onChange={(e) => onChange(e.target.value)}
                    className={baseInputClass}
                >
                    {!field.default && (
                        <option value="" disabled>
                            Bitte wählen…
                        </option>
                    )}
                    {field.options.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                            {opt.label}
                        </option>
                    ))}
                </select>
                {descEl}
            </div>
        );
    }

    // text (default)
    return (
        <div>
            {labelEl}
            <input
                id={`input-form-${field.key}`}
                type="text"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder={field.placeholder}
                className={baseInputClass}
            />
            {descEl}
        </div>
    );
}

/**
 * Returns true when every required field has a non-empty value.
 * - For text/long_string: trims whitespace.
 * - For date/enum: any non-empty value passes.
 *
 * For enum-with-default, an empty stored value is still considered valid because
 * the renderer falls back to `field.default` at submit-time (parent reads from
 * `values` directly — see drawer integration).
 */
export function isInputFormValid(schema: InputSchema, values: InputValues): boolean {
    for (const field of schema) {
        if (!field.required) continue;
        const raw = values[field.key];
        if (field.type === 'enum') {
            const effective = raw || field.default || '';
            if (!effective) return false;
            continue;
        }
        if (typeof raw !== 'string' || raw.trim().length === 0) return false;
    }
    return true;
}
