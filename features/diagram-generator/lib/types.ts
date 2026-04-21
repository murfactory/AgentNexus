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
    created_at: string;
    updated_at: string;
}

export interface DiagramMessage {
    id: string;
    session_id: string;
    role: "user" | "assistant";
    content: string;
    mermaid_code: string | null;
    created_at: string;
}
