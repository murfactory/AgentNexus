'use client';

import React, { useState } from 'react';
import type { EffortLevel } from '@/features/swarm/lib/types-v2';
import { Rocket, Loader2, Save } from 'lucide-react';

// ---------------------
// Props
// ---------------------

interface FlowBottomBarProps {
    name: string;
    mission: string;
    effortLevel: EffortLevel;
    maxSpawnableAgents: number;
    maxIterations: number;
    modelId: string;
    gitRepoPath: string;
    onUpdate: (field: string, value: unknown) => void;
    onLaunch: () => void;
    onSaveTemplate?: () => void;
    isSavingTemplate?: boolean;
    isLaunching: boolean;
    nodeCount: number;
}

// ---------------------
// Constants
// ---------------------

const EFFORT_LEVELS: { value: EffortLevel; label: string }[] = [
    { value: 'quick', label: 'Quick' },
    { value: 'standard', label: 'Standard' },
    { value: 'thorough', label: 'Thorough' },
    { value: 'max', label: 'Max' },
];

const MODEL_OPTIONS = [
    { value: 'azure-openai', label: 'Azure OpenAI (Foundry)' },
    { value: 'gpt-4o', label: 'GPT-4o' },
    { value: 'gpt-5.2-preview', label: 'GPT-5.2 Preview' },
    { value: 'claude-sonnet-4.5', label: 'Claude Sonnet 4.5' },
    { value: 'claude-opus-4.5', label: 'Claude Opus 4.5' },
    { value: 'glm-5', label: 'GLM-5' },
    { value: 'glm-5-turbo', label: 'GLM-5-Turbo' },
    { value: 'glm-4.7', label: 'GLM-4.7' },
    { value: 'glm-4.5-air', label: 'GLM-4.5-air' },
];

// ---------------------
// Mission Expand Modal
// ---------------------

function MissionModal({
    mission,
    onUpdate,
    onClose,
}: {
    mission: string;
    onUpdate: (value: string) => void;
    onClose: () => void;
}) {
    const [value, setValue] = useState(mission);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-lg bg-[#0D1526] border border-white/10 rounded-xl shadow-2xl p-5">
                <h3 className="text-sm font-semibold text-slate-200 mb-3">Edit Mission</h3>
                <textarea
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    rows={8}
                    maxLength={10000}
                    className="w-full bg-[#1a1d21] border border-[#2d3136] rounded-lg px-3 py-2.5 text-sm text-slate-200
                        placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 transition-colors resize-none"
                    placeholder="Describe what the swarm should achieve..."
                />
                <div className="flex justify-end gap-2 mt-3">
                    <button
                        onClick={onClose}
                        className="px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={() => {
                            onUpdate(value);
                            onClose();
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-cyan-600 hover:bg-cyan-500 text-white transition-colors"
                    >
                        Save
                    </button>
                </div>
            </div>
        </div>
    );
}

// ---------------------
// FlowBottomBar Component
// ---------------------

