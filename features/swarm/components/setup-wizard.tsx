'use client';

import React, { useState } from 'react';
import type { TeamConfig, SwarmSettings, SwarmAgentRole, SwarmMissionType } from '@/features/swarm/lib/types';
import { SWARM_ROLES } from '@/features/swarm/lib/types';
import { ArrowLeft, ArrowRight, Rocket, Minus, Plus, Loader2, Home, Code, Search, Sparkles } from 'lucide-react';
import { Link } from '@/i18n/navigation';

const ROLE_CARD_STYLES: Record<SwarmAgentRole, { activeBorder: string; activeColor: string }> = {
    coordinator: { activeBorder: 'border-purple-500/30 shadow-lg shadow-purple-900/10', activeColor: 'text-purple-400' },
    builder:     { activeBorder: 'border-cyan-500/30 shadow-lg shadow-cyan-900/10',     activeColor: 'text-cyan-400' },
    scout:       { activeBorder: 'border-amber-500/30 shadow-lg shadow-amber-900/10',   activeColor: 'text-amber-400' },
    reviewer:    { activeBorder: 'border-emerald-500/30 shadow-lg shadow-emerald-900/10', activeColor: 'text-emerald-400' },
};

const MISSION_TYPES: { id: SwarmMissionType; label: string; description: string; icon: React.ReactNode; placeholder: string }[] = [
    {
        id: 'coding',
        label: 'Coding',
        description: 'Code schreiben, Repos bearbeiten, Features implementieren',
        icon: <Code className="w-5 h-5" />,
        placeholder: 'z.B. Implementiere ein OAuth2 Authentifizierungssystem mit JWT Tokens, Rollen-basierter Zugriffskontrolle, Login/Signup UI, und Session Management...',
    },
    {
        id: 'research',
        label: 'Research & Docs',
        description: 'Web-Recherche, Dokumente erstellen, Analysen, Reports',
        icon: <Search className="w-5 h-5" />,
        placeholder: 'z.B. Recherchiere aktuelle Best Practices für Microservice-Architekturen, vergleiche Kubernetes vs. Serverless, und erstelle einen Entscheidungs-Report als PDF...',
    },
    {
        id: 'general',
        label: 'General',
        description: 'Kombination aus allem – flexibel einsetzbar',
        icon: <Sparkles className="w-5 h-5" />,
        placeholder: 'z.B. Analysiere unsere Wettbewerber im SaaS-Markt, recherchiere Pricing-Modelle, und erstelle eine Präsentation mit Handlungsempfehlungen...',
    },
];

interface SetupWizardProps {
    onLaunch: (swarmId: string) => void;
    onBack: () => void;
}

const STEPS = ['Mission', 'Team', 'Settings', 'Launch'];

