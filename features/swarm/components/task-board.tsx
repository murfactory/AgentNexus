'use client';

import React, { useState } from 'react';
import type { SwarmTask, SwarmAgent } from '@/features/swarm/lib/types';
import { X, ListTodo } from 'lucide-react';

interface TaskBoardProps {
    tasks: SwarmTask[];
    agents: SwarmAgent[];
}

const COLUMNS = [
    { id: 'todo', label: 'Todo', color: 'slate' },
    { id: 'in_progress', label: 'In Progress', color: 'cyan' },
    { id: 'in_review', label: 'In Review', color: 'purple' },
    { id: 'complete', label: 'Done', color: 'emerald' },
] as const;

const COL_STYLES: Record<string, { header: string; card: string }> = {
    slate: { header: 'text-slate-400 border-slate-700/30', card: 'border-slate-700/20 bg-slate-900/30' },
    cyan: { header: 'text-cyan-400 border-cyan-700/30', card: 'border-cyan-700/20 bg-cyan-900/10' },
    purple: { header: 'text-purple-400 border-purple-700/30', card: 'border-purple-700/20 bg-purple-900/10' },
    emerald: { header: 'text-emerald-400 border-emerald-700/30', card: 'border-emerald-700/20 bg-emerald-900/10' },
};

export function TaskBoard({ tasks, agents }: TaskBoardProps) {
    const [open, setOpen] = useState(false);

    const agentMap = new Map(agents.map(a => [a.id, a]));

    if (!open) {
        return (
            <button
                onClick={() => setOpen(true)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs
                    bg-slate-800/50 hover:bg-slate-700/50 text-slate-400 hover:text-slate-200
                    border border-white/5 transition-colors"
            >
                <ListTodo className="w-3.5 h-3.5" />
                Tasks ({tasks.length})
            </button>
        );
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-8 bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-5xl bg-[#0D1526] border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-white/5">
                    <h2 className="text-sm font-bold text-slate-200 flex items-center gap-2">
                        <ListTodo className="w-4 h-4 text-cyan-400" />
                        Swarm Task Board
                        <span className="text-slate-500 font-normal">({tasks.length} tasks)</span>
                    </h2>
                    <button
                        onClick={() => setOpen(false)}
                        className="p-1.5 rounded-lg hover:bg-white/5 text-slate-400 hover:text-white transition-colors"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Board */}
                <div className="grid grid-cols-4 gap-4 p-6 max-h-[60vh] overflow-y-auto">
                    {COLUMNS.map(col => {
                        const colTasks = tasks.filter(t => t.status === col.id);
                        const style = COL_STYLES[col.color];

                        return (
                            <div key={col.id}>
                                <div className={`text-[10px] font-bold uppercase tracking-widest mb-3 pb-2 border-b ${style.header}`}>
                                    {col.label}
                                    <span className="ml-2 opacity-60">{colTasks.length}</span>
                                </div>
                                <div className="space-y-2">
                                    {colTasks.map(task => {
                                        const agent = task.agent_id ? agentMap.get(task.agent_id) : null;
                                        return (
                                            <div key={task.id} className={`rounded-lg border p-3 ${style.card}`}>
                                                <p className="text-xs text-slate-300 font-medium mb-1 line-clamp-2">
                                                    {task.title}
                                                </p>
                                                <div className="flex items-center justify-between">
                                                    {agent && (
                                                        <span className="text-[10px] text-slate-500">
                                                            {agent.agent_name}
                                                        </span>
                                                    )}
                                                    {task.file_ownership.length > 0 && (
                                                        <span className="text-[10px] text-slate-600">
                                                            {task.file_ownership.length} files
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                    {colTasks.length === 0 && (
                                        <p className="text-[10px] text-slate-700 italic py-4 text-center">Leer</p>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
