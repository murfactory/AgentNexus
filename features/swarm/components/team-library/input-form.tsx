'use client';

import React from 'react';
import type {
    InputField,
    InputSchema,
    InputValues,
    PickerValue,
} from '@/features/swarm/lib/types-v3';
import { PickerCombobox } from './picker-combobox';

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
 * Picker types in M2b-2 (value stored as PickerValue object, not string):
 *   - customer_picker       → /api/swarm/inputs/customers
 *   - github_repo_picker    → /api/swarm/inputs/github-repos
 *   - project_picker        → /api/swarm/inputs/projects
 *   - knowledge_hub_picker  → /api/swarm/inputs/knowledge-hubs
 */
export function InputForm({ schema, values, onChange }: InputFormProps) {
    /**
     * Generic setter — the picker variants pass full PickerValue objects,
     * scalar fields pass plain strings. We never spread the value itself,
     * we only spread the values record.
     */
    const setField = (key: string, value: string | PickerValue | undefined) => {
        onChange({ ...values, [key]: value });
    };

    return (
        <div className="space-y-4">
            {schema.map((field) => (
                <FieldRenderer
                    key={field.key}
                    field={field}
                    value={values[field.key]}
                    onChange={(v) => setField(field.key, v)}
                />
            ))}
        </div>
    );
}

interface FieldRendererProps {
    field: InputField;
    value: string | PickerValue | undefined;
    onChange: (next: string | PickerValue | undefined) => void;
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

    // Picker-typed fields: value is a PickerValue object.
    if (
        field.type === 'customer_picker' ||
        field.type === 'github_repo_picker' ||
        field.type === 'project_picker' ||
        field.type === 'knowledge_hub_picker'
    ) {
        const pickerValue =
            value && typeof value === 'object' ? (value as PickerValue) : undefined;

        const pickerProps = pickerConfig(field.type);

        return (
            <div>
                {labelEl}
                <PickerCombobox
                    id={`input-form-${field.key}`}
                    url={pickerProps.url}
                    responseKey={pickerProps.responseKey}
                    labelKey={pickerProps.labelKey}
                    valueKey={pickerProps.valueKey}
                    value={pickerValue}
                    onChange={(v) => onChange(v)}
                    placeholder={field.placeholder ?? pickerProps.placeholder}
                />
                {descEl}
            </div>
        );
    }

    // For scalar fields, ignore object-shaped legacy values defensively.
    const stringValue = typeof value === 'string' ? value : '';

    if (field.type === 'long_string') {
        return (
            <div>
                {labelEl}
                <textarea
                    id={`input-form-${field.key}`}
                    value={stringValue}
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
                    value={stringValue}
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
        const effectiveValue = stringValue || field.default || '';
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
                value={stringValue}
                onChange={(e) => onChange(e.target.value)}
                placeholder={field.placeholder}
                className={baseInputClass}
            />
            {descEl}
        </div>
    );
}

/** Mapping picker-type → bypass-route URL + response shape. */
function pickerConfig(type: string): {
    url: string;
    responseKey: string;
    labelKey: string;
    valueKey: string;
    placeholder: string;
} {
    switch (type) {
        case 'customer_picker':
            return {
                url: '/api/swarm/inputs/customers',
                responseKey: 'customers',
                labelKey: 'name',
                valueKey: 'id',
                placeholder: 'Kunde wählen…',
            };
        case 'github_repo_picker':
            return {
                url: '/api/swarm/inputs/github-repos',
                responseKey: 'repos',
                labelKey: 'fullName',
                valueKey: 'fullName',
                placeholder: 'GitHub-Repo wählen…',
            };
        case 'project_picker':
            return {
                url: '/api/swarm/inputs/projects',
                responseKey: 'projects',
                labelKey: 'name',
                valueKey: 'id',
                placeholder: 'Projekt wählen…',
            };
        case 'knowledge_hub_picker':
            return {
                url: '/api/swarm/inputs/knowledge-hubs',
                responseKey: 'hubs',
                labelKey: 'name',
                valueKey: 'id',
                placeholder: 'Knowledge-Hub wählen…',
            };
        default:
            return {
                url: '',
                responseKey: '',
                labelKey: 'name',
                valueKey: 'id',
                placeholder: 'Wählen…',
            };
    }
}

/**
 * Returns true when every required field has a non-empty value.
 * - For text/long_string: trims whitespace.
 * - For date/enum: any non-empty value passes.
 * - For picker fields: a PickerValue with non-empty `id`.
 *
 * For enum-with-default, an empty stored value is still considered valid because
 * the renderer falls back to `field.default` at submit-time (parent reads from
 * `values` directly — see drawer integration).
 */
export function isInputFormValid(schema: InputSchema, values: InputValues): boolean {
    for (const field of schema) {
        if (!field.required) continue;
        const raw = values[field.key];

        if (
            field.type === 'customer_picker' ||
            field.type === 'github_repo_picker' ||
            field.type === 'project_picker' ||
            field.type === 'knowledge_hub_picker'
        ) {
            const pv = raw && typeof raw === 'object' ? (raw as PickerValue) : undefined;
            if (!pv?.id) return false;
            continue;
        }

        if (field.type === 'enum') {
            const effective =
                (typeof raw === 'string' ? raw : '') || field.default || '';
            if (!effective) return false;
            continue;
        }

        if (typeof raw !== 'string' || raw.trim().length === 0) return false;
    }
    return true;
}
