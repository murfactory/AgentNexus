'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ProjectListItem, ProjectStatus } from '../lib/types';

const STATUSES: ProjectStatus[] = ['draft', 'in_review', 'won', 'lost', 'archived'];

export function ProjectHeader({
    project,
    onPatch,
}: {
    project: ProjectListItem;
    onPatch: (p: { name?: string; status?: ProjectStatus }) => Promise<void>;
}) {
    const t = useTranslations('Projektscoping.list.status');
    const [editing, setEditing] = useState(false);
    const [name, setName] = useState(project.name);

    return (
        <div className="flex flex-wrap items-center gap-3">
            {editing ? (
                <input
                    autoFocus
                    value={name}
                    onChange={e => setName(e.target.value)}
                    onBlur={async () => {
                        setEditing(false);
                        if (name !== project.name && name.trim()) {
                            await onPatch({ name: name.trim() });
                        } else {
                            setName(project.name);
                        }
                    }}
                    onKeyDown={e => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                        if (e.key === 'Escape') {
                            setName(project.name);
                            setEditing(false);
                        }
                    }}
                    className="text-2xl font-medium text-white bg-transparent border-b border-zinc-600 outline-none"
                    maxLength={200}
                />
            ) : (
                <h1
                    onClick={() => setEditing(true)}
                    className="text-2xl font-medium text-white cursor-text"
                >
                    {project.name}
                </h1>
            )}
            <select
                value={project.status}
                onChange={e => void onPatch({ status: e.target.value as ProjectStatus })}
                className="rounded bg-zinc-800 px-2 py-1 text-sm text-white"
            >
                {STATUSES.map(s => (
                    <option key={s} value={s}>
                        {t(s)}
                    </option>
                ))}
            </select>
            <span className="rounded bg-zinc-800 px-2 py-1 text-xs text-zinc-300">
                {project.region}
            </span>
        </div>
    );
}
