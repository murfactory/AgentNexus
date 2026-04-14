// features/al-app-factory/lib/session-store.ts
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

const STORAGE_KEY = "al-app-factory-session";

interface FactorySession {
    messages: Array<{ role: string; content: string; type?: string; data?: any }>;
    proposal: ProposalBlueprint | null;
    generatedCode: string;
    repoUrl: string;
    updatedAt: string;
}

export function saveSession(session: FactorySession): void {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch {
        // localStorage full or unavailable — ignore
    }
}

export function loadSession(): FactorySession | null {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        return JSON.parse(raw) as FactorySession;
    } catch {
        return null;
    }
}

export function clearSession(): void {
    localStorage.removeItem(STORAGE_KEY);
}
