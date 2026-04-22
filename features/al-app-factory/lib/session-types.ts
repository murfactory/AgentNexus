// features/al-app-factory/lib/session-types.ts
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

export interface LastBuild {
    runId?: number;
    repoUrl: string;
    repoOwner: string;
    repoName: string;
    status: "ready" | "failed" | "unknown";
    completedAt: string;
}

export interface SessionRow {
    id: string;
    user_id: number;
    title: string;
    mode: "new" | "extend";
    target_repo: { owner: string; repo: string } | null;
    blueprint: ProposalBlueprint | null;
    base_blueprint: ProposalBlueprint | null;
    is_shared: boolean;
    last_build: LastBuild | null;
    created_at: string;
    updated_at: string;
    archived_at: string | null;
}

export interface MessageRow {
    id: string;
    session_id: string;
    role: "user" | "assistant" | "system";
    content: string;
    metadata: Record<string, unknown> | null;
    created_at: string;
}

export interface SessionSummary {
    id: string;
    title: string;
    mode: "new" | "extend";
    is_shared: boolean;
    updated_at: string;
    owner_email: string | null;
}

export type PatchInput = Partial<{
    title: string;
    blueprint: ProposalBlueprint;
    is_shared: boolean;
    last_build: LastBuild;
}>;
