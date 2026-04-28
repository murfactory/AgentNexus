// ── Types ──────────────────────────────────────────────────────
import type { KnowledgeSelection } from "@/shared/components/knowledge-source-picker/types";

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

export interface UsedSource {
    source: string;
    object: string | null;
    type: string | null;
    score: number;
    originIndex: string;
    contentSnippet: string;
}

export interface DocGeneratorRequest {
    documentType: DocumentType;
    model: string;
    workItems?: WorkItem[];
    context?: string;
    projectName?: string;
    template?: string;
    knowledgeSelection?: KnowledgeSelection;
    searchHint?: string;
    topK?: number;
}

export interface DocGeneratorResponse {
    success: boolean;
    document?: string;
    documentType?: DocumentType;
    projectName?: string;
    error?: string;
    usedSources?: UsedSource[];
}

// ── Models ─────────────────────────────────────────────────────

import { AVAILABLE_MODELS } from '@/shared/config/models';
export const MODELS = AVAILABLE_MODELS;

// ── Work Item Type Colors ──────────────────────────────────────

export const WI_COLORS: Record<string, string> = {
    Epic: "bg-purple-500/20 text-purple-400 border-purple-500/30",
    Feature: "bg-blue-500/20 text-blue-400 border-blue-500/30",
    "User Story": "bg-green-500/20 text-green-400 border-green-500/30",
    "Product Backlog Item": "bg-green-500/20 text-green-400 border-green-500/30",
    Task: "bg-amber-500/20 text-amber-400 border-amber-500/30",
    Bug: "bg-red-500/20 text-red-400 border-red-500/30",
};

// ── Template Types ─────────────────────────────────────────────

export type PlaceholderType = "text" | "markdown" | "table";

export interface PlaceholderColumn {
    key: string;
    label: string;
    enum?: string[];
}

export interface Placeholder {
    key: string;                      // matches {key} or {#key}...{/key} in .docx
    label: string;                    // UI label shown to users
    type: PlaceholderType;
    description: string;              // AI instruction for this placeholder
    columns?: PlaceholderColumn[];    // only for type === "table"
}

export interface DocTemplate {
    id: string;
    name: string;
    documentType: DocumentType;
    fileName: string;
    placeholders: Placeholder[];
    createdBy: string;
    createdAt: string;
    updatedAt: string;
    isActive: boolean;
}

export interface DetectedLoop {
    key: string;
    columns: string[];
}

export interface TemplateParseResponse {
    success: boolean;
    detectedKeys?: string[];          // top-level placeholder keys (outside any loop)
    detectedLoops?: DetectedLoop[];   // loop/table placeholders with their column keys
    error?: string;
}

export interface TemplateCreateRequest {
    name: string;
    documentType: DocumentType;
    fileBase64: string;
    fileName: string;
    placeholders: Placeholder[];
}