export function SetupWizard({ onLaunch, onBack }: SetupWizardProps) {
    const [step, setStep] = useState(0);
    const [launching, setLaunching] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Form state
    const [name, setName] = useState('');
    const [mission, setMission] = useState('');
    const [missionType, setMissionType] = useState<SwarmMissionType>('research');
    const [teamConfig, setTeamConfig] = useState<TeamConfig>({
        coordinator: 1,
        builder: 2,
        scout: 1,
        reviewer: 1,
    });
    const [settings, setSettings] = useState<SwarmSettings>({
        missionType: 'research',
        modelId: 'azure-openai',
        maxRuntimeMinutes: 30,
        repoUrl: '',
        localRepoPath: '',
        baseBranch: 'main',
    });

    const isCoding = missionType === 'coding';
    const totalAgents = Object.values(teamConfig).reduce((a, b) => a + b, 0);
    const activeMissionType = MISSION_TYPES.find(m => m.id === missionType)!;

    const handleMissionTypeChange = (type: SwarmMissionType) => {
        setMissionType(type);
        setSettings(s => ({ ...s, missionType: type }));
    };

    const updateTeam = (role: SwarmAgentRole, delta: number) => {
        setTeamConfig(prev => ({
            ...prev,
            [role]: Math.max(role === 'coordinator' ? 1 : 0, Math.min(5, prev[role] + delta)),
        }));
    };

    const canProceed = () => {
        if (step === 0) return name.trim().length > 0 && mission.trim().length > 10;
        if (step === 1) return totalAgents >= 2;
        return true;
    };

    const handleLaunch = async () => {
        setLaunching(true);
        setError(null);
        try {
            const res = await fetch('/api/swarm', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, mission, teamConfig, settings }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.error || data.details || `Server-Fehler (${res.status})`);
                return;
            }
            if (data.workspace?.id) {
                onLaunch(data.workspace.id);
            } else {
                setError('Keine Workspace-ID erhalten. Ist die Datenbank verbunden?');
            }
        } catch (err: any) {
            console.error('Failed to launch swarm:', err);
            setError(err?.message || 'Verbindung zum Server fehlgeschlagen.');
        } finally {
            setLaunching(false);
        }
    };

    return (
        <div className="min-h-screen w-full bg-[#0B1120]">
            {/* Background */}
            <div className="fixed inset-0 pointer-events-none">
                <div className="absolute top-1/4 left-1/3 w-[600px] h-[600px] bg-purple-600/5 rounded-full blur-3xl" />
                <div className="absolute bottom-1/4 right-1/3 w-[600px] h-[600px] bg-cyan-600/5 rounded-full blur-3xl" />
            </div>

            {/* Header */}
            <div className="relative z-10 border-b border-white/5 bg-slate-950/50 backdrop-blur-xl">
                <div className="container mx-auto px-6 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <button onClick={onBack} className="p-2 rounded-lg hover:bg-white/5 text-slate-400 hover:text-white transition-colors" title="Zurück zur Workspace-Liste">
                            <ArrowLeft className="w-5 h-5" />
                        </button>
                        <div>
                            <h1 className="text-lg font-bold text-slate-200">Neuer Swarm</h1>
                            <p className="text-xs text-slate-500">Konfiguriere dein KI-Team</p>
                        </div>
                    </div>
                    <Link
                        href="/"
                        className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs text-slate-500
                            hover:text-white hover:bg-white/5 transition-colors"
                        title="Zurück zum Hauptmenü"
                    >
                        <Home className="w-4 h-4" />
                        <span className="hidden sm:inline">Hauptmenü</span>
                    </Link>
                </div>
            </div>

            {/* Step indicator */}
            <div className="relative z-10 container mx-auto px-6 pt-8">
                <div className="flex items-center gap-2 mb-10">
                    {STEPS.map((s, i) => (
                        <React.Fragment key={s}>
                            <button
                                onClick={() => i < step && setStep(i)}
                                className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium transition-all
                                    ${i === step
                                        ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/30'
                                        : i < step
                                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 cursor-pointer'
                                            : 'bg-slate-800/30 text-slate-600 border border-white/5'
                                    }`}
                            >
                                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold
                                    ${i === step ? 'bg-cyan-500/20' : i < step ? 'bg-emerald-500/20' : 'bg-slate-700/50'}`}>
                                    {i < step ? '✓' : i + 1}
                                </span>
                                {s}
                            </button>
                            {i < STEPS.length - 1 && (
                                <div className={`flex-1 h-px ${i < step ? 'bg-emerald-500/30' : 'bg-white/5'}`} />
                            )}
                        </React.Fragment>
                    ))}
                </div>
            </div>

            {/* Step content */}
            <div className="relative z-10 container mx-auto px-6 max-w-3xl">

                {/* Step 0: Mission */}
                {step === 0 && (
                    <div className="space-y-6 animate-fade-in-up">
                        {/* Mission Type Selector */}
                        <div>
                            <label className="block text-sm font-medium text-slate-300 mb-3">Missions-Typ</label>
                            <div className="grid grid-cols-3 gap-3">
                                {MISSION_TYPES.map(mt => (
                                    <button
                                        key={mt.id}
                                        onClick={() => handleMissionTypeChange(mt.id)}
                                        className={`flex flex-col items-center gap-2 p-4 rounded-xl border transition-all text-center
                                            ${missionType === mt.id
                                                ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400'
                                                : 'bg-[#1a1d21] border-[#2d3136] text-slate-500 hover:border-slate-600 hover:text-slate-300'
                                            }`}
                                    >
                                        {mt.icon}
                                        <span className="text-xs font-semibold">{mt.label}</span>
                                        <span className="text-[10px] leading-tight opacity-70">{mt.description}</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-slate-300 mb-2">Swarm Name</label>
                            <input
                                type="text"
                                value={name}
                                onChange={e => setName(e.target.value)}
                                maxLength={200}
                                placeholder={isCoding ? 'z.B. Customer Portal Auth System' : 'z.B. Marktanalyse SaaS Q2 2026'}
                                className="w-full bg-[#1a1d21] border border-[#2d3136] rounded-xl px-4 py-3 text-slate-200
                                    placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 transition-colors"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-slate-300 mb-2">Mission</label>
                            <p className="text-xs text-slate-500 mb-3">
                                Beschreibe detailliert, was der Swarm erreichen soll. Je präziser, desto besser die Aufgabenzerlegung.
                            </p>
                            <textarea
                                value={mission}
                                onChange={e => setMission(e.target.value)}
                                rows={8}
                                maxLength={10000}
                                placeholder={activeMissionType.placeholder}
                                className="w-full bg-[#1a1d21] border border-[#2d3136] rounded-xl px-4 py-3 text-slate-200 text-sm
                                    placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 transition-colors
                                    resize-none"
                            />
                            <p className="text-[10px] text-slate-600 mt-1">{mission.length} / 10.000 Zeichen</p>
                        </div>
                    </div>
                )}

                {/* Step 1: Team Composition */}
                {step === 1 && (
                    <div className="space-y-4 animate-fade-in-up">
                        <div className="text-center mb-6">
                            <p className="text-sm text-slate-400">
                                Stelle dein Team zusammen – <span className="text-cyan-400 font-medium">{totalAgents} Agents</span>
                            </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {(Object.keys(SWARM_ROLES) as SwarmAgentRole[]).map(role => {
                                const meta = SWARM_ROLES[role];
                                const count = teamConfig[role];
                                return (
                                    <div
                                        key={role}
                                        className={`relative bg-[#1a1d21] border rounded-xl p-5 transition-all
                                            ${count > 0
                                                ? ROLE_CARD_STYLES[role].activeBorder
                                                : 'border-[#2d3136] opacity-60'
                                            }`}
                                    >
                                        {/* Role header */}
                                        <div className="flex items-center justify-between mb-3">
                                            <div className="flex items-center gap-3">
                                                <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${meta.gradient} flex items-center justify-center text-lg`}>
                                                    {meta.icon}
                                                </div>
                                                <div>
                                                    <h3 className="text-sm font-semibold text-slate-200">{meta.label}</h3>
                                                    <span className={`text-[10px] uppercase tracking-wider ${ROLE_CARD_STYLES[role].activeColor}`}>
                                                        {role}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Description */}
                                        <p className="text-[11px] text-slate-500 mb-4 line-clamp-2">{meta.description}</p>

                                        {/* Counter */}
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center gap-3">
                                                <button
                                                    onClick={() => updateTeam(role, -1)}
                                                    disabled={role === 'coordinator' ? count <= 1 : count <= 0}
                                                    className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700
                                                        flex items-center justify-center
                                                        hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed
                                                        transition-colors"
                                                >
                                                    <Minus className="w-3.5 h-3.5 text-slate-400" />
                                                </button>
                                                <span className="text-xl font-bold text-slate-200 w-8 text-center">{count}</span>
                                                <button
                                                    onClick={() => updateTeam(role, 1)}
                                                    disabled={count >= 5}
                                                    className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700
                                                        flex items-center justify-center
                                                        hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed
                                                        transition-colors"
                                                >
                                                    <Plus className="w-3.5 h-3.5 text-slate-400" />
                                                </button>
                                            </div>
                                            {role === 'coordinator' && (
                                                <span className="text-[10px] text-slate-600">min. 1</span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Step 2: Settings */}
                {step === 2 && (
                    <div className="space-y-5 animate-fade-in-up">
                        <div>
                            <label className="block text-xs font-medium text-slate-400 mb-1.5">KI-Modell</label>
                            <select
                                value={settings.modelId}
                                onChange={e => setSettings(s => ({ ...s, modelId: e.target.value }))}
                                className="w-full bg-[#1a1d21] border border-[#2d3136] rounded-lg px-3 py-2.5 text-sm text-slate-200
                                    focus:outline-none focus:border-cyan-500/50"
                            >
                                <option value="azure-openai">Azure OpenAI (Foundry)</option>
                                <option value="gpt-4o">GPT-4o</option>
                                <option value="gpt-5.2-preview">GPT-5.2 Preview</option>
                                <option value="claude-sonnet-4.5">Claude Sonnet 4.5</option>
                                <option value="claude-opus-4.5">Claude Opus 4.5</option>
                                <option value="glm-5">GLM-5 (Z.ai - Flagship, 200K)</option>
                                <option value="glm-5-turbo">GLM-5-Turbo (Z.ai - Agent-optimiert, 200K)</option>
                                <option value="glm-4.7">GLM-4.7 (Z.ai - Standard)</option>
                                <option value="glm-4.5-air">GLM-4.5-air (Z.ai - Fast)</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-slate-400 mb-1.5">Max. Laufzeit (Minuten)</label>
                            <input
                                type="number"
                                value={settings.maxRuntimeMinutes}
                                onChange={e => setSettings(s => ({ ...s, maxRuntimeMinutes: parseInt(e.target.value) || 30 }))}
                                className="w-full bg-[#1a1d21] border border-[#2d3136] rounded-lg px-3 py-2.5 text-sm text-slate-200
                                    focus:outline-none focus:border-cyan-500/50"
                            />
                        </div>

                        {/* Coding-specific fields */}
                        {isCoding && (
                            <>
                                <div>
                                    <label className="block text-xs font-medium text-slate-400 mb-1.5">Repository URL (optional)</label>
                                    <input
                                        type="text"
                                        value={settings.repoUrl}
                                        onChange={e => setSettings(s => ({ ...s, repoUrl: e.target.value }))}
                                        placeholder="https://github.com/org/repo"
                                        className="w-full bg-[#1a1d21] border border-[#2d3136] rounded-lg px-3 py-2.5 text-sm text-slate-200
                                            placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-slate-400 mb-1.5">Basis-Branch</label>
                                    <input
                                        type="text"
                                        value={settings.baseBranch}
                                        onChange={e => setSettings(s => ({ ...s, baseBranch: e.target.value }))}
                                        className="w-full bg-[#1a1d21] border border-[#2d3136] rounded-lg px-3 py-2.5 text-sm text-slate-200
                                            focus:outline-none focus:border-cyan-500/50"
                                    />
                                </div>
                            </>
                        )}

                        {/* Working directory – available for all mission types */}
                        <div>
                            <label className="block text-xs font-medium text-slate-400 mb-1.5">
                                {isCoding ? 'Lokaler Repo-Pfad (optional)' : 'Arbeitsverzeichnis (optional, für Dateiausgabe)'}
                            </label>
                            <input
                                type="text"
                                value={settings.localRepoPath}
                                onChange={e => setSettings(s => ({ ...s, localRepoPath: e.target.value }))}
                                placeholder={isCoding ? 'C:/repos/my-project' : 'C:/output/swarm-results'}
                                className="w-full bg-[#1a1d21] border border-[#2d3136] rounded-lg px-3 py-2.5 text-sm text-slate-200
                                    placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                            />
                            {!isCoding && (
                                <p className="text-[10px] text-slate-600 mt-1">
                                    Hier werden erstellte Dokumente, PDFs und Reports gespeichert
                                </p>
                            )}
                        </div>
                    </div>
                )}

                {/* Step 3: Review & Launch */}
                {step === 3 && (
                    <div className="space-y-6 animate-fade-in-up">
                        <div className="bg-[#1a1d21] border border-[#2d3136] rounded-xl p-6">
                            <h3 className="text-sm font-semibold text-slate-200 mb-4">Swarm Zusammenfassung</h3>

                            <div className="space-y-3">
                                <div className="flex justify-between text-sm">
                                    <span className="text-slate-500">Name</span>
                                    <span className="text-slate-200 font-medium">{name}</span>
                                </div>
                                <div className="flex justify-between text-sm">
                                    <span className="text-slate-500">Typ</span>
                                    <span className="text-cyan-400 font-medium">{activeMissionType.label}</span>
                                </div>
                                <div className="border-t border-white/5" />
                                <div>
                                    <span className="text-xs text-slate-500">Mission</span>
                                    <p className="text-sm text-slate-300 mt-1">{mission}</p>
                                </div>
                                <div className="border-t border-white/5" />
                                <div>
                                    <span className="text-xs text-slate-500">Team ({totalAgents} Agents)</span>
                                    <div className="flex flex-wrap gap-2 mt-2">
                                        {(Object.entries(teamConfig) as [SwarmAgentRole, number][]).map(([role, count]) => {
                                            if (!count) return null;
                                            const meta = SWARM_ROLES[role];
                                            return (
                                                <span key={role} className="text-xs px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 border border-white/5">
                                                    {meta.icon} {count}× {meta.label}
                                                </span>
                                            );
                                        })}
                                    </div>
                                </div>
                                <div className="border-t border-white/5" />
                                <div className="flex justify-between text-sm">
                                    <span className="text-slate-500">Modell</span>
                                    <span className="text-slate-300">{settings.modelId}</span>
                                </div>
                                {settings.repoUrl && (
                                    <div className="flex justify-between text-sm">
                                        <span className="text-slate-500">Repository</span>
                                        <span className="text-slate-300 text-xs truncate max-w-xs">{settings.repoUrl}</span>
                                    </div>
                                )}
                                {settings.localRepoPath && (
                                    <div className="flex justify-between text-sm">
                                        <span className="text-slate-500">{isCoding ? 'Repo-Pfad' : 'Ausgabeverzeichnis'}</span>
                                        <span className="text-slate-300 text-xs truncate max-w-xs">{settings.localRepoPath}</span>
                                    </div>
                                )}
                            </div>
                        </div>

                        {error && (
                            <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 flex items-start gap-3">
                                <div className="w-2 h-2 rounded-full bg-red-500 mt-1.5 shrink-0" />
                                <div>
                                    <p className="text-sm font-medium text-red-400">Swarm konnte nicht gestartet werden</p>
                                    <p className="text-xs text-red-400/70 mt-1">{error}</p>
                                </div>
                            </div>
                        )}

                        <button
                            onClick={handleLaunch}
                            disabled={launching}
                            className="w-full flex items-center justify-center gap-3 py-4 rounded-xl
                                bg-gradient-to-r from-purple-600 via-cyan-600 to-emerald-600
                                hover:from-purple-500 hover:via-cyan-500 hover:to-emerald-500
                                text-white font-semibold text-lg
                                shadow-xl shadow-cyan-900/30
                                disabled:opacity-50 disabled:cursor-wait
                                transition-all duration-200 hover:scale-[1.01]"
                        >
                            {launching ? (
                                <>
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                    Swarm wird gestartet...
                                </>
                            ) : (
                                <>
                                    <Rocket className="w-5 h-5" />
                                    Swarm starten
                                </>
                            )}
                        </button>
                    </div>
                )}

                {/* Navigation buttons */}
                {step < 3 && (
                    <div className="flex justify-between mt-10 pb-10">
                        <button
                            onClick={() => step === 0 ? onBack() : setStep(step - 1)}
                            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm text-slate-400
                                hover:text-white hover:bg-white/5 transition-colors"
                        >
                            <ArrowLeft className="w-4 h-4" />
                            {step === 0 ? 'Abbrechen' : 'Zurück'}
                        </button>
                        <button
                            onClick={() => setStep(step + 1)}
                            disabled={!canProceed()}
                            className="flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-medium
                                bg-cyan-600 hover:bg-cyan-500 text-white
                                disabled:opacity-30 disabled:cursor-not-allowed
                                transition-colors"
                        >
                            Weiter
                            <ArrowRight className="w-4 h-4" />
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
