'use client';

import React, { useState } from 'react';
import type { EffortLevel } from '@/features/swarm/lib/types-v2';
import { Rocket, Loader2, Save, Target, Users, RefreshCcw, Cpu, GitBranch, Gauge } from 'lucide-react';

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

const EFFORT_LEVELS: { value: EffortLevel; label: string; tooltip: string }[] = [
    { value: 'quick', label: 'Quick', tooltip: 'Schnell und oberflächlich — 5 LLM-Schritte pro Agent' },
    { value: 'standard', label: 'Standard', tooltip: 'Ausgewogen — 15 LLM-Schritte pro Agent' },
    { value: 'thorough', label: 'Thorough', tooltip: 'Gründlich — 25 LLM-Schritte pro Agent' },
    { value: 'max', label: 'Max', tooltip: 'Maximale Tiefe — 50 LLM-Schritte pro Agent, teuer!' },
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

const TOOLTIPS = {
    name: 'Kurzer Name, erscheint in der Workspace-Liste',
    mission: 'Die konkrete Aufgabe — was soll der Swarm erreichen? Je präziser, desto besser das Ergebnis.',
    effort: 'Wieviele LLM-Schritte jeder Agent machen darf. Höher = gründlicher, aber auch teurer und langsamer.',
    maxSpawns: 'Max. Anzahl zusätzlicher Agents, die der Supervisor dynamisch spawnen darf (über die initialen Nodes hinaus). Typischer Wert: 5-10.',
    iterations: 'Max. Durchläufe der Review-Schleife. Wenn nach N Runden der Supervisor noch „reject" sagt, bricht der Swarm ab.',
    model: 'LLM-Provider für alle Agents. Azure Foundry = EU-Residency, empfohlen für produktive Nutzung.',
    gitRepo: 'Optional: Absoluter Server-Pfad zu einem Git-Repo. Wenn gesetzt, committen Agents ihre Änderungen und du bekommst sie per Export als ZIP.',
    saveTemplate: 'Aktuellen Flow inklusive Einstellungen als Template speichern — taucht dann im „Neuer Swarm"-Dialog auf.',
    launch: 'Swarm starten: Agents werden erstellt, Graph-Engine läuft, Dashboard zeigt Live-Status.',
};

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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-6">
            <div className="w-full max-w-2xl bg-[#0D1526] border border-white/10 rounded-2xl shadow-2xl p-6">
                <h3 className="text-base font-semibold text-slate-100 mb-1">Mission beschreiben</h3>
                <p className="text-xs text-slate-400 mb-4">
                    Was soll der Swarm konkret erreichen? Je präziser die Beschreibung, desto besser das Ergebnis.
                </p>
                <textarea
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    rows={10}
                    maxLength={10000}
                    autoFocus
                    className="w-full bg-[#151921] border border-[#2d3136] rounded-lg px-4 py-3 text-sm text-slate-100
                        placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/60 transition-colors resize-none
                        leading-relaxed"
                    placeholder="Beispiel: Recherchiere die Top-3 Open-Source Monitoring-Tools für Next.js Apps, vergleiche sie nach Preis, Features und Community-Größe, und erstelle einen Kurzbericht als Markdown mit einer Empfehlung."
                />
                <div className="flex items-center justify-between mt-4">
                    <span className="text-[11px] text-slate-500">
                        {value.length} / 10.000 Zeichen
                    </span>
                    <div className="flex gap-2">
                        <button
                            onClick={onClose}
                            className="px-4 py-2 rounded-lg text-sm text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
                        >
                            Abbrechen
                        </button>
                        <button
                            onClick={() => {
                                onUpdate(value);
                                onClose();
                            }}
                            className="px-5 py-2 rounded-lg text-sm font-semibold bg-cyan-600 hover:bg-cyan-500 text-white transition-colors"
                        >
                            Speichern
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

// ---------------------
// Reusable field wrappers
// ---------------------

function FieldGroup({
    icon: Icon,
    label,
    tooltip,
    children,
}: {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    tooltip: string;
    children: React.ReactNode;
}) {
    return (
        <div className="flex flex-col gap-1" title={tooltip}>
            <label className="flex items-center gap-1 text-[10px] text-slate-500 uppercase tracking-wider font-medium">
                <Icon className="w-3 h-3" />
                {label}
            </label>
            {children}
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

    // Shared input style — visibly larger than before
    const inputBase = "bg-[#151921] border border-[#2d3136] rounded-lg text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/60 transition-colors";

    return (
        <>
            {missionModalOpen && (
                <MissionModal
                    mission={mission}
                    onUpdate={(v) => onUpdate('mission', v)}
                    onClose={() => setMissionModalOpen(false)}
                />
            )}

            {/* Bottom bar — generous height, everything larger */}
            <div className="flex-shrink-0 bg-slate-950/60 backdrop-blur-xl border-t border-white/10
                px-6 py-3 flex items-end gap-5 overflow-x-auto">

                {/* ========================= */}
                {/* Left: Name + Mission (mission is the star) */}
                {/* ========================= */}
                <FieldGroup icon={Target} label="Name" tooltip={TOOLTIPS.name}>
                    <input
                        type="text"
                        value={name}
                        onChange={(e) => onUpdate('name', e.target.value)}
                        placeholder="Swarm-Name"
                        title={TOOLTIPS.name}
                        className={`${inputBase} w-44 px-3 py-2`}
                    />
                </FieldGroup>

                <div className="flex flex-col gap-1 flex-1 min-w-[300px]" title={TOOLTIPS.mission}>
                    <label className="flex items-center gap-1 text-[10px] uppercase tracking-wider font-medium text-slate-500">
                        <Target className="w-3 h-3" />
                        Mission (Pflichtfeld)
                    </label>
                    <button
                        onClick={() => setMissionModalOpen(true)}
                        className={`w-full text-left rounded-lg px-3 py-2 text-sm transition-all
                            ${mission
                                ? 'bg-[#151921] border border-[#2d3136] text-slate-100 hover:border-cyan-500/40'
                                : 'bg-cyan-500/5 border-2 border-dashed border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/10 hover:border-cyan-400/70'
                            }`}
                    >
                        {mission ? (
                            <span className="block truncate">{mission}</span>
                        ) : (
                            <span className="font-medium">Klick, um die Mission zu beschreiben …</span>
                        )}
                    </button>
                </div>

                <div className="w-px h-12 bg-white/5 flex-shrink-0 self-center" />

                {/* ========================= */}
                {/* Center: Effort + Spawns + Iterations */}
                {/* ========================= */}
                <FieldGroup icon={Gauge} label="Effort" tooltip={TOOLTIPS.effort}>
                    <select
                        value={effortLevel}
                        onChange={(e) => onUpdate('effortLevel', e.target.value)}
                        title={EFFORT_LEVELS.find(l => l.value === effortLevel)?.tooltip ?? TOOLTIPS.effort}
                        className={`${inputBase} px-3 py-2`}
                    >
                        {EFFORT_LEVELS.map((lvl) => (
                            <option key={lvl.value} value={lvl.value} title={lvl.tooltip}>
                                {lvl.label}
                            </option>
                        ))}
                    </select>
                </FieldGroup>

                <FieldGroup icon={Users} label="Max. dyn. Spawns" tooltip={TOOLTIPS.maxSpawns}>
                    <input
                        type="number"
                        value={maxSpawnableAgents}
                        min={0}
                        max={50}
                        onChange={(e) => onUpdate('maxSpawnableAgents', parseInt(e.target.value) || 0)}
                        title={TOOLTIPS.maxSpawns}
                        className={`${inputBase} w-20 px-3 py-2`}
                    />
                </FieldGroup>

                <FieldGroup icon={RefreshCcw} label="Iterationen" tooltip={TOOLTIPS.iterations}>
                    <input
                        type="number"
                        value={maxIterations}
                        min={1}
                        max={100}
                        onChange={(e) => onUpdate('maxIterations', parseInt(e.target.value) || 1)}
                        title={TOOLTIPS.iterations}
                        className={`${inputBase} w-20 px-3 py-2`}
                    />
                </FieldGroup>

                <div className="w-px h-12 bg-white/5 flex-shrink-0 self-center" />

                {/* ========================= */}
                {/* Right: Model + Git + Save + Launch */}
                {/* ========================= */}
                <FieldGroup icon={Cpu} label="LLM" tooltip={TOOLTIPS.model}>
                    <select
                        value={modelId}
                        onChange={(e) => onUpdate('modelId', e.target.value)}
                        title={TOOLTIPS.model}
                        className={`${inputBase} px-3 py-2`}
                    >
                        {MODEL_OPTIONS.map((m) => (
                            <option key={m.value} value={m.value}>
                                {m.label}
                            </option>
                        ))}
                    </select>
                </FieldGroup>

                <FieldGroup icon={GitBranch} label="Git-Repo" tooltip={TOOLTIPS.gitRepo}>
                    <input
                        type="text"
                        value={gitRepoPath}
                        onChange={(e) => onUpdate('gitRepoPath', e.target.value)}
                        placeholder="optional"
                        title={TOOLTIPS.gitRepo}
                        className={`${inputBase} w-40 px-3 py-2`}
                    />
                </FieldGroup>

                {/* Actions (no labels above, align to bottom of other fields) */}
                <div className="flex items-end gap-2">
                    {onSaveTemplate && (
                        <button
                            onClick={onSaveTemplate}
                            disabled={!canSaveTemplate || isSavingTemplate}
                            title={TOOLTIPS.saveTemplate}
                            className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium
                                text-slate-200 hover:text-white
                                bg-[#151921] border border-[#2d3136] hover:border-cyan-500/50
                                disabled:opacity-40 disabled:cursor-not-allowed
                                transition-all duration-200"
                        >
                            {isSavingTemplate ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                <Save className="w-4 h-4" />
                            )}
                            Als Template
                        </button>
                    )}

                    <button
                        onClick={onLaunch}
                        disabled={!canLaunch || isLaunching}
                        title={canLaunch ? TOOLTIPS.launch : 'Name + Mission + mindestens 1 Node nötig'}
                        className="flex items-center gap-2 px-6 py-2.5 rounded-lg text-sm font-semibold text-white
                            bg-gradient-to-r from-purple-600 via-cyan-600 to-emerald-600
                            hover:from-purple-500 hover:via-cyan-500 hover:to-emerald-500
                            shadow-lg shadow-cyan-900/30
                            disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:from-purple-600
                            transition-all duration-200"
                    >
                        {isLaunching ? (
                            <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                Startet…
                            </>
                        ) : (
                            <>
                                <Rocket className="w-4 h-4" />
                                Starten
                            </>
                        )}
                    </button>
                </div>
            </div>
        </>
    );
}
