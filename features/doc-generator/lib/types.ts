// ── Types ──────────────────────────────────────────────────────

export interface DevOpsProject {
    id: string;
    name: string;
    description?: string;
}

export interface WorkItemRelation {
    rel: string;
    url: string;
    attributes: Record<string, unknown>;
}

export interface WorkItem {
    id: number;
    fields: {
        "System.Title": string;
        "System.WorkItemType": string;
        "System.State": string;
        "System.Description"?: string;
        "System.AssignedTo"?: { displayName: string };
        "System.IterationPath"?: string;
        "System.AreaPath"?: string;
        "System.Tags"?: string;
    };
    url: string;
    relations?: WorkItemRelation[];
}

export type DocumentType = "brd" | "svd";

// ── API Request / Response ────────────────────────────────────

export interface DocGeneratorRequest {
    documentType: DocumentType;
    model: string;
    workItems?: WorkItem[];
    context?: string;
    projectName?: string;
    template?: string;
}

export interface DocGeneratorResponse {
    success: boolean;
    document?: string;
    documentType?: DocumentType;
    projectName?: string;
    error?: string;
}

// ── Models ─────────────────────────────────────────────────────

export const MODELS = [
    { value: "azure-openai", label: "Azure OpenAI" },
    { value: "gpt-4o", label: "GPT-4o" },
    { value: "glm-5", label: "GLM-5 (Z.ai)" },
    { value: "glm-4.7", label: "GLM-4.7 (Z.ai)" },
    { value: "claude-sonnet-4.5", label: "Claude Sonnet 4.5" },
    { value: "claude-opus-4.5", label: "Claude Opus 4.5" },
];

// ── Work Item Type Colors ──────────────────────────────────────

export const WI_COLORS: Record<string, string> = {
    Epic: "bg-purple-500/20 text-purple-400 border-purple-500/30",
    Feature: "bg-blue-500/20 text-blue-400 border-blue-500/30",
    "User Story": "bg-green-500/20 text-green-400 border-green-500/30",
    "Product Backlog Item": "bg-green-500/20 text-green-400 border-green-500/30",
    Task: "bg-amber-500/20 text-amber-400 border-amber-500/30",
    Bug: "bg-red-500/20 text-red-400 border-red-500/30",
};
