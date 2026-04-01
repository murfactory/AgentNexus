// =============================================
// Agent Swarm Command Center – Shared Types
// =============================================

export type SwarmStatus = 'setup' | 'running' | 'paused' | 'completed' | 'failed';
export type SwarmAgentRole = 'coordinator' | 'builder' | 'scout' | 'reviewer';
export type SwarmAgentStatus = 'idle' | 'running' | 'blocked' | 'done' | 'error';
export type SwarmTaskStatus = 'todo' | 'in_progress' | 'in_review' | 'complete' | 'cancelled';
export type SwarmMessageSeverity = 'info' | 'warn' | 'err' | 'done';
export type SwarmMissionType = 'coding' | 'research' | 'general';

export interface TeamConfig {
    coordinator: number;
    builder: number;
    scout: number;
    reviewer: number;
}

export interface SwarmSettings {
    missionType?: SwarmMissionType;
    modelId?: string;
    maxRuntimeMinutes?: number;
    repoUrl?: string;
    localRepoPath?: string;
    baseBranch?: string;
    temperature?: number;
    maxTokens?: number;
}

export interface SwarmWorkspace {
    id: string;
    user_id: string;
    name: string;
    mission: string;
    status: SwarmStatus;
    team_config: TeamConfig;
    settings: SwarmSettings;
    result_summary: string | null;
    started_at: string | null;
    finished_at: string | null;
    created_at: string;
    updated_at: string;
}

export interface SwarmAgent {
    id: string;
    swarm_id: string;
    role: SwarmAgentRole;
    agent_name: string;
    agent_index: number;
    status: SwarmAgentStatus;
    current_task: string | null;
    assigned_files: string[];
    message_count: number;
    runtime_seconds: number;
    last_output: string | null;
    last_activity: string | null;
    created_at: string;
}

export interface SwarmTask {
    id: string;
    swarm_id: string;
    agent_id: string | null;
    title: string;
    description: string | null;
    status: SwarmTaskStatus;
    file_ownership: string[];
    dependencies: string[];
    knowledge: string | null;
    result: string | null;
    created_at: string;
    updated_at: string;
}

export interface SwarmMessage {
    id: string;
    swarm_id: string;
    from_agent_id: string | null;
    to_agent_id: string | null;
    severity: SwarmMessageSeverity;
    content: string;
    created_at: string;
    // Joined fields for display
    from_agent_name?: string;
    from_agent_role?: SwarmAgentRole;
    to_agent_name?: string;
}

export interface SwarmFullState {
    workspace: SwarmWorkspace;
    agents: SwarmAgent[];
    tasks: SwarmTask[];
    messages: SwarmMessage[];
}

export interface SwarmExecutionContext {
    swarmId: string;
    userId: string;
    mission: string;
    teamConfig: TeamConfig;
    settings: SwarmSettings;
    agents: SwarmAgent[];
}

// Role metadata for UI display
export const SWARM_ROLES: Record<SwarmAgentRole, {
    label: string;
    description: string;
    icon: string;
    color: string;
    gradient: string;
}> = {
    coordinator: {
        label: 'Coordinator',
        description: 'Projektleiter – zerlegt Ziele in Aufgaben, verteilt Zuständigkeiten, löst Blockaden, fasst Ergebnisse zusammen',
        icon: '🎯',
        color: 'purple',
        gradient: 'from-purple-600 to-indigo-600',
    },
    builder: {
        label: 'Builder',
        description: 'Umsetzer – erstellt Code, Dokumente, Reports oder Analysen je nach Mission',
        icon: '⚡',
        color: 'cyan',
        gradient: 'from-cyan-600 to-blue-600',
    },
    scout: {
        label: 'Scout',
        description: 'Recherche-Spezialist – erkundet Codebasen, recherchiert im Web, sammelt Informationen und Kontext',
        icon: '🔍',
        color: 'amber',
        gradient: 'from-amber-600 to-orange-600',
    },
    reviewer: {
        label: 'Reviewer',
        description: 'Qualitätsprüfer – prüft Ergebnisse auf Korrektheit, Vollständigkeit und Konsistenz',
        icon: '🛡️',
        color: 'emerald',
        gradient: 'from-emerald-600 to-green-600',
    },
};