export function FlowBottomBar({
    name,
    mission,
    effortLevel,
    maxSpawnableAgents,
    maxIterations,
    modelId,
    gitRepoPath,
    onUpdate,
    onLaunch,
    onSaveTemplate,
    isSavingTemplate = false,
    isLaunching,
    nodeCount,
}: FlowBottomBarProps) {
    const [missionModalOpen, setMissionModalOpen] = useState(false);

    const canLaunch = name.trim().length > 0 && mission.trim().length > 0 && nodeCount > 0;
    const canSaveTemplate = name.trim().length > 0 && nodeCount > 0;

    return (
        <>
            {/* Mission expand modal */}
            {missionModalOpen && (
                <MissionModal
                    mission={mission}
                    onUpdate={(v) => onUpdate('mission', v)}
                    onClose={() => setMissionModalOpen(false)}
                />
            )}

            {/* Bottom bar */}
            <div className="h-14 flex-shrink-0 bg-slate-950/50 backdrop-blur-xl border-t border-white/5
                flex items-center gap-3 px-4">

                {/* ========================= */}
                {/* Left group: Name + Mission */}
                {/* ========================= */}
                <div className="flex items-center gap-2 min-w-0 flex-1">
                    <input
                        type="text"
                        value={name}
                        onChange={(e) => onUpdate('name', e.target.value)}
                        placeholder="Swarm name"
                        className="w-36 shrink-0 bg-[#1a1d21] border border-[#2d3136] rounded-md px-2 py-1
                            text-xs text-slate-200 placeholder:text-slate-600
                            focus:outline-none focus:border-cyan-500/50 transition-colors"
                    />
                    <button
                        onClick={() => setMissionModalOpen(true)}
                        className={`flex-1 min-w-0 rounded-md px-3 py-1.5
                            text-xs text-left truncate
                            transition-all
                            ${mission
                                ? 'bg-[#1a1d21] border border-[#2d3136] text-slate-200 hover:border-white/20'
                                : 'bg-amber-500/5 border border-amber-500/40 text-amber-300 hover:bg-amber-500/10 hover:border-amber-400/60 shadow-[0_0_12px_rgba(251,191,36,0.15)]'
                            }`}
                        title={mission || 'Click to set mission'}
                    >
                        {mission ? (
                            <>
                                <span className="text-slate-500 text-[10px] uppercase tracking-wider mr-2">Mission:</span>
                                {mission}
                            </>
                        ) : (
                            <span className="font-medium">→ Mission eingeben (Pflichtfeld)</span>
                        )}
                    </button>
                </div>

                {/* Separator */}
                <div className="w-px h-6 bg-white/5 flex-shrink-0" />

                {/* ========================= */}
                {/* Center group: Effort + Agents + Iterations */}
                {/* ========================= */}
                <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1">
                        <label className="text-[10px] text-slate-600 whitespace-nowrap">Effort</label>
                        <select
                            value={effortLevel}
                            onChange={(e) => onUpdate('effortLevel', e.target.value)}
                            className="bg-[#1a1d21] border border-[#2d3136] rounded-md px-1.5 py-1
                                text-xs text-slate-200 focus:outline-none focus:border-cyan-500/50 transition-colors"
                        >
                            {EFFORT_LEVELS.map((lvl) => (
                                <option key={lvl.value} value={lvl.value}>
                                    {lvl.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="flex items-center gap-1">
                        <label className="text-[10px] text-slate-600 whitespace-nowrap">Agents</label>
                        <input
                            type="number"
                            value={maxSpawnableAgents}
                            min={1}
                            max={50}
                            onChange={(e) => onUpdate('maxSpawnableAgents', parseInt(e.target.value) || 1)}
                            className="w-[60px] bg-[#1a1d21] border border-[#2d3136] rounded-md px-1.5 py-1
                                text-xs text-slate-200 focus:outline-none focus:border-cyan-500/50 transition-colors"
                        />
                    </div>

                    <div className="flex items-center gap-1">
                        <label className="text-[10px] text-slate-600 whitespace-nowrap">Iterations</label>
                        <input
                            type="number"
                            value={maxIterations}
                            min={1}
                            max={100}
                            onChange={(e) => onUpdate('maxIterations', parseInt(e.target.value) || 1)}
                            className="w-[60px] bg-[#1a1d21] border border-[#2d3136] rounded-md px-1.5 py-1
                                text-xs text-slate-200 focus:outline-none focus:border-cyan-500/50 transition-colors"
                        />
                    </div>
                </div>

                {/* Separator */}
                <div className="w-px h-6 bg-white/5 flex-shrink-0" />

                {/* ========================= */}
                {/* Right group: Model + Git + Launch */}
                {/* ========================= */}
                <div className="flex items-center gap-2 ml-auto">
                    <select
                        value={modelId}
                        onChange={(e) => onUpdate('modelId', e.target.value)}
                        className="bg-[#1a1d21] border border-[#2d3136] rounded-md px-1.5 py-1
                            text-xs text-slate-200 focus:outline-none focus:border-cyan-500/50 transition-colors"
                    >
                        {MODEL_OPTIONS.map((m) => (
                            <option key={m.value} value={m.value}>
                                {m.label}
                            </option>
                        ))}
                    </select>

                    <input
                        type="text"
                        value={gitRepoPath}
                        onChange={(e) => onUpdate('gitRepoPath', e.target.value)}
                        placeholder="Git repo path"
                        className="w-32 bg-[#1a1d21] border border-[#2d3136] rounded-md px-2 py-1
                            text-xs text-slate-200 placeholder:text-slate-600
                            focus:outline-none focus:border-cyan-500/50 transition-colors"
                    />

                    {onSaveTemplate && (
                        <button
                            onClick={onSaveTemplate}
                            disabled={!canSaveTemplate || isSavingTemplate}
                            title="Save current flow as reusable template"
                            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium
                                text-slate-300 hover:text-white
                                bg-[#1a1d21] border border-[#2d3136] hover:border-cyan-500/40
                                disabled:opacity-40 disabled:cursor-not-allowed
                                transition-all duration-200"
                        >
                            {isSavingTemplate ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                                <Save className="w-3.5 h-3.5" />
                            )}
                            Save as template
                        </button>
                    )}

                    <button
                        onClick={onLaunch}
                        disabled={!canLaunch || isLaunching}
                        className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold text-white
                            bg-gradient-to-r from-purple-600 via-cyan-600 to-emerald-600
                            hover:from-purple-500 hover:via-cyan-500 hover:to-emerald-500
                            shadow-lg shadow-cyan-900/20
                            disabled:opacity-40 disabled:cursor-not-allowed
                            transition-all duration-200"
                    >
                        {isLaunching ? (
                            <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                Launching...
                            </>
                        ) : (
                            <>
                                <Rocket className="w-3.5 h-3.5" />
                                Launch
                            </>
                        )}
                    </button>
                </div>
            </div>
        </>
    );
}
