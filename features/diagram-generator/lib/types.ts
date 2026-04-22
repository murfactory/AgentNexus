export type DiagramType =
    | "flowchart"
    | "sequence"
    | "class"
    | "state"
    | "er"
    | "gantt"
    | "pie"
    | "journey"
    | "mindmap"
    | "other";

export interface DiagramSession {
    id: string;
    user_id: number;
    title: string;
    diagram_type: DiagramType;
    current_code: string;
    model: string;
    is_public: boolean;
    folder_id: string | null;
    created_at: string;
    updated_at: string;
}

export interface DiagramFolder {
    id: string;
    owner_user_id: number;
    name: string;
    description: string | null;
    member_count: number; // convenience for UI (excl. owner)
    is_owner: boolean;    // computed per request
    created_at: string;
    updated_at: string;
}

export interface DiagramFolderMember {
    folder_id: string;
    user_id: number;
    user_email: string;
    user_name: string | null;
    added_by: number;
    added_at: string;
}

export interface DiagramMessage {
    id: string;
    session_id: string;
    role: "user" | "assistant";
    content: string;
    mermaid_code: string | null;
    created_at: string;
}
